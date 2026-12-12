const analysisFieldNames={name:'名称',projects:'灵感集',tags:'标签',description:'描述',generationPrompt:'提示词'};
function wireUploadCollection(job,related){
 if(related)return;
 const field=document.createElement('section');field.className='setup-step upload-collection-options';field.innerHTML='<label>保存方式<select id="uploadMode"><option value="independent">独立素材 · 每张单独展示</option><option value="collection">组成集合 · 选择一张主图</option></select></label><p class="form-note">组成集合后，主图在灵感总览展示并占一个编号，其余图片作为子图，只在集合中展示。</p><div id="uploadMainPicker" hidden></div>';job.formNode.prepend(field);
 field.querySelector('select').onchange=e=>{if(job.started||job.items.some(i=>i.role||i.saved)){e.target.value=job.collectionMode?'collection':'independent';toast('已有图片开始上传，请完成或取消本批后再切换保存方式');return}job.collectionMode=e.target.value==='collection';paintUploadTask(job)};
}
function paintUploadCollection(job,root){
 const mode=root.querySelector('#uploadMode');if(mode)mode.disabled=job.started||job.active||job.saving||job.items.some(i=>i.role||i.saved);
 if(!job.collectionMode){const picker=root.querySelector('#uploadMainPicker');if(picker)picker.hidden=true;return}
 let picker=root.querySelector('#uploadMainPicker');if(!picker){picker=document.createElement('section');picker.id='uploadMainPicker';picker.className='setup-step';root.prepend(picker)}picker.hidden=false;
 const select=root.querySelector('#uploadMode');if(select){select.value='collection';select.disabled=job.started||job.active||job.saving||job.items.some(i=>i.role||i.saved)}
 if(job.relatedAssetIdentity&&!job.collectionRoot){job.collectionRoot={identity:job.relatedAssetIdentity,name:job.items.find(i=>i.role)?.role.name||'当前集合'}}
 if(job.collectionRoot){picker.innerHTML='<p class="form-note">集合已创建：'+esc(job.collectionRoot.name)+'。继续添加的图片将作为子图保存；更换主图请在素材详情中操作。</p>';return}
 if(job.mainItem&&!canPickUploadMain(job.mainItem)){job.mainItem=null;job.mainNeedsSelection=true}
 const candidates=job.items.filter(canPickUploadMain);
 if(!job.mainItem&&!job.mainNeedsSelection&&candidates.length)job.mainItem=candidates[0];
 picker.innerHTML='<div class="prompt-heading"><h3>选择主图</h3><span class="form-note">'+(job.mainItem?'主图：'+esc(job.mainItem.role?.name||job.mainItem.name):'请从本批图片中选择一张')+'</span></div><p class="form-note">保存时沿用主图的灵感集，每张素材保留自己的名称；每张图片的标签、描述、提示词仍独立分析。只保存已上传成功的图片，未上传成功项可继续重试。</p><div class="upload-main-grid">'+job.items.slice(uploadWindow(job).start,uploadWindow(job).start+24).filter(item=>candidates.includes(item)).map(item=>{const n=job.items.indexOf(item),selected=job.mainItem===item;return '<button type="button" data-pick-upload-main="'+n+'" class="'+(selected?'is-selected':'')+'" aria-pressed="'+selected+'" '+(job.saving?'disabled':'')+'>'+(item.role?.imageUrl||item.previewUrl?'<img src="'+esc(item.role?.imageUrl||item.previewUrl)+'" alt="'+esc(item.name)+'">':'')+'<span>'+esc(item.role?.name||item.name)+'</span><small>'+(selected?'已选主图':'设为主图')+'</small></button>'}).join('')+'</div>';
 picker.querySelectorAll('[data-pick-upload-main]').forEach(button=>button.onclick=()=>{
  const item=job.items[Number(button.dataset.pickUploadMain)];
  if(!currentUpload(job)||job.saving||job.collectionRoot||!canPickUploadMain(item))return;
  job.mainItem=item;job.mainNeedsSelection=false;
  if(writeTaskReceipt(job)===false)toast("主图已选择，无法在本机记录，请先保存集合再关闭");
  paintUploadCollection(job,root);
 });
 // Saving a collection is a batch action; avoid suggesting that a child can be saved independently.
 root.querySelectorAll('[data-task-save]').forEach(button=>{button.textContent='保存集合';button.title='统一保存本批已上传的图片到一个集合'});
}
function wireAnalysisLocks(role){
 $('#formError').insertAdjacentHTML('beforebegin','<details class="setup-step"><summary>分析字段锁定</summary><p class="form-note">锁定后模型分析不能覆盖；仍可手动编辑。集合的灵感集始终跟随主图。</p><div class="pro-field-options">'+Object.entries(analysisFieldNames).map(([key,name])=>'<label class="check"><input type="checkbox" data-analysis-lock="'+key+'" '+((role.analysisLocks||[]).includes(key)?'checked':'')+'>'+name+'</label>').join('')+'</div></details>');
}
function selectedAnalysisLocks(){return [...document.querySelectorAll('[data-analysis-lock]:checked')].map(el=>el.dataset.analysisLock)}
function fieldText(role,key){if(key==='projects')return roleProjects(role).join('、');if(key==='tags')return (role.tags||[]).map(t=>(ATLAS.taxonomy.find(d=>d.id===t.dimension)?.name||t.dimension)+'：'+t.name).join('；');return role[key]||'（空）'}
function tagReviewNote(role){
 const review=role?.analysisResult?.analysis_quality?.tag_review;
 if(!review)return '';
 const messages=[], missing=review.missing_dimensions.map(id=>ATLAS.taxonomy.find(d=>d.id===id)?.name).filter(Boolean);
 if(missing.length)messages.push('未标注'+missing.join('、'));
 if(review.possible_omissions.length)messages.push('可能漏标'+review.possible_omissions.map(t=>t.name).join('、'));
 if(review.possible_conflicts.length)messages.push('请核对'+review.possible_conflicts.map(t=>t.existing+'与'+t.name).join('、'));
 return messages.length?'<p class="form-note" data-tag-review>'+esc(messages.join('。')+'。请以图片为准，无法确认的可留空。')+'</p>':'';
}
function analysisReview(role,result,uploadContext){
 const next=result.proposal;if(!next)throw new Error('分析预览未返回，请更新连接后重试');
 modal('分析结果对比','<p class="form-note">分析结果尚未写入素材。仅应用勾选字段；手动标签保留，锁定字段不可覆盖。</p>'+tagReviewNote(next)+'<div class="pro-review">'+Object.entries(analysisFieldNames).map(([key,label])=>{const locked=(role.analysisLocks||[]).includes(key)||!!role.relatedAssetIdentity&&key==='projects',changed=fieldText(role,key)!==fieldText(next,key);return '<section><label class="check"><input type="checkbox" data-review-field="'+key+'" '+(changed&&!locked?'checked':'')+' '+(locked||!changed?'disabled':'')+'>'+label+(locked?' · 已锁定':!changed?' · 无变化':'')+'</label><div class="pro-compare-text"><div><small>当前内容</small><p>'+esc(fieldText(role,key))+'</p></div><div><small>模型建议</small><p>'+esc(fieldText(next,key))+'</p></div></div></section>'}).join('')+'</div><p id="reviewError" class="error"></p><div class="dialog-actions"><button id="cancelAnalysisReview">取消</button><button id="applyAnalysisReview">应用选中字段</button></div>');
 $('#cancelAnalysisReview').onclick=()=>details(role,uploadContext);
 $('#applyAnalysisReview').onclick=async()=>{const button=$('#applyAnalysisReview'),fields=[...document.querySelectorAll('[data-review-field]:checked')].map(el=>el.dataset.reviewField);if(!fields.length){$('#reviewError').textContent='请勾选有变化且未锁定的字段';return}button.disabled=true;try{const saved=await post('/api/assets/analysis-apply',{identity:role.identity,revision:result.revision,result:result.result,source:result.source,fields});await refresh(true);details(saved.role,uploadContext);toast('已应用选中字段')}catch(e){$('#reviewError').textContent=e.message;button.disabled=false}};
}
function wireProDetail(role,uploadContext){
 if(role.uploadDraft)return;const actions=$('#modal .detail-copy .dialog-actions');actions.insertAdjacentHTML('beforeend','<button type="button" id="similarButton">查找相似</button>');$('#similarButton').onclick=()=>similarDialog(role);
}
$('#batchEditButton').onclick=()=>batchEditDialog();
function batchEditDialog(){
 const roles=state.roles.filter(r=>state.selected.has(r.identity));if(!roles.length)return;
 if(roles.length>50){toast('每批最多编辑50张，请减少选择');return}
 state.editTags=[];
 modal('批量编辑 · '+roles.length+' 张','<p class="form-note">作用于本页选中的主素材。修改灵感集会同步其集合；标签只修改所选图片。添加不同画风会替换原画风及其细分标签。移除时只选大类会移除整组，选细分则仅移除对应细分。重新分析会消耗所选模型额度。</p><label>操作<select id="batchAction"><option value="addTags">添加标签</option><option value="removeTags">移除标签</option><option value="addProjects">追加灵感集</option><option value="replaceProjects">替换灵感集</option><option value="analyze">重新分析</option></select></label><div id="batchTags"><div id="editTags" class="editor-tags"></div>'+tagAdder()+'</div><div id="batchProjects" hidden>'+projectPicker('batchProjectPicker')+'</div><div id="batchAnalysis" hidden>'+analysisModelSelect('batchAnalysisModel')+'<p class="form-note">按顺序分析每张素材，成功后应用下面勾选字段；锁定字段及手动标签保留。取消会在当前图片完成后停止，已完成项保留。</p><div class="pro-field-options">'+Object.entries(analysisFieldNames).map(([key,name])=>'<label class="check"><input type="checkbox" data-batch-analysis-field="'+key+'" '+(key==='tags'?'checked':'')+'>'+name+'</label>').join('')+'</div></div><p id="batchSummary" role="status"></p><p id="formError" class="error"></p><div class="dialog-actions"><button id="batchRun">确认执行</button><button id="batchStop" hidden>停止后续分析</button></div><div id="batchResults"></div>');
 const commit=wireManualTags('#formError');wireProjects('batchProjectPicker');let stopped=false;
 const change=()=>{const action=$('#batchAction').value;$('#batchTags').hidden=!action.endsWith('Tags');$('#batchProjects').hidden=!action.endsWith('Projects');$('#batchAnalysis').hidden=action!=='analyze';$('#batchSummary').textContent='将对 '+roles.length+' 张素材执行“'+$('#batchAction').selectedOptions[0].textContent+'”'+(action==='replaceProjects'?'，原灵感集将被替换':'')};$('#batchAction').onchange=change;change();
 $('#batchStop').onclick=()=>{stopped=true;$('#batchStop').disabled=true};
 $('#batchRun').onclick=async()=>{const action=$('#batchAction').value;if(action.endsWith('Tags')&&!commit())return;const fields=[...document.querySelectorAll('[data-batch-analysis-field]:checked')].map(el=>el.dataset.batchAnalysisField);if(action==='analyze'&&(!canAnalyze()||!fields.length)){$('#formError').textContent='请连接模型并选择要应用的字段';return}const tags=state.editTags.map(t=>({...t})),projects=selectedProjects('batchProjectPicker'),choice=$('#batchAnalysisModel')?.value,button=$('#batchRun');button.disabled=true;$('#batchAction').disabled=true;$('#formError').textContent='';let succeeded=0,failed=0;
  try{if(action!=='analyze'){const result=await post('/api/assets/batch-edit',{items:roles.map(r=>({identity:r.identity,revision:r.revision})),action,tags,projectNames:projects});succeeded=result.updated;await refresh(true);$('#modal').close();toast('已更新 '+succeeded+' 张素材');return}
   $('#batchStop').hidden=false;for(const item of roles){if(stopped||!$('#batchResults'))break;$('#batchSummary').textContent='正在分析 '+(succeeded+failed+1)+' / '+roles.length;try{const role=(await api('/api/assets/detail?identity='+encodeURIComponent(item.identity))).role;const result=await analyzeAsset(role,choice,true);await post('/api/assets/analysis-apply',{identity:role.identity,revision:result.revision,result:result.result,source:result.source,fields});succeeded++;if($('#batchResults'))$('#batchResults').insertAdjacentHTML('beforeend','<p>'+esc(role.name)+' · 完成</p>')}catch(e){failed++;if($('#batchResults'))$('#batchResults').insertAdjacentHTML('beforeend','<p class="error">'+esc(item.name)+' · '+esc(e.message)+'</p>')}}
   await refresh(true);if($('#batchSummary'))$('#batchSummary').textContent='完成 '+succeeded+' · 失败 '+failed+' · 未执行 '+(roles.length-succeeded-failed);
  }catch(e){if($('#formError'))$('#formError').textContent=e.message}finally{if(button.isConnected){button.disabled=false;$('#batchAction').disabled=false;$('#batchStop').hidden=true;button.textContent=action==='analyze'?'返回素材库':'确认执行';if(action==='analyze')button.onclick=()=>$('#modal').close()}}
 };
}
async function imageFingerprint(url){
 if(!url)throw new Error('没有预览图');const response=await fetch(url,{credentials:'same-origin'});if(!response.ok)throw new Error('图片读取失败');const image=await createImageBitmap(await response.blob()),canvas=document.createElement('canvas');canvas.width=9;canvas.height=8;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,9,8);ctx.drawImage(image,0,0,9,8);image.close();const pixels=ctx.getImageData(0,0,9,8).data;let bits='';const gray=i=>pixels[i*4]*.299+pixels[i*4+1]*.587+pixels[i*4+2]*.114;for(let y=0;y<8;y++)for(let x=0;x<8;x++)bits+=gray(y*9+x)>gray(y*9+x+1)?'1':'0';let hash='';for(let i=0;i<64;i+=4)hash+=parseInt(bits.slice(i,i+4),2).toString(16);return hash;
}
let proRun=0;
async function similarDialog(role){
 const run=++proRun;modal('查找相似素材','<p class="form-note">结合图像特征与标签筛选候选，不代表相同人物或相同作品。旧图片可先建立特征索引；压缩、裁剪可能影响结果。</p><div class="dialog-actions"><button id="indexSimilar">为已有素材建立索引</button><button id="stopSimilarIndex" hidden>停止索引</button><button id="backFromSimilar">返回详情</button></div><p id="similarStatus" role="status">正在查找…</p><p id="similarError" class="error"></p><div id="similarResults" class="pro-similar-grid"></div>');$('#modal').dataset.kind='similar';$('#backFromSimilar').onclick=()=>{proRun++;details(role)};let stopped=false;
 const current=()=>proRun===run&&$('#modal').open&&$('#modal').dataset.kind==='similar';
 async function search(){try{if(!role.visualHash){const hash=await imageFingerprint(role.imageUrl);await post('/api/assets/visual-index',{items:[{identity:role.identity,revision:role.revision,hash}]});role.visualHash=hash}const result=await api('/api/assets/similar?identity='+encodeURIComponent(role.identity));if(!current())return;$('#similarStatus').textContent='已搜索 '+result.scanned+' / '+result.total+' 张，候选中 '+result.indexed+' 张有图像特征'+(result.scanned<result.total?'；当前仅搜索最近5000张':'');$('#similarResults').innerHTML=result.matches.length?result.matches.map((match,i)=>'<div><button type="button" data-compare-similar="'+i+'"><img src="'+esc(match.role.imageUrl)+'" loading="lazy" alt="'+esc(match.role.name)+'"><span>'+esc(match.role.name)+'</span></button><p class="form-note">'+esc(match.reason)+'</p></div>').join(''):'<p class="muted">暂无接近的图片；可先建立索引，或补充标签。</p>';$('#similarResults').querySelectorAll('[data-compare-similar]').forEach(button=>button.onclick=()=>compareSimilar(role,result.matches[Number(button.dataset.compareSimilar)].role))}catch(e){if(current())$('#similarError').textContent=e.message}}
 $('#stopSimilarIndex').onclick=()=>{stopped=true;$('#stopSimilarIndex').disabled=true};
 $('#indexSimilar').onclick=async()=>{stopped=false;$('#indexSimilar').disabled=true;$('#stopSimilarIndex').hidden=false;$('#stopSimilarIndex').disabled=false;let cursor='',indexed=0,failed=0;try{do{const page=await api('/api/library/feature-candidates?cursor='+encodeURIComponent(cursor));for(const item of page.roles){if(stopped||!current())break;try{const hash=await imageFingerprint(item.imageUrl);await post('/api/assets/visual-index',{items:[{identity:item.identity,revision:item.revision,hash}]});indexed++}catch{failed++}if(current())$('#similarStatus').textContent='已索引 '+indexed+' 张 · 失败 '+failed}cursor=page.nextCursor}while(cursor&&!stopped&&current());if(current()){await search();$('#similarStatus').textContent+=' · 本次索引 '+indexed+'，失败 '+failed}}catch(e){if(current())$('#similarError').textContent=e.message}finally{if(current()){$('#indexSimilar').disabled=false;$('#stopSimilarIndex').hidden=true}}};
 await search();
}
async function compareSimilar(base,other){
 proRun++;try{const [a,b]=await Promise.all([api('/api/assets/detail?identity='+encodeURIComponent(base.identity)),api('/api/assets/detail?identity='+encodeURIComponent(other.identity))]);base=a.role;other=b.role;const main=(a.relatives||[]).find(r=>!r.relatedAssetIdentity&&!r.uploadDraft)||base;
 modal('图片对比','<div class="pro-image-compare">'+[base,other].map((r,i)=>'<section><h3>'+esc(r.name)+'</h3><button type="button" data-compare-zoom="'+i+'"><img src="'+esc(r.imageUrl)+'" alt="'+esc(r.name)+'"></button><p>'+esc(resolution(r))+' · '+esc(roleProjects(r).join('、'))+'</p>'+groupedTags(r.tags)+'<p>'+esc(r.description)+'</p></section>').join('')+'</div><p class="form-note">加入集合会复制候选图片，保留原素材和编号；集合副本不占编号，灵感集跟随当前主图。</p><p id="compareError" class="error"></p><div class="dialog-actions"><button id="backToSimilar">返回相似结果</button><button id="copySimilarToCollection" '+(other.identity===main.identity||other.relatedAssetIdentity===main.identity?'disabled':'')+'>复制加入集合</button></div>');document.querySelectorAll('[data-compare-zoom]').forEach(el=>el.onclick=()=>enlargeImage(el));$('#backToSimilar').onclick=()=>similarDialog(base);$('#copySimilarToCollection').onclick=async()=>{const button=$('#copySimilarToCollection');button.disabled=true;try{await post('/api/assets/copy-to-collection',{mainIdentity:main.identity,mainRevision:main.revision,identity:other.identity,revision:other.revision});await refresh(true);details(main);toast('已复制加入集合，原素材保留')}catch(e){$('#compareError').textContent=e.message;button.disabled=false}};
 }catch(e){toast(e.message)}
}
$('#healthButton').onclick=()=>healthDialog();
async function healthDialog(){
 const run=++proRun,session=uploadSession,owner=state.user?.id;modal('存储信息','<p class="form-note">容量仅统计当前账号图片，不代表平台配额；数据库、历史孤立对象及其他账号不计入。检查不会自动删除或改动数据。</p><div id="healthSummary">正在读取…</div><div class="dialog-actions"><button id="scanHealth">开始检查</button><button id="verifyDriveFiles" hidden>逐张核对网盘文件</button><button id="stopHealth" hidden>停止检查</button><button id="healthTasks">处理草稿与失败任务</button><button id="healthRecycle">打开回收站</button></div><p id="driveCheckNote" class="form-note" hidden></p><p id="healthProgress" role="status"></p><p id="healthError" class="error"></p><div id="healthIssues"></div>');$('#modal').dataset.kind='health';const current=()=>session===uploadSession&&!session.signal.aborted&&state.user?.id===owner&&proRun===run&&$('#modal').open&&$('#modal').dataset.kind==='health';let stopped=false,driveRun=null,driveReady=false;
 const verifyButton=$('#verifyDriveFiles'),driveNote=$('#driveCheckNote');
 async function showDriveCheck(){
  const status=backgroundBaidu||await loadBaiduStatus();
  if(!current()||status?.primaryStorage!=='baidu')return;
  driveReady=status.connection?.status==='connected';
  verifyButton.hidden=false;verifyButton.disabled=!driveReady||$('#scanHealth').disabled;
  driveNote.hidden=false;driveNote.textContent=driveReady?'逐张比对原图、预览和独立缩略图的实际大小与 MD5，包含回收站，跳过草稿。':'连接原来的百度网盘后即可逐张核对文件。';
 }
 showDriveCheck().catch(()=>{});
 verifyButton.onclick=async()=>{
  if(!driveReady||driveRun||!current())return;
  const control=new AbortController(),stop=()=>control.abort(),dialog=$('#modal');
  driveRun=control;session.signal.addEventListener('abort',stop,{once:true});dialog.addEventListener('close',stop,{once:true});
  verifyButton.disabled=true;$('#scanHealth').disabled=true;$('#stopHealth').hidden=false;$('#stopHealth').disabled=false;
  $('#healthIssues').replaceChildren();$('#healthError').textContent='';$('#healthProgress').textContent='正在读取素材清单…';
  const labels={original:'原图',preview:'预览',thumbnail:'缩略图'};
  function active(){control.signal.throwIfAborted();if(!current())throw new DOMException('核对已停止','AbortError');}
  try{
   await checkSavedDriveFiles(path=>api(path,{signal:control.signal,cache:'no-store'}),active,({checked,total,passed,failed,issues,complete})=>{
    $('#healthProgress').textContent=(complete?'核对完成':'正在核对')+' · '+checked+' / '+total+' 张 · 原图通过 '+passed.original+' 份 · 预览通过 '+passed.preview+' 份 · 缩略图通过 '+passed.thumbnail+' 份 · 失败 '+failed+' 份';
    for(const issue of issues){const line=document.createElement('p');line.textContent=issue.name+'（'+issue.id+'） · '+labels[issue.kind]+' · '+issue.error;$('#healthIssues').append(line);}
   });
  }catch(e){if(current())$('#healthError').textContent=e.name==='AbortError'?'已停止，本次核对未完成。':'本次核对未完成。'+e.message;}
  finally{dialog.removeEventListener('close',stop);session.signal.removeEventListener('abort',stop);driveRun=null;if(current()){verifyButton.disabled=!driveReady;$('#scanHealth').disabled=false;$('#stopHealth').hidden=true;}}
 };
 const names={main:'主素材',collections:'集合图片',drafts:'未保存草稿',recycle:'回收站'};
 function summary(rows){$('#healthSummary').innerHTML='<div class="pro-table-wrap"><table class="pro-table"><thead><tr><th>类别</th><th>数量</th><th>原图</th><th>已记录预览</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+names[r.category]+'</td><td>'+r.count+'</td><td>'+size(r.originalBytes)+'</td><td>'+size(r.previewBytes)+(r.unknownPreviews?'（'+r.unknownPreviews+' 张待检查）':'')+'</td></tr>').join('')+'</tbody></table></div>'}
 $('#healthTasks').onclick=showBackgroundTasks;$('#healthRecycle').onclick=()=>{$('#modal').close();state.view='recycle';state.selected.clear();refresh(true)};
 $('#stopHealth').onclick=()=>{stopped=true;driveRun?.abort();$('#stopHealth').disabled=true};
 $('#scanHealth').onclick=async()=>{stopped=false;verifyButton.disabled=true;$('#healthError').textContent='';$('#scanHealth').disabled=true;$('#stopHealth').hidden=false;$('#stopHealth').disabled=false;$('#healthIssues').innerHTML='';let cursor='',checked=0,issues=0,original=0,previews=0;try{do{const page=await api('/api/library/health?scan=1&cursor='+encodeURIComponent(cursor));if(!current())return;summary(page.summary);checked+=page.checked;original+=page.originalBytes;previews+=page.previewBytes;issues+=page.issues.length;for(const issue of page.issues){const box=document.createElement('div');box.className='setup-step';box.innerHTML='<strong>'+esc(issue.role.name)+'</strong><p>'+esc(issue.problems.join('；'))+'</p><button type="button">查看素材</button>';box.querySelector('button').onclick=()=>details(issue.role);if(issue.problems.includes('预览丢失')&&!issue.problems.includes('原图丢失')&&!issue.role.deletedAt&&!issue.role.cancelPending){const repair=document.createElement('button');repair.type='button';repair.textContent='重建预览';repair.onclick=async()=>{repair.disabled=true;try{const original=await fetch(issue.role.downloadUrl,{credentials:'same-origin'});if(!original.ok)throw new Error('原图读取失败');const file=await preview(new File([await original.blob()],'original',{type:original.headers.get('content-type')||'image/png'})),form=new FormData();form.set('identity',issue.role.identity);form.set('revision',String(issue.role.revision));form.set('preview',file);await api('/api/assets/repair-preview',{method:'POST',body:form});repair.textContent='已重建，请重新检查'}catch(e){repair.disabled=false;toast(e.message)}};box.append(repair)}$('#healthIssues').append(box)}cursor=page.nextCursor;$('#healthProgress').textContent='已检查 '+checked+' 张 · '+issues+' 张需处理 · 可读取原图 '+size(original)+' · 预览 '+size(previews)}while(cursor&&!stopped&&current());if(current())$('#healthProgress').textContent+=' · '+(stopped?'已停止，可重新检查':'检查完成')+'（检查期间的变化以重新检查为准）'}catch(e){if(current())$('#healthError').textContent=e.message}finally{if(current()){$('#scanHealth').disabled=false;verifyButton.disabled=!driveReady;$('#stopHealth').hidden=true}}};
 try{const result=await api('/api/library/health');if(current())summary(result.summary)}catch(e){if(current())$('#healthError').textContent=e.message}
}

async function clearBackupImport(batch, onlyInactive=false, owner=state.user?.id, session=uploadSession) {
 let result;
 do { result=await backupRequest({action:'cancel',batch,onlyInactive,paged:true},owner,session); }
 while(result.more);
 return result;
}

function checkBackupOwner(owner,session) {
 if (!owner || owner!==state.user?.id || session!==uploadSession || session.signal.aborted) throw new Error('账号或登录状态已变化');
}

function temporaryBackupError(error) {
 return error.name==='TypeError' || [408,429,500,502,503,504].includes(error.status);
}

async function backupRequest(payload,owner,session,checkProgress,rawRecord=false) {
 for(let attempt=0;;attempt++){
  checkBackupOwner(owner,session);checkProgress?.();
  try {
   const result=rawRecord&&payload.action==='record'
    ? await api('/api/library/backup?format=raw-record-v1',{method:'POST',signal:session.signal,headers:{
       'Content-Type':'application/json','X-Atlas-Backup-Batch':payload.batch,'X-Atlas-Backup-SHA256':payload.record.checksum
      },body:JSON.stringify(payload.record.data)})
    : await post('/api/library/backup',payload,session.signal);
   checkBackupOwner(owner,session);
   return result;
  }catch(error){
   checkBackupOwner(owner,session);
   if(attempt>=3 || !temporaryBackupError(error))throw error;
   await new Promise(resolve=>setTimeout(resolve,1000*2**attempt));
  }
 }
}

async function backupFingerprint(file) {
 // Hash fixed-size blocks, then their ordered digests, without buffering the entire archive.
 const block=4*1024*1024,digests=new Uint8Array(32*Math.ceil(file.size/block));
 for(let offset=0;offset<file.size;offset+=block){
  const bytes=await file.slice(offset,offset+block).arrayBuffer();
  digests.set(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),32*(offset/block));
 }
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',digests));
 return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
}

async function downloadPagedLibraryBackup(progress, signal, offerDownload, direct=false, control=null) {
 const filename='atlas-library-'+new Date().toISOString().replace(/:/g,'-')+'.atlas';
 const owner=state.user.id, session=uploadSession;
 const options={method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'X-Atlas-Owner':owner}};
 const blobParts=[];
 let file;
 function guard(){
  signal.throwIfAborted();
  if(session.signal.aborted||session!==uploadSession||state.user?.id!==owner)throw new Error('账号已变化');
 }
 async function checkpoint(){
  guard();
  if(control)await control.wait();
  guard();
 }
 // Retry only the read and validation. Never repeat an output write or mix library revisions.
 async function request(parameters,decode,stage='读取备份清单'){
  const url='/api/library/backup?'+new URLSearchParams(parameters);
  let verified=false;
  for(let retry=0;;){
   await checkpoint();
   const timed=typeof AbortSignal!=='undefined'&&AbortSignal.any&&AbortSignal.timeout;
   const attempt=timed?AbortSignal.any([signal,AbortSignal.timeout(90000)]):signal;
   let response;
   try{
    response=await fetch(url,{...options,signal:attempt});
    guard();
    if(response.ok){
     const value=await decode(response);
     await checkpoint();
     return value;
    }
   }catch(error){
    guard();
    if(!control||!['TypeError','TimeoutError','NetworkError','AbortError','SyntaxError'].includes(error.name))throw error;
    response=null;
   }
   const status=response?.status;
   if(response?.body?.cancel)await response.body.cancel().catch(()=>{});
   if(status===428&&!verified){
    verified=true;
    await confirmAccountPassword("完整备份包含所有原图");
    continue;
   }
   if(status===409)throw new Error('导出期间素材已变化，请重新下载');
   const message=stage+'失败'+(status?'（HTTP '+status+'）':'，请检查网络或网盘文件');
   if(!control||status&&![408,429,500,502,503,504].includes(status))throw new Error(message);
   if(retry<2){
    const waitSeconds=Number(response?.headers?.get?.('Retry-After'));
    const delay=waitSeconds>0?Math.min(60000,waitSeconds*1000):[1000,3000][retry];
    progress.textContent=message+'，正在重试 '+(++retry)+' / 2';
    await control.delay(delay);
   }else{
    control.pause(message);
    retry=0;
   }
  }
 }
 const index=()=>savedDriveIndex(after=>request({part:'index',after},r=>r.json()));
 async function write(part){guard();if(file)await file.write(part);else blobParts.push(part)}
 const signature=async text=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))));
 try{
  if(!direct && !window.atlasDesktop && typeof window.showSaveFilePicker==='function'){
   let handle;
   try { handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'素材库完整备份',accept:{'application/octet-stream':['.atlas']}}]}); }
   catch(error) {
    if(error.name==='AbortError')throw error;
   }
   guard();
   if(handle)file=await handle.createWritable();
  }
  guard();
  progress.textContent=file?'正在读取素材清单…':'正在读取素材清单，校验完成后可保存文件。';
  const header=await request({part:'header'},r=>r.text());
  const meta=JSON.parse(header);if(meta.format!=='atlas-library-backup'||meta.version!==1||!header.endsWith('\n'))throw new Error('备份头信息无效');
  const rows=await index();await write(header);
  let after='',count=0;
  for(const [id,revision] of rows){
   await checkpoint();
   const stage='读取第 '+(count+1)+' / '+rows.length+' 张';
   progress.textContent='正在'+stage+(file?'':'，完成后可保存文件');
   const blob=await request({part:'record',after,id,revision:String(revision)},async response=>{
    const data=await response.blob(),text=await data.text(),item=JSON.parse(text);
    if(!text.endsWith('\n')||item.data?.identity!==id||item.checksum!==await signature(JSON.stringify(item.data)))throw new Error('第 '+(count+1)+' 张素材文件校验失败');
    return data;
   },stage);
   await write(blob);after=id;count++;
   progress.textContent='已校验 '+count+' / '+rows.length+' 张';
   control?.mark(count,rows.length);
  }
  await checkpoint();
  progress.textContent='正在核对备份清单…';
  const finalHeader=await request({part:'header',check:'1'},r=>r.text()), finalIndex=await index();
  if(finalHeader!==header||JSON.stringify(finalIndex)!==JSON.stringify(rows))throw new Error('导出期间素材已变化，请重新下载');
  await checkpoint();
  control?.finish();
  await write(JSON.stringify({end:true,count})+'\n');
  guard();
  if(file){await file.close();file=null}else{
   const href=URL.createObjectURL(new Blob(blobParts,{type:'application/octet-stream'}));
   const link=document.createElement('a');link.href=href;link.download=filename;
   if(offerDownload)offerDownload(link,count);
   else {link.click();setTimeout(()=>URL.revokeObjectURL(href),60000)}
  }
  return count;
 }finally{if(file)await file.abort().catch(()=>{})}
}

// Keep verified progress in this dialog only. No image data in persistent browser storage.
function backupExportControls(progress,cancel,signal){
 const button=document.createElement('button');
 button.type='button';button.textContent='暂停导出';cancel.before(button);
 let paused=false,waiter=null,summary='',reason='';
 const status=()=>{progress.textContent=[reason,'已暂停',summary,'请保留此窗口，点击「继续导出」从断点继续。'].filter(Boolean).join(' · ')};
 function pause(message=''){
  paused=true;reason=message;button.textContent='继续导出';status();
 }
 function sleep(ms){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
   let timer;
   function wake(){
    if(timer!==undefined)clearTimeout(timer);
    signal.removeEventListener('abort',wake);
    waiter=null;
    if(signal.aborted)reject(signal.reason);else resolve();
   }
   waiter=wake;
   signal.addEventListener('abort',wake,{once:true});
   if(ms!==undefined)timer=setTimeout(wake,ms);
  });
 }
 button.onclick=()=>{
  if(!paused){pause();return}
  paused=false;button.textContent='暂停导出';progress.textContent='正在继续导出…';
  waiter?.();
 };
 return {
  pause,delay:sleep,
  mark(n,total){summary='已校验 '+n+' / '+total+' 张'},
  async wait(){while(paused){status();await sleep()}},
  finish(){button.remove();cancel.disabled=true},
  remove(){button.remove()}
 };
}

async function savedDriveIndex(readPage) {
  const rows=[];let after='';
  for(;;){
   const page=await readPage(after);
   if(!Array.isArray(page.rows)||page.rows.length>200)throw new Error('无效的素材索引');
   for(const row of page.rows){
    if(!Array.isArray(row)||typeof row[0]!=='string'||row[0]<=after||!Number.isSafeInteger(row[1]))throw new Error('无效的素材索引');
    rows.push(row);after=row[0];
   }
   if(page.rows.length<200)return rows;
  }
 }

async function checkSavedDriveFiles(read,active,progress) {
 async function request(parameters){
  const path='/api/library/health?'+new URLSearchParams(parameters);
  for(let attempt=0;;attempt++){
   active();
   try{
    const result=await read(path);active();
    if(attempt>=2||!result.files?.some(file=>file.retryable))return result;
   }catch(e){active();if(attempt>=2||!temporaryBackupError(e))throw e;}
   await new Promise(resolve=>setTimeout(resolve,750*2**attempt));
  }
 }
 const index=()=>savedDriveIndex(after=>request({verifyIndex:'1',after}));
 const rows=await index(),passed={original:0,preview:0,thumbnail:0};
 let checked=0,failed=0;
 function report(issues,complete=false){active();progress({checked,total:rows.length,passed,failed,issues,complete});}
 report([]);
 for(const [id,revision] of rows){
  const record=await request({verifyMedia:id,revision:String(revision)}),files=record.files;
  if(record.identity!==id||record.revision!==revision||!Array.isArray(files)||![2,3].includes(files.length)||
   files.some((file,i)=>file?.kind!==['original','preview','thumbnail'][i]||typeof file.ok!=='boolean'))throw new Error('核对结果与素材清单不符，请重试。');
  const issues=[];
  for(const file of files){
   if(file.ok)passed[file.kind]++;
   else {failed++;issues.push({id,name:record.name,kind:file.kind,error:file.error||'读取失败'});}
  }
  checked++;report(issues);
 }
 if(JSON.stringify(await index())!==JSON.stringify(rows))throw new Error('核对期间清单或版本已变化，请重新核对。');
 report([],true);
}

async function libraryBackupDialog(){
 modal('素材备份','<p>完整备份包含原图、预览、名称、标签、提示词和集合关系。导入追加为独立副本，主页编号重新分配。请保存好备份文件。</p><button id="exportLibraryBackup">下载完整备份</button><label>导入备份<input type="file" id="importLibraryBackup" accept=".atlas"></label><p id="backupProgress" role="status"></p><p id="backupError" class="error"></p>');
 const input=$('#importLibraryBackup'),progress=$('#backupProgress'),errorBox=$('#backupError'),close=$('#closeModal');
 const statusReady=globalThis.showBaiduStorageRequirement?.(input.closest('label'),'backup');
 const exportButton=$('#exportLibraryBackup');
 const direct=document.createElement('button');
 direct.type='button';direct.textContent='普通下载';
 direct.hidden=!!window.atlasDesktop||typeof window.showSaveFilePicker!=='function';
 exportButton.after(direct);
 const owner=state.user?.id,session=uploadSession,dialog=input.closest('dialog');
 let available;
 function releaseDownload(){
  if(!available)return;
  const link=available;
  available=null;link.remove();
  // Keep a just-started native download alive while its save dialog opens.
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  session.signal.removeEventListener('abort',releaseDownload);
  dialog?.removeEventListener('close',releaseDownload);
 }
 function offerDownload(link,count){
  checkBackupOwner(owner,session);
  if(!progress.isConnected||!dialog?.open){URL.revokeObjectURL(link.href);return}
  available=link;link.className='backup-download';link.textContent='保存备份文件（.atlas）';
  link.onclick=e=>{if(session.signal.aborted||state.user?.id!==owner)e.preventDefault()};
  progress.after(link);
  session.signal.addEventListener('abort',releaseDownload,{once:true});
  dialog.addEventListener('close',releaseDownload,{once:true});
  progress.textContent='已校验 '+count+' 张。若未弹出保存窗口，请查看下载记录或点击下方链接。';
  link.click();
 }
 if(statusReady){
  exportButton.disabled=direct.disabled=true;
  progress.textContent='正在检查网盘连接…';
  statusReady.then(()=>{
   progress.textContent='';
   if(!exportButton.isConnected)return;
   if(!backgroundBaidu){errorBox.textContent='无法读取存储状态，请重新打开素材备份。';return;}
   exportButton.disabled=direct.disabled=backgroundBaidu.primaryStorage==='baidu'&&backgroundBaidu.connection?.status!=='connected';
  });
 }
 exportButton.onclick=direct.onclick=async event=>{
  if(close.disabled||exportButton.disabled||session.signal.aborted||state.user?.id!==owner)return;
  releaseDownload();
  if(backgroundBaidu?.primaryStorage!=='baidu'){
   try{await ensureBackupAccess(session)}catch(error){if(!session.signal.aborted)errorBox.textContent=error.message;return}
   const link=document.createElement('a');link.href='/api/library/backup';link.download='atlas-library.atlas';link.click();return;
  }
  const run=new AbortController(),stop=()=>run.abort();
  dialog?.addEventListener('close',stop,{once:true});
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='取消导出';cancel.onclick=stop;progress.before(cancel);
  const control=backupExportControls(progress,cancel,run.signal);
  session.signal.addEventListener('abort',stop,{once:true});
  exportButton.disabled=direct.disabled=input.disabled=close.disabled=true;
  errorBox.textContent='';progress.textContent='正在准备备份…';
  try{
   const count=await downloadPagedLibraryBackup(progress,run.signal,offerDownload,event.currentTarget===direct,control);
   if(!available)progress.textContent='已保存 '+count+' 张';
  }catch(error){
   if(error.name==='AbortError')progress.textContent='导出已取消';
   else errorBox.textContent='导出失败。'+error.message+(direct.hidden?'':' 可尝试普通下载。');
  }finally{
   session.signal.removeEventListener('abort',stop);dialog?.removeEventListener('close',stop);
   control.remove();cancel.remove();
   if(session===uploadSession&&progress.isConnected)exportButton.disabled=direct.disabled=input.disabled=close.disabled=false;
  }
 };
 const discard=document.createElement('button'),again=document.createElement('button'),resume=document.createElement('button');
 resume.type='button';resume.textContent='继续迁移';resume.hidden=true;
 discard.textContent='放弃并清理此批暂存';again.textContent='另导入一份独立副本';
 discard.hidden=true;again.hidden=true;progress.after(resume,discard,again);
 let batch='',key='',running=false,abandon=false;
 const progressKey=()=>key+':'+batch+':accepted';

 function releaseFile(){
  resume.onclick=null;resume.hidden=true;
  dialog?.removeEventListener('close',releaseFile);session.signal.removeEventListener('abort',releaseFile);
 }
 function offerResume(file){
  if(!input.isConnected || (dialog&&!dialog.open) || session.signal.aborted)return;
  resume.onclick=()=>importFile(file);resume.hidden=false;
  dialog?.addEventListener('close',releaseFile,{once:true});session.signal.addEventListener('abort',releaseFile,{once:true});
 }
 function showCompleted(total){
  discard.hidden=true;again.hidden=false;
  progress.textContent='已导入 '+total+' 张';errorBox.textContent='';
  if(state.user?.id===owner)refresh(true).catch(error=>{errorBox.textContent='素材已保存，列表刷新失败：'+error.message});
 }
 function allowNewBatch(){
  localStorage.setItem(key,crypto.randomUUID());localStorage.removeItem(progressKey());
  again.hidden=true;discard.hidden=true;
  errorBox.textContent='';progress.textContent='可重新选择备份文件。';
 }
 again.onclick=()=>{checkBackupOwner(owner,session);if(confirm('再次导入会创建独立副本，继续吗？'))allowNewBatch()};
 async function discardBatch(){
  const result=await clearBackupImport(batch,false,owner,session);
  if(result.state==='completed'){showCompleted(result.imported);return}
  allowNewBatch();progress.textContent='已放弃并清理此批暂存。';
 }
 discard.onclick=async()=>{
  if(!batch||!confirm('放弃此批导入并清理其暂存文件？'))return;
  releaseFile();abandon=true;discard.disabled=true;
  if(running){progress.textContent='正在等当前请求结束，随后清理此批暂存。';return}
  input.disabled=true;close.disabled=true;
  try{await discardBatch()}catch(error){errorBox.textContent=error.message+'。可继续清理此批暂存。'}
  finally{discard.disabled=false;input.disabled=false;close.disabled=false}
 };

 api('/api/library/backup?pending=1',{signal:session.signal}).then(async({pending})=>{
  if(!pending?.length || !input.isConnected)return;
  const cleanup=document.createElement('button'),note=document.createElement('p');
  cleanup.hidden=true;progress.before(cleanup,note);
  const rows=[];
  for(const row of pending){
   const known=row.state || (await backupRequest({action:'status',batch:row.batch},owner,session)).state;
   rows.push({batch:row.batch,state:known});
  }
  async function clearRows(resumeOnly){
   cleanup.disabled=true;
   try{
    for(const row of rows){
     if(row.state==='done'||(resumeOnly&&row.state!=='cancelling'))continue;
     note.textContent='正在清理已中断的导入。';
     await clearBackupImport(row.batch,true,owner,session);row.state='done';
    }
    note.textContent=rows.every(row=>row.state==='done')?'已清理中断的导入。':'';
   }catch(error){note.textContent=error.message}
   finally{
    const cancelling=rows.some(row=>row.state==='cancelling');
    cleanup.hidden=rows.every(row=>row.state==='done');cleanup.disabled=false;
    cleanup.textContent=cancelling?'继续已开始的清理':'清理已中断的导入';
    cleanup.onclick=()=>{if(cancelling||confirm('放弃这些已中断的导入并清理暂存文件？'))void clearRows(cancelling)};
   }
  }
  await clearRows(true);
 }).catch(error=>{if(input.isConnected&&owner===state.user?.id)errorBox.textContent=error.message});
 input.onchange=()=>importFile(input.files[0]);
 async function importFile(file){
  if(!file||running||close.disabled)return;
  releaseDownload();releaseFile();running=true;abandon=false;batch='';key='';
  input.disabled=true;close.disabled=true;discard.hidden=true;again.hidden=true;
  discard.disabled=false;errorBox.textContent='';progress.textContent='正在核对备份文件。';
  let reader,count=0,acknowledged=0,ended=false,metadata=null,pending='',rawRecords=false;
  const decoder=new TextDecoder();
  function checkActive(){
   checkBackupOwner(owner,session);
   if(abandon)throw new Error('已请求放弃导入');
  }
  async function record(line){
   if(!line.trim())return;
   checkActive();
   const item=JSON.parse(line);
   if(ended)throw new Error('备份结束后仍有数据');
   if(!metadata){
    if(item.format!=='atlas-library-backup'||item.version!==1)throw new Error('不支持的备份格式');
    metadata={projects:item.projects||[],labels:item.labels||[]};return;
   }
   if(item.end){if(item.count!==count)throw new Error('备份数量不完整');ended=true;return}
   if(count>=acknowledged){
    await backupRequest({action:'record',batch,record:item},owner,session,checkActive,rawRecords);
    localStorage.setItem(progressKey(),String(count+1));
   }
   count++;progress.textContent='已校验并暂存 '+count+' 张';
  }
  try{
   const fingerprint=await backupFingerprint(file);checkActive();
   key='atlas:backup-import:'+owner+':'+fingerprint;
   batch=localStorage.getItem(key)||'file-'+fingerprint;
   const status=await backupRequest({action:'status',batch},owner,session);
   rawRecords=status.recordEncoding==='raw-record-v1';
   if(status.state==='completed'){showCompleted(status.imported);return}
   if(status.state==='cancelled'){allowNewBatch();return}
   if(status.state==='cancelling'){progress.textContent='此批正在清理。';await discardBatch();return}
   if(status.state==='receiving')acknowledged=Number(localStorage.getItem(progressKey()))||0;
   discard.hidden=false;
   reader=file.stream().getReader();
   while(true){
    checkActive();
    const {value,done}=await reader.read();pending+=decoder.decode(value,{stream:!done});
    let index;
    while((index=pending.indexOf('\n'))>=0){await record(pending.slice(0,index));pending=pending.slice(index+1)}
    if(pending.length>60000000)throw new Error('备份记录过大');
    if(done)break;
   }
   if(pending.trim())await record(pending);
   if(!metadata||!ended)throw new Error('备份文件不完整');
   checkActive();
   const receipt={action:'finish',batch,count,metadata};
   let result;
   try{result=await post('/api/library/backup',receipt,session.signal)}
   catch(error){
    checkBackupOwner(owner,session);
    const status=await backupRequest({action:'status',batch},owner,session);
    if(status.state==='completed'){showCompleted(status.imported);return}
    checkActive();
    if(status.state!=='receiving'||!temporaryBackupError(error))throw error;
    result=await backupRequest(receipt,owner,session,checkActive);
   }
   checkBackupOwner(owner,session);showCompleted(result.imported);
  }catch(error){
   if(owner!==state.user?.id || session.signal.aborted){errorBox.textContent='账号或登录状态已变化';return}
   if(abandon&&batch){
    try{await discardBatch()}catch(cleanupError){errorBox.textContent=cleanupError.message+'。可继续清理此批暂存。'}
   }else{
    if(batch&&error.status===400)localStorage.removeItem(progressKey());
    discard.hidden=!batch;
    if(batch)offerResume(file);
    errorBox.textContent=error.message+(batch?'。此批进度已保留，可点「继续迁移」或重新选择同一备份文件。':'');
   }
  }finally{
   if(reader){await reader.cancel().catch(()=>{});reader.releaseLock()}
   running=false;input.disabled=false;input.value='';close.disabled=false;discard.disabled=false;
  }
 }
}
const backupMenuButton=document.createElement('button');backupMenuButton.type='button';backupMenuButton.className='text-button';backupMenuButton.innerHTML='<span class="sidebar-icon" aria-hidden="true">⇩</span> <span class="sidebar-label">素材备份</span>';backupMenuButton.onclick=libraryBackupDialog;$('#healthButton')?.after(backupMenuButton);

async function postSaveRetries(){try{const data=await api('/api/library/post-save');const root=$('#backgroundTasksBody');if(!root)return;for(const row of data.pending||[]){const button=document.createElement('button');button.textContent='重试保存后处理 · '+row.name;button.onclick=async()=>{button.disabled=true;try{const r=await post('/api/upload-batches',{batch:row.batch,action:'save',mode:'collection'});if(r.backupError)throw new Error(r.backupError);button.remove();toast('后处理完成')}catch(e){toast(e.message);button.disabled=false}};root.append(button)}}catch{}}
const originalShowBackgroundTasks=showBackgroundTasks;showBackgroundTasks=async function(){await originalShowBackgroundTasks();await postSaveRetries()};$('#tasksButton').onclick=showBackgroundTasks;
