import fs from "node:fs";import assert from "node:assert/strict";import {JSDOM} from "jsdom";
const workerSource=fs.readFileSync("dist/server/index.js","utf8"),staticStart=workerSource.indexOf("const STATIC=")+"const STATIC=".length,compiled=JSON.parse(workerSource.slice(staticStart,workerSource.indexOf(";\n",staticStart))),scriptText=name=>Buffer.from(compiled["/"+name].base64,"base64").toString();
const dom=new JSDOM(fs.readFileSync("public/index.html","utf8"),{url:"https://local.test",runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window,d=w.document;
const nativeMatches=w.Element.prototype.matches;w.Element.prototype.matches=function(selector){return selector===":popover-open"?this.dataset.popoverOpen==="true":nativeMatches.call(this,selector)};w.HTMLElement.prototype.showPopover=function(){this.dataset.popoverOpen="true"};w.HTMLElement.prototype.hidePopover=function(){this.dataset.popoverOpen="false"};w.URL.createObjectURL=()=>"blob:https://local.test/selected-image";w.URL.revokeObjectURL=()=>{};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;setTimeout(()=>this.dispatchEvent(new w.Event("close")),0)};
const role={id:"CHAR-00001",identity:"one",revision:1,name:"童年角色",filename:"角色.png",description:"画面描述",projectName:"我自己的项目",tags:[{dimension:"style",name:"照片写实"},{dimension:"hairstyle",name:"长发"},{dimension:"mood",name:"清冷"},{dimension:"makeup",name:"自然妆"},{dimension:"theme",name:"仙侠"},{dimension:"age",name:"儿童"},{dimension:"gender",name:"女性"},{dimension:"era",name:"民国"},{dimension:"clothing",name:"旗袍"}],width:1440,height:2160,size:2400000,createdAt:"2026-10-04T00:00:00Z",generationPrompt:"用户的提示词",imageUrl:"/api/assets/CHAR-00001/preview?v=one",downloadUrl:"/api/assets/CHAR-00001/download?v=one"};
let activeAnalysis=0,peakAnalysis=0;const calls=[];let recycle=[{...role,id:"CHAR-00002",identity:"deleted",deletedAt:"2026-10-04",revision:2}],roles=[role],user=null,labels=[],config=null;let result;let drafts=[];let uploadNumber=90000;
let projects=[{id:"parent-one",name:role.projectName,parent_id:null}];
w.fetch=async(path,opts={})=>{
 if(path==="http://127.0.0.1:4379/analyze"){calls.push({path,opts});activeAnalysis++;peakAnalysis=Math.max(peakAnalysis,activeAnalysis);await new Promise(r=>setTimeout(r,25));activeAnalysis--;return {ok:true,json:async()=>({result:{shortName:"本机命名"},model:opts.headers["X-Atlas-Model"],reasoning:opts.headers["X-Atlas-Reasoning"]})}}
 if(String(path).includes("/preview?v=upload-"))return {ok:true,arrayBuffer:async()=>Uint8Array.from([255,216,255,217]).buffer};
 if(path==="http://127.0.0.1:4379/health")return {ok:true,json:async()=>({version:3,maxConcurrent:3,providers:{codex:{installed:true,loggedIn:true,status:"已登录 ChatGPT"},gemini:{installed:true,loggedIn:true,status:"已检测到 Google 登录缓存"}},model:"gpt-6-luna",reasoning:"low",models:[{id:"gpt-6-luna",name:"GPT-6 Luna",efforts:["low","high"]},{id:"gpt-6-sol",name:"GPT-6 Sol",efforts:["low","medium","high"]},{id:"gemini-2.5-flash-lite",name:"Gemini Flash Lite",provider:"gemini",efforts:["default"]}]})};
 if(String(path).startsWith("/api/library?"))path="/api/library";calls.push({path,opts});let body=opts.body&&!(opts.body instanceof w.FormData)?JSON.parse(opts.body):{};
 if(path==="/api/assets"&&opts.method==="POST"){const n=uploadNumber++,identity="upload-"+n;const created={...role,name:opts.body.get("name")||role.name,id:"CHAR-"+n,identity,uploadDraft:true,uploadBatch:opts.body.get("uploadBatch"),relatedAssetIdentity:opts.body.get("relatedAssetIdentity")||"",uploadAutoAnalyze:opts.body.get("uploadAutoAnalyze")==="1",imageUrl:"/api/assets/CHAR-"+n+"/preview?v="+identity};drafts.push(created);result={role:created}}
 else if(String(path).includes("/analysis-result?v=upload-")){const item=[...drafts,...roles].find(r=>r.identity===body.identity);Object.assign(item,{analysisStatus:"done"});result={role:{...item},acceptedCount:2}}
 else if(path==="/api/upload-batches"){const selected=drafts.filter(r=>r.uploadBatch===body.batch&&(!body.identities||body.identities.includes(r.identity)));let main;if(body.action==='save'&&body.mode==='collection'){main=selected.find(r=>r.identity===body.mainIdentity);for(const r of selected)Object.assign(r,{relatedAssetIdentity:r===main?'':main.identity,id:r===main?main.id:'collection'});}drafts=drafts.filter(r=>!selected.includes(r));if(body.action==="save")roles.push(...selected.map(r=>({...r,uploadDraft:false})));result={saved:selected.length,roles:body.action==="save"?selected.map(r=>({...r,uploadDraft:false})):[],...(main?{main:{...main,uploadDraft:false}}:{}),deleted:selected.length,failed:0,backupQueued:body.action==="save"}}
 else if(String(path).startsWith("/api/storage/baidu"))result={configured:false,connection:null,counts:{done:20},taskCounts:{pending:4,done:0,failed:1},tasks:[{id:"backup-current",createdAt:"2026-10-05T00:00:00Z",counts:{pending:4,done:0,failed:1}}],recent:[]};
 else if(path==="/api/analysis-skill")result={skill:null};
 else if(path==="/api/auth/me")result={user,ownerSetup:false};
 else if(path==="/api/auth/login")result={user:{id:"independent",name:"user",email:body.email}};
 else if(path==="/api/auth/register"){user={id:"independent",name:body.name,email:body.email};result={user,recoveryCode:"one-time-recovery-code"}}
 else if(path==="/api/upload-state")result={taskAssets:[...drafts,...roles].filter(r=>body.identities.includes(r.identity))};
 else if(path==="/api/library")result={roles:roles.filter(r=>!r.relatedAssetIdentity),collections:roles.filter(r=>r.relatedAssetIdentity),drafts,recycle,labels,projects,analysisEnabled:!!config,modelConfig:config};
 else if(path==="/api/assets/batch-download")return {ok:true,status:200,blob:async()=>new w.Blob(["test zip"],{type:"application/zip"})};
 else if(path==="/api/assets/purge"){const before=recycle.length;recycle=recycle.filter(r=>!body.items.some(i=>i.identity===r.identity&&i.revision===r.revision));result={deleted:before-recycle.length,failed:0}}
 else if(path==="/api/assets/restore"){roles.push({...recycle[0],deletedAt:null});recycle=[];result={ok:true}}
 else if(path==="/api/projects"){const p={...body,id:"project-"+projects.length,parent_id:body.parentId||null};projects.push(p);result={project:p}}
 else if(path==="/api/tags"){labels.push(body);result={tag:body}}
 else if(path==="/api/model-config"){if(opts.method==="PUT")config={...body,hasKey:true};result={config,available:true}}
 else if(path.startsWith("/api/assets/")&&opts.method==="PATCH"&&drafts.some(r=>r.identity===body.identity)){const target=drafts.find(r=>r.identity===body.identity);Object.assign(target,body,{revision:target.revision+1});result={role:{...target}}}
 else if(path.startsWith("/api/assets/")&&opts.method==="PATCH"&&roles.some(r=>r.relatedAssetIdentity&&r.identity===body.identity)){
  const target=roles.find(r=>r.identity===body.identity);Object.assign(target,body,{revision:target.revision+1});result={role:{...target}};
 }
 else if(path.startsWith("/api/assets/CHAR-00001")&&opts.method==="PATCH"){roles=[{...role,...body}];for(const tag of body.tags||[])if(!labels.some(t=>t.dimension===tag.dimension&&t.name===tag.name))labels.push({...tag,groupName:"自定义"});result={role:roles[0]}}
 else if(path==="/api/assets/promote"){const main=roles.find(r=>r.identity===body.mainIdentity),next=roles.find(r=>r.identity===body.identity),id=main.id;main.id="collection";main.relatedAssetIdentity=next.identity;main.revision++;if(body.deletePrevious){roles=roles.filter(r=>r!==main);recycle.push({...main,deletedAt:"2026-10-11"})}for(const member of [...roles,...drafts])if(member!==next&&member!==main&&member.relatedAssetIdentity===main.identity){member.relatedAssetIdentity=next.identity;member.revision++}next.id=id;next.relatedAssetIdentity="";next.revision++;result={role:{...next},relatives:[...roles,...drafts].filter(r=>r.identity===next.identity||r.relatedAssetIdentity===next.identity)}}
 else if(path==="/api/assets/delete"){const removed=roles.filter(r=>body.items.some(i=>i.identity===r.identity&&i.revision===r.revision));if(body.collectionOnly)assert(removed.every(r=>r.relatedAssetIdentity));roles=roles.filter(r=>!removed.includes(r));recycle.push(...removed.filter(r=>r.relatedAssetIdentity).map(r=>({...r,revision:r.revision+1,deletedAt:"2026-10-11"})));result={deleted:removed.length}}
 else if(path==="/api/auth/sessions")result={sessions:[]};
 else if(path==="/api/auth/logout")result={ok:true};
 else throw new Error("Unexpected UI API call "+path);
 const reply=result;return{ok:true,status:200,json:async()=>reply};
};
const downloads=[];w.URL.createObjectURL=()=>"blob:test";w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download)};w.setInterval=()=>0;w.eval(scriptText("data.js")+";globalThis.seed=ATLAS");labels=w.seed.taxonomy.flatMap(d=>d.groups.flatMap(g=>g.values.map(name=>({dimension:d.id,name,groupName:g.name}))));
w.ATLAS=w.seed;w.eval(scriptText("tag-groups.js"));w.eval(scriptText("app.js")+"\nglobalThis.taskChecks={deleteCollectionMain,loadDetail,hydrateUploadJob,analysisReview,editRole,renderDetails,similarDialog,compareSimilar,healthDialog,reconcileUploadItem,saveUploadTask,restoreUploadJobs,uploadJobs,state,updateSyncLabel,continueUpload,openUploadTask,refresh,render,libraryURL,codexLocal};\n"+scriptText("storage.js"));
const wait=()=>new Promise(resolve=>setTimeout(resolve,0)),click=s=>{assert(d.querySelector(s),"Missing selector "+s);d.querySelector(s).click()},change=s=>d.querySelector(s).dispatchEvent(new w.Event("change",{bubbles:true}));
await wait();assert.equal(d.querySelector("#authScreen").hidden,false);click('[data-auth="register"]');const f=d.querySelector("#authForm");f.elements.inviteCode.value="a".repeat(43);f.elements.email.value="user@example.com";f.elements.name.value="独立用户";f.elements.password.value="long-enough-password";f.elements.confirmPassword.value="long-enough-password";f.dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();
assert.equal(d.querySelector("#app").hidden,false);assert.equal(d.querySelector("#authScreen").hidden,true);assert(d.querySelector("#modalContent").textContent.includes("恢复代码"));click("#savedRecovery");
assert(d.querySelector(".card-actions a[download]"));assert(d.querySelector("[data-edit]"));assert.equal(d.querySelector("#viewTitle").textContent,"灵感总览");assert.equal(d.querySelector("#stats"),null);assert.equal(d.querySelector("#navCount"),null);assert.equal(d.querySelector(".header-actions").hidden,false);assert.equal(d.querySelector("#selectAll").textContent,"全选");assert.equal(d.querySelectorAll("[data-filter-trigger]").length,7);assert(!d.querySelector("#toggleFilters"));assert(!d.body.textContent.includes("年龄阶段"));assert(!d.body.textContent.includes("LIBRARY001"));
const openList=key=>click('[data-filter-trigger="'+key+'"]');
const chooseFilter=value=>click('#filterPopover [data-value="'+value+'"]');
const detailFilter=value=>click('#filterPopover [data-detail-value="'+value+'"]');
const parentOptions=()=>[...d.querySelectorAll('#filterPopover .filter-parent')].map(b=>b.dataset.value);
const detailsShown=()=>[...d.querySelectorAll('#filterPopover [data-detail-value]')].map(b=>b.dataset.detailValue).filter(Boolean);
const currentFilters=()=>JSON.parse(new URL(w.taskChecks.libraryURL(),'https://local.test').searchParams.get('filters'));
const outside=()=>d.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));
assert.deepEqual([...d.querySelectorAll('#filters .filter-trigger')].map(b=>b.firstElementChild.textContent),['画面风格','题材类型','性别呈现','服饰造型','发型发色','人物气质','妆容细节']);
assert(!d.querySelector('[data-style-family]'));
openList('style');assert.deepEqual(parentOptions(),['写实摄影','半写实风','动漫漫画','三维渲染','卡通插画','艺术绘画']);
const group=(parent,...details)=>({parent,details});
const automatic=(...groups)=>({mode:'auto',groups});
const shownCards=()=>d.querySelectorAll('.card').length;
const doneFilter=()=>click('#filterPopover .filter-done');
const chips=()=>[...d.querySelectorAll('#activeFilters [data-remove-filter]')].map(b=>b.dataset.removeFilter);
const setMode=mode=>{
 const select=d.querySelector('#filterPopover .filter-mode');
 assert(select&&!select.closest('[hidden]'));select.value=mode;change('#filterPopover .filter-mode');
};
assert.equal(d.querySelector('#filterPopover .filter-clear').textContent,'清空选择');
assert.equal(d.querySelector('#filterPopover .filter-done').textContent,'完成');
assert.deepEqual(detailsShown(),[]);
chooseFilter('写实摄影');assert.equal(detailsShown().length,8);
assert.deepEqual(chips(),['写实摄影']);assert.equal(shownCards(),1);
outside();assert(!d.querySelector('#filterPopover'));assert.deepEqual(currentFilters(),{style:automatic(group('写实摄影'))});
openList('style');detailFilter('人像写真');assert.equal(shownCards(),0);
detailFilter('');assert.equal(shownCards(),1);
detailFilter('超写实');assert.equal(shownCards(),1);
chooseFilter('半写实风');assert(detailsShown().includes('超写实'));detailFilter('游戏原画');
assert.deepEqual(currentFilters(),{style:automatic(group('写实摄影','超写实'),group('半写实风','游戏原画'))});
assert.equal(shownCards(),1,'Alternative styles are combined by default');
chooseFilter('动漫漫画');assert(detailsShown().includes('日系动漫'));assert(detailsShown().includes('游戏原画'));
chooseFilter('半写实风');assert(!detailsShown().includes('游戏原画'));assert.deepEqual(chips(),['超写实','动漫漫画']);
click('#filterPopover .filter-clear');assert.deepEqual(currentFilters(),{});outside();
openList('theme');assert.deepEqual(parentOptions(),['东方古风','奇幻神话','科幻未来','现实人物','自然生灵','空间静物']);
chooseFilter('东方古风');assert.equal(shownCards(),1);
const historicalThemes=['仙侠','武侠','古典宫廷','民俗志怪','古风人像'];
assert.deepEqual(detailsShown(),historicalThemes);
detailFilter('古风人像');assert.deepEqual(currentFilters(),{theme:automatic(group('东方古风','古风人像'))});
assert.equal(shownCards(),0);
detailFilter('仙侠');assert.equal(shownCards(),1);
chooseFilter('科幻未来');assert.equal(shownCards(),1);assert(detailsShown().includes('仙侠'));
chooseFilter('东方古风');assert.equal(shownCards(),0);assert(!detailsShown().includes('仙侠'));
d.querySelector('#filterPopover .filter-parent').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
assert.equal(d.querySelector('#filterPopover'),null);assert.deepEqual(chips(),['科幻未来']);click('#clearFilters');
openList('gender');chooseFilter('女性');chooseFilter('男性');
assert.equal(shownCards(),1);assert.deepEqual(currentFilters().gender,automatic(group('女性'),group('男性')));
chooseFilter('女性');assert.equal(shownCards(),0);
chooseFilter('男性');assert.deepEqual(currentFilters(),{});
chooseFilter('女性');doneFilter();assert(!d.querySelector('#filterPopover'));
const traitGroups={
 clothing:['日常礼服','传统服饰','职业制服','幻想服装','潮流穿搭','款式配饰'],
 hairstyle:['头发长度','卷直质感','扎发披发','刘海分缝','基础发色','彩染发色'],
 mood:['温柔治愈','清冷沉静','活泼灵动','英气威严','浪漫梦幻','神秘暗黑'],
 makeup:['日常妆容','古典舞台','潮流彩妆','奇幻特效','底妆唇色','眼妆彩绘']
};
for(const [key,parent,term] of [['clothing','传统服饰','旗袍'],['hairstyle','头发长度','长发'],['mood','清冷沉静','清冷'],['makeup','日常妆容','自然妆']]){
 openList(key);assert.deepEqual(parentOptions(),traitGroups[key]);assert.deepEqual(detailsShown(),[]);
 chooseFilter(parent);assert.deepEqual(currentFilters()[key],automatic(group(parent)));assert.equal(shownCards(),1);
 detailFilter(term);assert.equal(shownCards(),1);assert.deepEqual(currentFilters()[key],automatic(group(parent,term)));doneFilter();
}
// Match all seven dimensions on a single asset, including compatible details in the same group.
const originalRoles=w.taskChecks.state.roles;
w.taskChecks.state.roles=[{...role,tags:[...role.tags,
 {dimension:'clothing',name:'长裙'},{dimension:'clothing',name:'发饰'},{dimension:'hairstyle',name:'黑发'},
 {dimension:'hairstyle',name:'双马尾'},{dimension:'mood',name:'安静'},{dimension:'makeup',name:'红唇'}]}];
openList('style');chooseFilter('写实摄影');doneFilter();
openList('theme');chooseFilter('东方古风');detailFilter('仙侠');doneFilter();
openList('clothing');chooseFilter('款式配饰');detailFilter('长裙');detailFilter('发饰');assert.equal(shownCards(),1);
detailFilter('面纱');assert.equal(shownCards(),0);detailFilter('面纱');doneFilter();
openList('mood');detailFilter('安静');assert.equal(shownCards(),1);
detailFilter('沉稳');assert.equal(shownCards(),0);detailFilter('沉稳');doneFilter();
openList('makeup');chooseFilter('底妆唇色');detailFilter('红唇');assert.equal(shownCards(),1);doneFilter();
openList('hairstyle');detailFilter('短发');assert.equal(shownCards(),1);
detailFilter('短发');assert.deepEqual(currentFilters().hairstyle,automatic(group('头发长度','长发')));
chooseFilter('基础发色');detailFilter('黑发');detailFilter('白发');
const filterSearch=d.querySelector('#filterPopover input');
filterSearch.value='马尾';filterSearch.dispatchEvent(new w.Event('input',{bubbles:true}));
assert(detailsShown().includes('双马尾'));detailFilter('双马尾');
assert.equal(Object.keys(currentFilters()).length,7);
assert.deepEqual(currentFilters().hairstyle,automatic(group('头发长度','长发'),group('基础发色','黑发','白发'),group('扎发披发','双马尾')));
assert.equal(shownCards(),1,'Black OR white hair, AND long hair, AND twin tails');
assert.match(d.querySelector('[data-filter-trigger="hairstyle"]').textContent,/已选\s*4/);
for(const key of ['ArrowUp','ArrowDown']){
 const arrow=new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});
 d.querySelector('#filterPopover .filter-mode').dispatchEvent(arrow);
 assert(!arrow.defaultPrevented,'Preserve native keyboard navigation on the match mode selector');
}
setMode('all');assert.equal(currentFilters().hairstyle.mode,'all');assert.equal(shownCards(),0);
assert.match(d.querySelector('#filterPopover .filter-total').textContent,/\b0\s*项/);
setMode('any');assert.equal(currentFilters().hairstyle.mode,'any');assert.equal(shownCards(),1);
assert.match(d.querySelector('#activeFilters .filter-total').textContent,/\b1\s*项/);
setMode('auto');doneFilter();assert(!d.querySelector('#filterPopover'));
click('#activeFilters [data-remove-filter="黑发"]');assert.equal(shownCards(),0);
assert(chips().includes('白发')&&chips().includes('双马尾')&&!chips().includes('黑发'));
openList('hairstyle');setMode('any');assert.equal(shownCards(),1,'Long hair alone suffices in any mode');
setMode('auto');assert.equal(shownCards(),0,'Automatic mode requires a matching hair color');doneFilter();
click('#activeFilters [data-remove-filter="白发"]');assert.equal(shownCards(),1);
openList('hairstyle');click('#filterPopover .filter-clear');assert(!currentFilters().hairstyle);
assert.equal(Object.keys(currentFilters()).length,6);outside();
openList('hairstyle');chooseFilter('基础发色');detailFilter('白发');assert.equal(shownCards(),0);
detailFilter('白发');assert(!currentFilters().hairstyle);assert.equal(shownCards(),1);
click('#clearFilters');assert.deepEqual(currentFilters(),{});assert.deepEqual(chips(),[]);
w.taskChecks.state.roles=originalRoles;w.taskChecks.render();
for(const [key,oldName,parent,name] of [
 ['makeup','日常妆','日常妆容','自然妆'],
 ['makeup','素颜感','日常妆容','裸妆'],
 ['clothing','修仙/仙侠服饰','幻想服装','仙侠服饰']
]){
 openList(key);
 const search=d.querySelector('#filterPopover input');
 search.value=oldName;search.dispatchEvent(new w.Event('input',{bubbles:true}));
 assert(!detailsShown().includes(oldName));assert(detailsShown().includes(name));
 detailFilter(name);
 assert.deepEqual(currentFilters(),{[key]:automatic(group(parent,name))});
 click('#clearFilters');
}
for(const query of ['儿童','民国','中世纪','']){
 d.querySelector('#search').value=query;
 d.querySelector('#search').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelectorAll('.card').length,query==='中世纪'?0:1);
}
click("[data-detail]");
assert.deepEqual([...d.querySelectorAll(".info-grid dt")].map(e=>e.textContent),["灵感集","分辨率","大小","时间"]);assert(d.querySelector("#modalContent").textContent.includes("1440 × 2160"));assert(!d.querySelector(".info-grid").textContent.includes("源文件"));assert(!d.querySelector(".info-grid").textContent.includes("2:3"));let copiedPrompt="";Object.defineProperty(w.navigator,"clipboard",{configurable:true,value:{writeText:async text=>{copiedPrompt=text}}});click("#copyPrompt");await wait();assert.equal(copiedPrompt,role.generationPrompt);assert.equal(d.querySelector("#toast").getAttribute("popover"),"manual");assert.equal(d.querySelector("#toast").dataset.popoverOpen,"true");const mainDetail=d.querySelector(".detail-grid");
const sync=d.querySelector("#syncStatus");
assert(sync.hidden);assert.equal(sync.textContent,"");
w.taskChecks.updateSyncLabel("error");assert(!sync.hidden);assert.equal(sync.textContent,"同步失败");
Object.defineProperty(w.navigator,"onLine",{configurable:true,value:false});
w.dispatchEvent(new w.Event("offline"));assert(!sync.hidden);assert.equal(sync.textContent,"已离线");
delete w.navigator.onLine;w.taskChecks.updateSyncLabel("success");assert(sync.hidden);assert.equal(sync.textContent,"");
const visiblePreview=d.querySelector("#enlargeImage img");
click("#enlargeImage");assert(d.querySelector("#imageViewer").open);
assert.equal(d.querySelector("#enlargedImage"),visiblePreview);
visiblePreview.dispatchEvent(new w.Event("load"));
assert.equal(d.querySelectorAll("#imageViewer img").length,1);
assert.equal(visiblePreview.getAttribute("src"),role.imageUrl);
assert.equal(d.querySelector("#modal .detail-copy a[download]").getAttribute("href"),role.downloadUrl);
d.querySelector("#imageViewer").close();await wait();
assert.equal(d.querySelector("#enlargeImage img"),visiblePreview);
click("#enlargeImage");visiblePreview.dispatchEvent(new w.Event("error"));await wait();
assert(!d.querySelector("#imageViewer[open]"));assert(!d.querySelector("#enlargeImage").disabled);
assert.equal(visiblePreview.getAttribute("src"),role.imageUrl);
click("#enlargeImage");visiblePreview.dispatchEvent(new w.Event("load"));await wait();
assert.equal(d.querySelector("#enlargedImage"),visiblePreview);
const zoomStage=d.querySelector(".image-viewer-stage"),zoomImage=d.querySelector("#enlargedImage");Object.defineProperty(zoomImage,"offsetWidth",{configurable:true,value:600});Object.defineProperty(zoomImage,"offsetHeight",{configurable:true,value:800});Object.defineProperty(zoomStage,"clientWidth",{configurable:true,value:600});Object.defineProperty(zoomStage,"clientHeight",{configurable:true,value:800});zoomStage.getBoundingClientRect=()=>({left:0,top:0,width:600,height:800});const wheel=new w.WheelEvent("wheel",{deltaY:-200,clientX:300,clientY:400,cancelable:true});zoomStage.dispatchEvent(wheel);assert(wheel.defaultPrevented);assert(Number(zoomStage.dataset.zoom)>1);assert(d.querySelector("#imageViewer").style.transform.includes("scale("));assert.equal(zoomImage.style.transform,"");assert(!zoomImage.draggable);for(let n=0;n<30;n++)zoomStage.dispatchEvent(new w.WheelEvent("wheel",{deltaY:-200,clientX:300,clientY:400,cancelable:true}));assert.equal(Number(zoomStage.dataset.zoom),8);zoomStage.onpointerdown({button:0,pointerId:1,clientX:300,clientY:400,preventDefault(){}});zoomStage.onpointermove({pointerId:1,clientX:350,clientY:420});assert(d.querySelector("#imageViewer").style.transform.includes("translate(50px,20px)"));zoomStage.onpointerup({pointerId:1});zoomStage.dispatchEvent(new w.MouseEvent("click",{bubbles:true,clientX:350,clientY:420}));assert(d.querySelector("#imageViewer").open,"releasing a dragged image must not close it");d.querySelector("#imageViewer").dispatchEvent(new w.MouseEvent("click",{bubbles:true,clientX:-10,clientY:-10}));assert(d.querySelector("#imageViewer").open,"a drag ending outside must not count as a blank-area click");for(let n=0;n<30;n++)zoomStage.dispatchEvent(new w.WheelEvent("wheel",{deltaY:200,clientX:300,clientY:400,cancelable:true}));assert.equal(Number(zoomStage.dataset.zoom),1);assert(d.querySelector("#imageViewer").style.transform.includes("translate(0px,0px)"));assert.equal(d.querySelector(".detail-grid"),mainDetail);assert.equal(d.querySelector("#imageViewer").children.length,1);assert(!d.querySelector("#imageViewer button,#imageViewer a,#imageViewer h2"));zoomImage.getBoundingClientRect=()=>({left:0,top:0,right:600,bottom:800,width:600,height:800});d.querySelector("#imageViewer").dispatchEvent(new w.MouseEvent("pointerdown",{bubbles:true,button:0,clientX:-10,clientY:-10}));d.querySelector("#imageViewer").dispatchEvent(new w.MouseEvent("click",{bubbles:true,clientX:-10,clientY:-10}));assert(!d.querySelector("#imageViewer").open);assert.equal(d.querySelector(".detail-grid"),mainDetail);assert(d.querySelector("#modalContent").textContent.includes("提示词"));assert(d.querySelector(".analysis-tags dt"));assert.equal([...d.querySelectorAll(".analysis-tags dt")].filter(e=>e.textContent==="画面风格").length,1);assert(!d.querySelector(".analysis-tags dd").textContent.includes("画面风格:"));
click("#editRole");
{
 const headings=()=>[...d.querySelectorAll('#editTags dt')].map(dt=>dt.textContent);
 const row=name=>[...d.querySelectorAll('#editTags dt')].find(dt=>dt.textContent===name)?.nextElementSibling;
 assert.deepEqual(headings(),['画面风格','题材类型','人物气质','外观年龄','时代背景','性别呈现','服饰造型','发型发色','妆容细节']);
 assert.equal(d.querySelectorAll('#editTags > dl > div > dd').length,headings().length);
 const add=(dim,name)=>{d.querySelector('#tagDimension').value=dim;change('#tagDimension');d.querySelector('#tagName').value=name;click('#addTag')};
 add('hairstyle','黑发');add('material','薄纱');add('hairstyle','双马尾');
 assert.deepEqual([...row('发型发色').querySelectorAll('button')].map(b=>b.textContent),['长发 ×','黑发 ×','双马尾 ×']);
 assert.equal(headings()[2],'材质表现');
 row('发型发色').querySelector('[aria-label="移除发型发色标签「黑发」"]').click();
 assert.equal(row('发型发色').querySelectorAll('button').length,2);
 assert(!row('发型发色').textContent.includes('黑发'));
 assert.equal(row('妆容细节').textContent,'自然妆 ×');
 row('材质表现').querySelector('button').click();assert(!row('材质表现'));
 row('发型发色').querySelector('[aria-label="移除发型发色标签「双马尾」"]').click();
 assert.equal(row('发型发色').textContent,'长发 ×');
 d.querySelector('#tagDimension').value='style';change('#tagDimension');
}
click('[data-edit-family="艺术绘画"]');
for(const tag of ['水墨','工笔','油画','水彩'])click('[data-suggest-tag="'+tag+'"]');
assert.match(d.querySelector('#formError').textContent,/三个/);
click('[data-edit-family="半写实风"]');assert(!d.querySelector('#editTags').textContent.includes('水墨'));
click('[data-suggest-tag="游戏原画"]');
const edit=d.querySelector("#editForm");d.querySelector("#editProjects .project-add input").value="自定义新项目";click("#editProjects .project-add button");assert(d.querySelector("#editAnalyze"));assert(!edit.elements.groupingMode);assert(d.querySelector("#editProjects .project-trigger"));click("#editProjects .project-trigger");assert(!d.querySelector("#editProjects .project-popup").hidden);const ps=d.querySelector("#editProjects .project-search");ps.value="找不到的灵感集";ps.dispatchEvent(new w.Event("input",{bubbles:true}));assert([...d.querySelectorAll("#editProjects .project-option")].every(l=>l.hidden));ps.value="";ps.dispatchEvent(new w.Event("input",{bubbles:true}));d.querySelector("#editProjects .project-option input").checked=true;change("#editProjects .project-option input");assert(d.querySelector("#editProjects .project-trigger").textContent.includes("自定义新项目"));edit.elements.generationPrompt.value="新的提示词";d.querySelector("#tagDimension").value="clothing";change("#tagDimension");assert.equal(d.querySelector("#tagGroup"),null);d.querySelector("#tagName").value="独立服饰";click("#addTag");edit.dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();
assert(calls.some(c=>c.opts.method==="PATCH"&&JSON.parse(c.opts.body).generationPrompt==="新的提示词"));click("#closeModal");
assert.equal(d.querySelector(".results-bar span").textContent,"发现灵感");assert(!d.body.textContent.includes("从当前图库移除"));assert(!d.body.textContent.includes("账号与安全"));assert(d.querySelector("#accountButton").textContent.includes("账号安全"));assert(d.querySelector('[data-filter-trigger="hairstyle"]'));assert(d.querySelector('[data-filter-trigger="makeup"]'));assert.equal(d.querySelector("#styleShortcuts"),null);assert(!d.querySelector(".sidebar").textContent.includes("常用画风"));assert.equal(d.querySelectorAll("nav [data-view]").length,4);assert(d.querySelector('[data-view="taxonomy"]'));assert(d.querySelector('[data-view="projects"]').textContent.includes("灵感集"));assert(d.querySelector('[data-view="recycle"]'));assert.equal(d.querySelectorAll("#styleShortcuts span").length,0);assert(!d.body.textContent.includes("全部"));
click("[data-detail]");click("#editRole");d.querySelector("#tagDimension").value="theme";change("#tagDimension");assert.equal(d.querySelector('#themeFamily').value,'东方古风');
assert.deepEqual([...d.querySelectorAll('#tagNames option')].map(t=>t.value),historicalThemes);
assert(!d.querySelector('#tagSuggestions').textContent.includes('仙子'));
d.querySelector('#themeFamily').value='科幻未来';change('#themeFamily');
assert.deepEqual([...d.querySelectorAll('#tagNames option')].map(t=>t.value),['赛博朋克','太空科幻','机械科幻','末日废土']);
assert(!d.querySelector('#tagSuggestions').textContent.includes('仙侠'));
d.querySelector('#themeFamily').value='东方古风';change('#themeFamily');
d.querySelector("#tagName").value="我的新设定";d.querySelector("#tagName").dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));assert(d.querySelector("#editTags").textContent.includes("我的新设定"));
d.querySelector("#tagName").value="  我的新设定  ";click("#addTag");assert.equal([...d.querySelectorAll("#editTags button")].filter(b=>b.textContent.includes("我的新设定")).length,1);
d.querySelector("#tagName").value="仙侠自定义题材";d.querySelector("#editForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();assert(calls.some(c=>c.opts.method==="PATCH"&&JSON.parse(c.opts.body).tags.some(t=>t.name==="仙侠自定义题材")));click("#closeModal");
openList('theme');chooseFilter('东方古风');
assert.deepEqual(detailsShown(),historicalThemes);assert(!detailsShown().includes('仙侠自定义题材'));detailFilter('仙侠');click('#clearFilters');
for(const [query,count] of [['不存在的题材',0],['仙侠自定义题材',1],['',1]]){
 d.querySelector('#search').value=query;
 d.querySelector('#search').dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelectorAll('.card').length,count);
}
click("#uploadButton");assert(d.querySelector("#folderInput").hasAttribute("webkitdirectory"));assert(!d.querySelector("#tagName"));assert(!d.querySelector('#uploadForm [name="generationPrompt"]'));assert.equal(d.querySelector("#groupingMode").value,"ai");assert(d.querySelector("#uploadProjectField").hidden);d.querySelector("#groupingMode").value="manual";change("#groupingMode");assert(!d.querySelector("#uploadProjectField").hidden);assert(d.querySelector("#uploadProjects .project-option input"));assert(d.querySelector("#uploadProjects .project-trigger"));click("#uploadProjects .project-trigger");assert(!d.querySelector("#uploadProjects .project-popup").hidden);assert.equal(d.querySelector("#startUpload").textContent,"开始处理");assert.equal(d.querySelector("#namingMode").options.length,3);assert.equal(d.querySelector("#namingMode").value,"ai");assert.equal(d.querySelector("#namingMode").selectedOptions[0].textContent,"模型命名");assert(d.querySelector("#autoAnalyze").checked);assert(!d.querySelector("#autoAnalyze").disabled);d.querySelector("#namingMode").value="custom";change("#namingMode");assert.equal(d.querySelector("#customNames").hidden,false);assert.equal(d.querySelector("#namingMode").parentElement.parentElement,d.querySelector("#customNames").parentElement);assert(d.querySelector("#customNames").textContent.includes("文件名"));assert(!d.querySelector("#uploadForm").textContent.includes("本次素材共用，可分别编辑"));assert(![...d.querySelectorAll("#uploadForm h3")].some(h=>h.textContent==="手动标签"));click("#closeModal");
click("#modelButton");await wait();assert(d.querySelector("#codexStatus").textContent.includes("尚未连接"));d.querySelector("#codexPairCode").value="a".repeat(48);click("#connectCodex");await wait();assert(d.querySelector("#codexStatus").textContent.includes("gpt-6-luna"));assert.equal(d.querySelector("#codexPairCode").value,"");assert(!d.querySelector("#modelForm").elements.model.required);assert(!d.querySelector("#modelForm").elements.baseUrl.required);assert.equal(d.querySelector("#codexModel").value,"gpt-6-luna");d.querySelector("#codexModel").value="gpt-6-sol";change("#codexModel");d.querySelector("#codexReasoning").value="medium";change("#codexReasoning");assert(d.querySelector("#codexStatus").textContent.includes("gpt-6-sol"));assert.equal(JSON.parse(w.localStorage.getItem("atlas-codex-options:independent")).reasoning,"medium");click("#closeModal");click("#uploadButton");assert.equal(d.querySelector("#uploadAnalysisModel").value,"codex:gpt-6-sol");
w.createImageBitmap=async()=>({width:100,height:100,close(){}});w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){},fillRect(){}});w.HTMLCanvasElement.prototype.toBlob=function(resolve){resolve(new w.Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}))};
for(const localChoice of ["codex:gpt-6-sol","gemini:gemini-2.5-flash-lite"]){
if(localChoice.startsWith("gemini"))click("#uploadButton");
d.querySelector("#uploadAnalysisModel").value=localChoice;

Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:[new w.File(["pixels"],"local-upload.png",{type:"image/png"})]});change("#fileInput");
d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));
for(let attempt=0;attempt<30&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";attempt++)await wait();
assert(d.querySelector("#uploadProgress").textContent.includes("已准备 1 / 1 张"),d.querySelector("#uploadProgress").textContent+" | "+d.querySelector("#uploadError").textContent);assert(!d.querySelector("#uploadError").textContent);
const uploadCall=calls.filter(c=>c.path==="/api/assets").at(-1);assert.equal(uploadCall.opts.body.get("namingMode"),"ai");assert.deepEqual(JSON.parse(uploadCall.opts.body.get("tags")),[]);assert(d.querySelector("#uploadForm .dropzone"));assert(d.querySelector("#refreshUploadTask"));
assert(calls.some(c=>c.path==="http://127.0.0.1:4379/analyze"&&c.opts.headers["X-Atlas-Model"]===localChoice.split(":")[1]));click("#closeModal");
}
click("#uploadButton");
assert.equal(d.querySelector("#sort").value,"id");assert(d.querySelector('head link[href="/scene.css"]'));assert.equal(d.querySelectorAll(".character-scene").length,1);
const originalFetch=w.fetch;let rejectOnce=true;w.fetch=async(path,opts)=>{if(path==="http://127.0.0.1:4379/analyze"&&rejectOnce){rejectOnce=false;return{ok:false,status:502,json:async()=>({error:"模型返回格式不完整：缺少 dimensions"})}}return originalFetch(path,opts)};

Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:[new w.File(["pixels"],"retry-test.png",{type:"image/png"})]});change("#fileInput");d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));
for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert.equal(d.querySelector("#retryAnalysis").hidden,false);assert.equal(d.querySelector("#retryAnalysis").disabled,false);
const uploadsBeforeRetry=calls.filter(c=>c.path==="/api/assets").length;click("#retryAnalysis");for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert.equal(d.querySelector("#retryAnalysis").hidden,true,d.querySelector("#uploadError").textContent+" | "+d.querySelector("#uploadProgress").textContent);assert.equal(calls.filter(c=>c.path==="/api/assets").length,uploadsBeforeRetry);w.fetch=originalFetch;click("#closeModal");click("#uploadButton");

// Cancelling a duplicate must leave the same dialog usable, including after every item is cancelled.
const cancelFetch=w.fetch;let duplicateOnce=true;
w.fetch=async(path,opts)=>{if(path==="/api/assets"&&duplicateOnce){duplicateOnce=false;return{ok:false,status:409,json:async()=>({error:"重复图片",duplicate:role})}}return cancelFetch(path,opts)};
const chooseMore=files=>{Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:files});change("#fileInput")};
chooseMore([new w.File(["pixels"],"cancel-duplicate.png",{type:"image/png"})]);click("#directSaveUpload");
for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();
assert(d.querySelector('[data-duplicate-upload="0"]'));click('[data-task-cancel="0"]');await wait();await wait();
assert(!d.querySelector('[data-duplicate-upload="0"]'));assert(!d.querySelector('[data-duplicate-view="0"]'));
chooseMore([new w.File(["pixels"],"after-cancel-one.png",{type:"image/png"}),new w.File(["pixels"],"after-cancel-two.png",{type:"image/png"})]);
assert.equal(d.querySelectorAll("[data-custom-name]").length,2);assert(!d.querySelector("#directSaveUpload").disabled);
click('[data-task-cancel="1"]');await wait();await wait();const afterCancelUploads=calls.filter(c=>c.path==="/api/assets").length;
click("#directSaveUpload");for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();
assert.equal(calls.filter(c=>c.path==="/api/assets").length,afterCancelUploads+1);assert(roles.some(r=>r.name==="after-cancel-two"));
chooseMore([new w.File(["pixels"],"after-save.png",{type:"image/png"})]);click("#directSaveUpload");
for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert(roles.some(r=>r.name==="after-save"));
w.fetch=cancelFetch;click("#closeModal");roles=roles.filter(r=>!r.identity.startsWith("upload-"));click("#uploadButton");
const batchFiles=Array.from({length:3},(_,i)=>new w.File(["pixels"],"multi-"+i+".png",{type:"image/png",lastModified:1234}));
Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:batchFiles.slice(0,2)});change("#fileInput");
d.querySelector('[data-custom-name="0"]').value="kept-custom-name";
Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:[batchFiles[1],batchFiles[2]]});change("#fileInput");
assert.equal(d.querySelectorAll("[data-custom-name]").length,3);assert.equal(d.querySelectorAll("#fileList .task-item").length,3);for(const n of [0,1,2])for(const action of ["detail","retry","analyze","edit","save","cancel"])assert(d.querySelector('[data-task-'+action+'="'+n+'"]'));const originalUploadForm=d.querySelector("#uploadForm"),originalFileList=d.querySelector("#fileList"),originalFirstRow=originalFileList.firstElementChild;assert.equal(d.querySelector('[data-custom-name="0"]').value,"kept-custom-name");assert(d.querySelector(".dialog-body #uploadForm"));assert(!d.querySelector(".dialog-body #closeModal"));
click('[data-task-detail="1"]');await wait();await wait();assert(d.querySelector(".detail-grid"));assert(d.querySelector(".detail-copy"));assert(!d.querySelector(".info-grid").textContent.includes("原文件名"));assert(d.querySelector(".prompt-heading"));const pendingDetail=d.querySelector(".detail-grid");click("#enlargeImage");assert(d.querySelector("#imageViewer").open);d.querySelector("#enlargedImage").dispatchEvent(new w.Event("load"));await wait();assert(d.querySelector("#imageViewer").open);assert(!d.querySelector("#enlargeImage").hasAttribute("aria-busy"));assert(d.querySelector('#imageViewer [role="status"]').hidden);assert.equal(d.querySelector(".detail-grid"),pendingDetail);d.querySelector("#imageViewer").dispatchEvent(new w.KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));click("#returnUploadTask");assert.equal(d.querySelector("#uploadForm"),originalUploadForm);click('[data-task-edit="1"]');await wait();await wait();d.querySelector("#editForm").elements.name.value="处理前独立名称";d.querySelector("#editForm").elements.description.value="处理前独立描述";d.querySelector("#editForm").elements.generationPrompt.value="处理前独立提示词";click('[data-edit-family="卡通插画"]');d.querySelector("#tagName").value="处理前独立标签";click("#addTag");d.querySelector("#editForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();assert.equal(d.querySelector("#uploadForm"),originalUploadForm);assert.equal(d.querySelector("#fileList"),originalFileList);assert(d.querySelector('[data-task-edit="1"]').closest(".task-item").textContent.includes("multi-1.png"));const multiBefore=calls.filter(c=>c.path==="/api/assets").length,multiAnalysisBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length;
d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));
const runningBatch=calls.filter(c=>c.path==="/api/assets").at(-1)?.opts.body.get("uploadBatch");const runningId=d.querySelector("#modal").dataset.taskId;while(activeAnalysis===0)await wait();const commitsBefore=calls.filter(c=>c.path==="/api/upload-batches"&&JSON.parse(c.opts.body).action==="save").length;click("#directSaveUpload");assert.equal(calls.filter(c=>c.path==="/api/upload-batches"&&JSON.parse(c.opts.body).action==="save").length,commitsBefore);assert.equal(d.querySelector("#modal").open,false);click('[data-view="projects"]');click("#tasksButton");await wait();await wait();click('[data-open-upload="'+runningId+'"]');for(let i=0;i<60&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();
assert.equal(d.querySelector("#uploadForm"),originalUploadForm);assert.equal(d.querySelector("#fileList"),originalFileList);assert.equal(originalFileList.firstElementChild,originalFirstRow);assert(d.querySelector("#chooseFiles"));assert(d.querySelector("#groupingMode"));assert(d.querySelector("#namingMode"));assert.equal(peakAnalysis,3);assert.equal(activeAnalysis,0);assert.equal(calls.filter(c=>c.path==="/api/assets").length-multiBefore,3);const editedUpload=calls.filter(c=>c.path==="/api/assets").slice(multiBefore).find(c=>c.opts.body.get("name")==="处理前独立名称");assert(editedUpload);assert.equal(editedUpload.opts.body.get("description"),"处理前独立描述");assert.equal(editedUpload.opts.body.get("generationPrompt"),"处理前独立提示词");assert(JSON.parse(editedUpload.opts.body.get("tags")).some(t=>t.name==="处理前独立标签"));assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length-multiAnalysisBefore,3);const savedBefore=roles.length;click("#directSaveUpload");for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert.equal(roles.length,savedBefore+3);assert.equal(d.querySelector("#directSaveUpload").textContent,"已保存");click("#closeModal");roles=roles.filter(r=>!r.identity.startsWith("upload-"));
click("#uploadButton");assert.equal(d.querySelector("#analysisConcurrency").options.length,5);d.querySelector("#analysisConcurrency").value="1";const stopBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length;Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:Array.from({length:6},(_,i)=>new w.File(["pixels"],"stop-"+i+".png",{type:"image/png"}))});change("#fileInput");d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));while(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length===stopBefore)await wait();click("#stopAnalysis");for(let i=0;i<100&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length-stopBefore,1);assert.equal([...d.querySelectorAll(".task-item p")].filter(p=>p.textContent==="未分析").length,5);assert(d.querySelector("#uploadProgress").textContent.includes("分析完成 1 张"));const singleSaveBefore=roles.length;click('[data-task-save="0"]');while(d.querySelector("#uploadTaskBody").dataset.running==="true")await wait();assert.equal(roles.length,singleSaveBefore+1);assert(!d.querySelector('[data-task-cancel="0"]'));const singleDraftsBefore=drafts.length;click('[data-task-cancel="1"]');await wait();await wait();assert.equal(drafts.length,singleDraftsBefore-1);assert.equal(roles.length,singleSaveBefore+1);click('[data-task-detail="2"]');await wait();await wait();assert(d.querySelector(".detail-grid"));assert(d.querySelector("#returnUploadTask"));click("#editRole");assert.equal(d.querySelector("#saveRole").textContent,"应用编辑");assert(d.querySelector("#editAnalysisModel").closest("label").hidden);[...d.querySelectorAll("#editForm button")].find(b=>b.textContent==="返回任务").click();const staleDraft=drafts.at(-1);staleDraft.revision+=2;const refreshCount=calls.filter(c=>c.path==="/api/upload-state").length;click("#refreshUploadTask");await wait();await wait();assert(calls.filter(c=>c.path==="/api/upload-state").length>refreshCount);const singleAnalyzeBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length;click('[data-task-retry="2"]');while(d.querySelector("#uploadTaskBody").dataset.running==="true")await wait();assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,singleAnalyzeBefore+1);assert.equal([...d.querySelectorAll(".task-item p")].filter(p=>p.textContent==="分析完成").length,1);assert(d.querySelector("#fileList").firstElementChild.textContent.includes("已保存"));assert(d.querySelector('[data-task-retry="2"]').disabled);click('[data-task-analyze="2"]');while(d.querySelector("#uploadTaskBody").dataset.running==="true")await wait();assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,singleAnalyzeBefore+2);const editBatch=calls.filter(c=>c.path==="/api/assets").at(-1).opts.body.get("uploadBatch"),editDraft=drafts.filter(r=>r.uploadBatch===editBatch)[1],editIdentity=editDraft.identity,editLibraryCount=roles.length,sibling=drafts.filter(r=>r.uploadBatch===editBatch)[2],siblingIdentity=sibling.identity,siblingName=sibling.name;click('[data-task-edit="3"]');await wait();await wait();assert.equal(d.querySelector("#saveRole").textContent,"应用编辑");assert(d.querySelector("#editAnalyze").hidden);assert(d.querySelector("#editAnalysisModel").closest("label").hidden);d.querySelector("#editForm").elements.name.value="单张草稿编辑";d.querySelector("#editForm").elements.description.value="仅修改这张素材";d.querySelector("#editForm").elements.generationPrompt.value="单张提示词";click('[data-edit-family="三维渲染"]');d.querySelector("#tagName").value="单张编辑标签";click("#addTag");d.querySelector("#editForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();assert(d.querySelector("#uploadTaskBody"));assert.equal(drafts.find(r=>r.identity===editIdentity).name,"单张草稿编辑");assert.equal(roles.length,editLibraryCount);assert.equal(drafts.find(r=>r.identity===siblingIdentity).name,siblingName);click('[data-task-save="3"]');while(d.querySelector("#uploadTaskBody").dataset.running==="true")await wait();assert.equal(roles.find(r=>r.identity===editIdentity).name,"单张草稿编辑");assert.equal(roles.find(r=>r.identity===editIdentity).generationPrompt,"单张提示词");assert(roles.find(r=>r.identity===editIdentity).tags.some(t=>t.name==="单张编辑标签"));assert.equal(roles.length,editLibraryCount+1);click("#closeModal");roles=roles.filter(r=>!r.identity.startsWith("upload-"));
click("#uploadButton");
const independentFiles=Array.from({length:4},(_,i)=>new w.File(["pixels"],"independent-"+i+".png",{type:"image/png"}));Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:independentFiles});change("#fileInput");
let releaseFirst,firstEntered=false;const firstGate=new Promise(resolve=>releaseFirst=resolve),independentFetch=w.fetch;let holdFirst=true;w.fetch=async(path,opts)=>{if(path==="http://127.0.0.1:4379/analyze"&&holdFirst){holdFirst=false;firstEntered=true;await firstGate}return independentFetch(path,opts)};
d.querySelector("#analysisConcurrency").value="3";const independentCallsBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length;click('[data-task-analyze="0"]');while(!firstEntered)await wait();assert(d.querySelector('[data-task-analyze="0"]').disabled);
for(const n of [1,2,3])for(const action of ["edit","analyze","save","cancel"])assert(!d.querySelector('[data-task-'+action+'="'+n+'"]').disabled,action+" sibling "+n+" must stay enabled");
click('[data-task-edit="1"]');await wait();assert(d.querySelector("#editForm"));d.querySelector("#editForm").elements.name.value="分析期间独立编辑";d.querySelector("#editForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();
const independentSavedBefore=roles.length;click('[data-task-save="1"]');for(let i=0;i<100&&roles.length===independentSavedBefore;i++)await wait();assert.equal(roles.length,independentSavedBefore+1);assert(roles.some(r=>r.name==="分析期间独立编辑"));assert.equal(d.querySelector("#modal").open,true);assert.equal(d.querySelector("#uploadTaskBody").dataset.running,"true");
click('[data-task-cancel="3"]');await wait();await wait();assert(d.querySelector("#fileList").lastElementChild.textContent.includes("已取消"));
click('[data-task-analyze="2"]');for(let i=0;i<100&&!d.querySelector("#fileList").children[2].textContent.includes("分析完成");i++)await wait();assert(d.querySelector("#fileList").children[2].textContent.includes("分析完成"));assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,independentCallsBefore+1);assert.equal(d.querySelector("#uploadTaskBody").dataset.running,"true");
releaseFirst();for(let i=0;i<100&&d.querySelector("#uploadTaskBody").dataset.running==="true";i++)await wait();assert.equal(d.querySelector("#uploadTaskBody").dataset.running,"false");assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,independentCallsBefore+2);w.fetch=independentFetch;click("#closeModal");roles=roles.filter(r=>!r.identity.startsWith("upload-"));
click("#uploadButton");d.querySelector("#autoAnalyze").checked=false;change("#autoAnalyze");assert(!d.querySelector("#autoAnalyze").disabled);assert(!d.querySelector("#uploadProjectField").hidden);assert(!d.querySelector("#customNames").hidden);const analysisBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length;Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:Array.from({length:5},(_,i)=>new w.File(["pixels"],"batch-"+i+".png",{type:"image/png"}))});change("#fileInput");d.querySelector('[data-custom-name="0"]').value="用户命名";d.querySelector("#uploadProjects .project-add input").value="额外灵感集";click("#uploadProjects .project-add button");d.querySelector("#uploadProjects .project-option input").checked=true;const uploadBefore=calls.filter(c=>c.path==="/api/assets").length;d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));for(let i=0;i<50&&d.querySelector("#uploadTaskBody")?.dataset.running==="true";i++)await wait();assert.equal(calls.filter(c=>c.path==="/api/assets").length-uploadBefore,5);assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,analysisBefore);const onlyUpload=calls.filter(c=>c.path==="/api/assets").slice(uploadBefore);assert.equal(onlyUpload[0].opts.body.get("name"),"用户命名");assert.equal(onlyUpload[0].opts.body.get("generationPrompt"),"");assert(JSON.parse(onlyUpload[0].opts.body.get("projectNames")).includes("额外灵感集"));assert.equal(onlyUpload[0].opts.body.get("groupingMode"),"manual");assert.equal(d.querySelector("#startUpload").textContent,"开始处理");assert.equal(d.querySelector("#directSaveUpload").textContent,"保存");assert(!roles.some(r=>r.uploadDraft));const originalRecycle=recycle.length;const draftCount=drafts.length;click("#closeModal");click("#tasksButton");await wait();await wait();assert(d.querySelector("#backgroundTasksBody"));assert.match(d.querySelector("#backgroundTasksBody").textContent,/待保存 [1-9]\d* 张/);assert(!d.querySelector("#backgroundTasksBody").textContent.includes("百度网盘备份"));assert(d.querySelector("#backgroundTasksBody").textContent.includes("网盘备份 · 等待 4 · 完成 0 · 失败 1"));assert(![...d.querySelectorAll("#backgroundTasksBody strong")].some(e=>e.textContent==="网盘备份"));assert(d.querySelector("#backgroundTasksBody").textContent.includes("等待 4 · 完成 0 · 失败 1"));assert(!d.querySelector("#backgroundTasksBody").textContent.includes("完成 20"));const batch=onlyUpload[0].opts.body.get("uploadBatch");click('[data-open-upload="'+batch+'"]');click("#cancelUpload");await wait();await wait();assert.equal(drafts.length,draftCount-5);assert.equal(recycle.length,originalRecycle);assert.equal(d.querySelector("#modal").open,false);click("#modelButton");await wait();assert.equal(d.querySelector("#codexReasoning").value,"medium");assert.equal(d.querySelector("#apiModelSettings").open,false);d.querySelector("#localProvider").value="gemini";change("#localProvider");assert.equal(d.querySelector("#installModelCommand").textContent,"npm install -g @google/gemini-cli");assert.equal(d.querySelector("#loginModelCommand").textContent,"gemini");assert.equal(d.querySelector("#codexModel").value,"gemini-2.5-flash-lite");assert.equal(d.querySelector("#codexReasoning").value,"default");assert(d.querySelector('a[href="/share/local-connector.zip"]'));assert(d.querySelector("#installSkill"));click("#disconnectCodex");assert.equal(d.querySelector("#codexStatus").textContent,"尚未连接");click("#closeModal");click("#uploadButton");assert(d.querySelector("#autoAnalyze").checked);Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:[new w.File(["pixels"],"direct.png",{type:"image/png"})]});change("#fileInput");const directAnalysisBefore=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,directRolesBefore=roles.length;click("#directSaveUpload");for(let i=0;i<100&&(d.querySelector("#uploadTaskBody").dataset.running==="true"||d.querySelector("#directSaveUpload").textContent!=="已保存");i++)await wait();assert.equal(roles.length,directRolesBefore+1);assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,directAnalysisBefore);assert.equal(calls.filter(c=>c.path==="/api/assets").at(-1).opts.body.get("generationPrompt"),"");assert.equal(d.querySelector("#directSaveUpload").textContent,"已保存");click("#closeModal");roles=roles.filter(r=>!r.identity.startsWith("upload-"));click("#modelButton");await wait();const mf=d.querySelector("#modelForm");mf.elements.model.value="vision-id";mf.elements.apiKey.value="test-not-real-key";mf.dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();assert(!d.querySelector("#modalContent").textContent.includes("test-not-real-key"));
click('[data-view="library"]');assert.equal(d.querySelector("#selectAll").tagName,"BUTTON");click("#selectAll");assert(d.querySelector("#selectAll").classList.contains("is-selected"));assert.equal(d.querySelector("#selectAll").getAttribute("aria-pressed"),"true");assert.equal(d.querySelector("#deleteButton").disabled,false);assert.equal(d.querySelector("#downloadButton").disabled,false);assert.equal(d.querySelector("#downloadButton").nextElementSibling.id,"deleteButton");click("#downloadButton");await wait();await wait();assert(downloads.some(name=>name.endsWith(".zip")));assert(calls.some(c=>c.path==="/api/assets/batch-download"&&JSON.parse(c.opts.body).items[0].identity==="one"));assert.equal(d.querySelector("#downloadButton").textContent,"批量下载");assert.equal(d.querySelectorAll(".card-actions>*").length,roles.length*3);click("[data-delete]");click("#cancelDelete");click("#deleteButton");click("#confirmDelete");await wait();await wait();assert(calls.some(c=>c.path==="/api/assets/delete"&&JSON.parse(c.opts.body).items[0].identity==="one"));
click('[data-view="taxonomy"]');assert.equal(d.querySelectorAll("[data-add-tag]").length,12);click("[data-add-tag]");assert.equal(d.querySelectorAll("#tagForm input").length,1);d.querySelector("#newStyleFamily").value="半写实风";d.querySelector("#tagName").value="词库新增";d.querySelector("#tagForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));await wait();await wait();assert(calls.some(c=>c.path==="/api/tags"&&JSON.parse(c.opts.body).name==="词库新增"));click('[data-view="projects"]');assert.equal(d.querySelector("#viewTitle").textContent,"灵感集");click("#newProject");assert(d.querySelector("#projectForm"));click("#closeModal");click('[data-view="recycle"]');assert(d.querySelector("[data-restore]"));assert.equal(d.querySelectorAll("[data-recycle-select]").length,1);assert.equal(d.querySelector(".header-actions").hidden,true);assert.equal(d.querySelector("#recycleAll").textContent,"全选");assert(d.querySelector("#purgeSelected").disabled);click("[data-recycle-select]");assert(!d.querySelector("#purgeSelected").disabled);click("#purgeSelected");assert(d.querySelector("#modalContent").textContent.includes("无法恢复"));click("#cancelPurge");assert.equal(recycle.length,1);click("[data-restore]");await wait();await wait();assert(calls.some(c=>c.path==="/api/assets/restore"));assert(!d.querySelector("[data-restore]"));assert(d.querySelector("#clearRecycle").disabled);
 recycle=[{...role,identity:"trash-a",revision:2,deletedAt:"2026-10-04"},{...role,identity:"trash-b",revision:2,deletedAt:"2026-10-04"}];click("#refreshButton");await wait();await wait();click("[data-purge]");click("#confirmPurge");await wait();await wait();assert.equal(recycle.length,1);click("#recycleAll");assert(d.querySelector("#recycleAll").classList.contains("is-selected"));assert.equal(d.querySelector("#recycleAll").tagName,"BUTTON");assert(!d.querySelector("#purgeSelected").disabled);click("#clearRecycle");click("#cancelPurge");assert.equal(recycle.length,1);click("#clearRecycle");click("#confirmPurge");await wait();await wait();assert.equal(recycle.length,0);assert(d.querySelector("#clearRecycle").disabled);
click('[data-view="projects"]');assert.equal(d.querySelector(".header-actions").hidden,false);assert(d.querySelectorAll(".project-card").length>=projects.length);click("#storageButton");await wait();assert(d.querySelector("#baiduStatus").textContent.includes("等待平台配置"));assert(d.querySelector("#baiduConnect").disabled);assert(d.querySelector('a[href="/baidu-guide.html"]'));click("#closeModal");click("#accountButton");await wait();assert(d.querySelector("#modalContent").textContent.includes("独立账号"));assert(!d.querySelector("#modalContent").textContent.includes("邀请"));click("#closeModal");const pagingOriginalRoles=roles;roles=Array.from({length:33},(_,i)=>({...role,id:"CHAR-"+String(i+1).padStart(5,"0"),identity:"paging-"+i,name:"分页素材"+i}));click("#refreshButton");await wait();await wait();click('[data-view="library"]');w.scrollTo=()=>{};
for(const [width,perPage]of [[1600,16],[1200,12],[900,8]]){w.innerWidth=width;w.dispatchEvent(new w.Event("resize"));click("#clearFilters");assert.equal(d.querySelectorAll(".card").length,perPage);assert(d.querySelector('[data-page="-1"]').disabled);assert(!d.querySelector('[data-page="1"]').disabled);d.querySelector("#pageJumpInput").value="2";d.querySelector("#pageJumpForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));assert.equal(d.querySelector('[data-page="-1"]').disabled,false);d.querySelector("#pageJumpInput").value="0";d.querySelector("#pageJumpForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));assert(!d.querySelector("#pageJumpInput").validity.valid);d.querySelector("#pageJumpInput").value="1";d.querySelector("#pageJumpInput").dispatchEvent(new w.Event("input",{bubbles:true}));d.querySelector("#pageJumpForm").dispatchEvent(new w.Event("submit",{bubbles:true,cancelable:true}));assert(d.querySelector('[data-page="-1"]').disabled);
 const firstIds=[...d.querySelectorAll("[data-select]")].map(e=>e.dataset.select);click('[data-page="1"]');assert.equal(d.querySelectorAll(".card").length,perPage);assert(![...d.querySelectorAll("[data-select]")].some(e=>firstIds.includes(e.dataset.select)));click("#selectAll");assert.equal(d.querySelector("#selectedCount").textContent,"已选 "+perPage+" 项");click("#selectAll");click('[data-page="-1"]');assert.deepEqual([...d.querySelectorAll("[data-select]")].map(e=>e.dataset.select),firstIds);while(!d.querySelector('[data-page="1"]').disabled)click('[data-page="1"]');assert(d.querySelectorAll(".card").length<=perPage);d.querySelector("#search").value="分页素材0";d.querySelector("#search").dispatchEvent(new w.Event("input",{bubbles:true}));assert.equal(d.querySelectorAll(".card").length,1);assert(d.querySelector('[data-page="1"]').disabled);assert(d.querySelector('[data-page="-1"]').disabled)}
roles=pagingOriginalRoles;click("#clearFilters");click("#refreshButton");await wait();await wait();
click("#modelButton");await wait();d.querySelector("#codexPairCode").value="a".repeat(48);click("#connectCodex");await wait();click("#closeModal");
const relatedParent=roles[0];click('[data-detail="'+relatedParent.identity+'"]');assert(!d.querySelector("#childProjectForm"));assert(d.querySelector("#uploadRelatedAssets"));click("#uploadRelatedAssets");assert.equal(d.querySelector(".dialog-head h2").textContent,"上传");assert(!d.querySelector("#namingMode").closest(".row").hidden);assert(d.querySelector("#groupingMode").closest(".row").hidden);
Object.defineProperty(d.querySelector("#fileInput"),"files",{configurable:true,value:[new w.File(["pixels"],"related-one.png",{type:"image/png"}),new w.File(["pixels"],"related-two.png",{type:"image/png"})]});change("#fileInput");
click('[data-task-edit="0"]');await wait();
const draftNameInput=d.querySelector('#editForm [name="name"]');
assert.equal(draftNameInput.readOnly,false);draftNameInput.value='上传前单独改名';click('#saveRole');await wait();
assert.equal(d.querySelector('[data-custom-name="0"]').value,'上传前单独改名');
click("#directSaveUpload");while(d.querySelector("#uploadTaskBody")?.dataset.running==="true")await wait();
assert.equal(roles.filter(r=>r.relatedAssetIdentity===relatedParent.identity).length,2);assert(roles.filter(r=>r.relatedAssetIdentity===relatedParent.identity).every(r=>r.name!==relatedParent.name));assert.equal(calls.filter(c=>c.path==="/api/assets").at(-1).opts.body.get("relatedAssetIdentity"),relatedParent.identity);
[...d.querySelectorAll("#uploadForm button")].find(b=>b.textContent==="返回素材详情").click();await wait();await wait();assert.equal(d.querySelectorAll("[data-delete-related]").length,3);{
const renamedChild=roles.find(r=>r.relatedAssetIdentity===relatedParent.identity&&r.name==='上传前单独改名');
assert(renamedChild,'保存应沿用上传前单独修改的子图名称');
const sibling=roles.find(r=>r.relatedAssetIdentity===relatedParent.identity&&r!==renamedChild);
const siblingName=sibling.name,parentName=relatedParent.name;
click('[data-related-asset="'+renamedChild.identity+'"]');click('#editRole');
const childNameInput=d.querySelector('#editForm [name="name"]');
assert.equal(childNameInput.readOnly,false);childNameInput.value='只修改这张子图';click('#saveRole');await wait();await wait();
assert.equal(d.querySelector('.dialog-head h2').textContent,'只修改这张子图');
assert.equal(sibling.name,siblingName);assert.equal(relatedParent.name,parentName);
click('[data-related-asset="'+relatedParent.identity+'"]');
assert.deepEqual([...d.querySelectorAll('.collection-name')].map(el=>el.textContent).sort(),[parentName,siblingName,'只修改这张子图'].sort());
}
const childDeleteSelector="[data-delete-related]:not([data-delete-related=\""+relatedParent.identity+"\"])";click(childDeleteSelector);click("#cancelDelete");assert.equal(d.querySelectorAll("[data-related-asset]").length,3);assert.equal(d.querySelectorAll(".collection-name").length,3);const collectionDeleteIdentity=d.querySelector(childDeleteSelector).dataset.deleteRelated;click(childDeleteSelector);click("#confirmDelete");await wait();await wait();assert(d.querySelector("#modal").open);assert(d.querySelector(".detail-grid"));assert(d.querySelector("#closeModal"));assert.equal(d.querySelectorAll("[data-related-asset]").length,2);assert(roles.some(r=>r.identity===relatedParent.identity));assert(recycle.some(r=>r.identity===collectionDeleteIdentity));assert(d.querySelector(".related-assets h3").textContent.startsWith("集合"));assert.equal(d.querySelector("#uploadRelatedAssets").textContent,"上传");click("[data-related-asset]:not([data-related-asset=\""+relatedParent.identity+"\"])" );assert(d.querySelector('[data-related-asset="'+relatedParent.identity+'"]'));click("#analyzeRole");while(d.querySelector("#analyzeRole")?.textContent==="正在分析…")await wait();const collectionRequest=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").at(-1);assert(!JSON.parse(collectionRequest.opts.body).skill.includes(relatedParent.name));assert(JSON.parse(collectionRequest.opts.body).skill.includes("独立根据当前图片"));assert(!JSON.parse(collectionRequest.opts.body).skill.includes(relatedParent.generationPrompt));click("#closeModal");assert(![...d.querySelectorAll("[data-detail]")].some(b=>roles.filter(r=>r.relatedAssetIdentity).some(r=>r.identity===b.dataset.detail)));
const draftCollectionOne={...roles.find(r=>r.relatedAssetIdentity),id:"CHAR-99001",identity:"upload-gallery-one",uploadDraft:true,uploadBatch:"gallery-save-batch",analysisStatus:"done"},draftCollectionTwo={...draftCollectionOne,id:"CHAR-99002",identity:"upload-gallery-two"};drafts.push(draftCollectionOne,draftCollectionTwo);click("#refreshButton");await wait();await wait();click('[data-detail="'+relatedParent.identity+'"]');assert.equal(d.querySelectorAll("[data-save-related]").length,2);assert(!d.querySelector(".related-assets").textContent.includes("待保存"));click('[data-save-related="upload-gallery-one"]');await wait();await wait();assert.equal(d.querySelectorAll("[data-save-related]").length,1);assert(roles.some(r=>r.identity==="upload-gallery-one"));assert(drafts.some(r=>r.identity==="upload-gallery-two"));assert(d.querySelector(".detail-grid"));assert(d.querySelector('[data-delete-related="upload-gallery-one"]'));click("#closeModal");
// Reconcile tasks changed on another device, including saved collections and missing drafts.
const checkRole={...draftCollectionTwo},checkItem={role:checkRole,status:"等待处理"},checkLibrary={drafts:[],roles:[],collections:[{...checkRole,uploadDraft:false}]};
w.taskChecks.reconcileUploadItem(checkItem,checkLibrary);assert(checkItem.saved);assert.equal(checkItem.status,"已保存");
w.taskChecks.reconcileUploadItem(checkItem,{drafts:[],roles:[],collections:[]});assert(checkItem.cancelled);assert(!checkItem.saved);
const unsent={file:{name:"local.png"},status:"等待上传"};w.taskChecks.reconcileUploadItem(unsent,checkLibrary);assert(unsent.file);assert(!unsent.cancelled);
const staleJob={id:"missing-save",owner:w.taskChecks.state.user.id,items:[{role:{...checkRole,identity:"missing-save-item"},status:"等待处理"}],active:false};
await w.taskChecks.saveUploadTask(staleJob,staleJob.items[0]);assert(!staleJob.items[0].saved);assert(staleJob.error.includes("移除"));
const syncJob={id:"sync-test",owner:w.taskChecks.state.user.id,items:[{role:{...checkRole,identity:"removed-on-other-device"}},{role:{...checkRole,identity:"saved-on-other-device"}}],active:false};w.taskChecks.uploadJobs.set(syncJob.id,syncJob);
w.taskChecks.restoreUploadJobs({drafts:[],roles:[],collections:[{...checkRole,identity:"saved-on-other-device",uploadDraft:false}]});assert(syncJob.items[0].cancelled);assert(syncJob.items[1].saved);
// Restored tasks resume only unfinished images and retain their provider/concurrency.
const resumeDone={...draftCollectionTwo,identity:"upload-resume-done",uploadBatch:"resume-after-refresh",analysisStatus:"done",uploadAutoAnalyze:true,uploadSettings:{choice:"codex:gpt-6-luna",concurrency:2}},resumeFailed={...resumeDone,identity:"upload-resume-failed",analysisStatus:"failed",analysisError:"previous failure"};drafts.push(resumeDone,resumeFailed);
w.taskChecks.codexLocal.connected=true;w.taskChecks.codexLocal.token="mock-pair";w.taskChecks.restoreUploadJobs({drafts,roles,collections:roles.filter(r=>r.relatedAssetIdentity)});const restoredJob=w.taskChecks.uploadJobs.get("resume-after-refresh");assert(restoredJob.paused);assert.equal(restoredJob.concurrency,2);assert.equal(restoredJob.choice,"codex:gpt-6-luna");assert(restoredJob.status.includes("暂停"));w.taskChecks.openUploadTask(restoredJob);assert(d.querySelector("[data-continue-upload]"));assert(!d.querySelector("[data-continue-upload]").hidden);
const resumeCalls=calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,resumeUploads=calls.filter(c=>c.path==="/api/assets").length;await w.taskChecks.continueUpload(restoredJob);assert.equal(calls.filter(c=>c.path==="http://127.0.0.1:4379/analyze").length,resumeCalls+1);assert.equal(calls.filter(c=>c.path==="/api/assets").length,resumeUploads);assert(restoredJob.items.every(i=>i.status==="分析完成"));click("#closeModal");
// Batch collection save/download/delete controls operate on the selected members only.
click('[data-detail="'+relatedParent.identity+'"]');assert(d.querySelector("#selectCollectionAll"));click("#selectCollectionAll");assert(!d.querySelector("#saveCollectionSelected").disabled);const batchSaveDrafts=drafts.filter(r=>r.relatedAssetIdentity===relatedParent.identity);click("#saveCollectionSelected");for(let i=0;i<100&&drafts.some(r=>batchSaveDrafts.some(x=>x.identity===r.identity));i++)await wait();assert(!drafts.some(r=>batchSaveDrafts.some(x=>x.identity===r.identity)));await wait();await wait();click("#selectCollectionAll");const batchDownloadBefore=downloads.length;click("#downloadCollectionSelected");await wait();await wait();assert.equal(downloads.length,batchDownloadBefore+1);await wait();click("#selectCollectionAll");click("#deleteCollectionSelected");assert(d.querySelector("#confirmDelete"));click("#cancelDelete");click("#closeModal");
// Production paging uses server totals and fetches a new page rather than slicing the current one.
// Main selection retains the original picture until explicitly deleted and uses a replacement when deleting it.
click('[data-detail="'+relatedParent.identity+'"]');
assert.equal(d.querySelector("#deleteCollectionSelected").nextElementSibling.id,"retryCollectionFailed");
assert([...d.querySelectorAll("[data-collection-select]")].every(button=>button.tagName==="BUTTON"&&button.textContent==="选择"&&button.closest(".collection-actions")));assert(!d.querySelector(".related-assets input[type=checkbox]"));assert(!d.querySelector(".collection-caption"));assert(!d.querySelector("#deleteViewedImage"));
assert([...d.querySelectorAll("[data-delete-related]")].every(button=>button.textContent==="删除"&&button.closest(".collection-actions")));
const promoteMember=roles.find(r=>r.relatedAssetIdentity===relatedParent.identity),promoteId=relatedParent.id,groupSize=roles.filter(r=>r.identity===relatedParent.identity||r.relatedAssetIdentity===relatedParent.identity).length;
const promotionButton=d.querySelector('[data-promote-related="'+promoteMember.identity+'"]');assert(promotionButton.hidden);assert.equal(promotionButton.textContent,"设为主页");click('[data-collection-select="'+promoteMember.identity+'"]');assert(!promotionButton.hidden);assert.equal(d.querySelector('[data-collection-select="'+promoteMember.identity+'"]').getAttribute("aria-pressed"),"true");click('[data-collection-select="'+promoteMember.identity+'"]');assert(promotionButton.hidden);click('[data-collection-select="'+promoteMember.identity+'"]');promotionButton.click();await wait();await wait();await wait();
assert.equal(promoteMember.id,promoteId);assert(roles.some(r=>r.identity===relatedParent.identity&&r.relatedAssetIdentity===promoteMember.identity));assert(!d.querySelector("#deleteViewedImage"));
click('[data-delete-related="'+promoteMember.identity+'"]');assert(d.querySelector("#replacementMain"));assert(!d.querySelector("#confirmDelete"));d.querySelector("#replacementMain").value=relatedParent.identity;click("#confirmMainSwitch");await wait();await wait();await wait();
assert(roles.some(r=>r.identity===relatedParent.identity&&!r.relatedAssetIdentity&&r.id===promoteId));assert(!roles.some(r=>r.identity===promoteMember.identity));assert.equal(roles.filter(r=>r.identity===relatedParent.identity||r.relatedAssetIdentity===relatedParent.identity).length,groupSize-1);assert(d.querySelector(".detail-grid"));click("#closeModal");
const pageFetch=w.fetch;let pagedRequests=[];w.fetch=async(path,opts={})=>{if(String(path).startsWith("/api/library?")){const u=new URL(path,"https://local.test"),page=Number(u.searchParams.get("page")),size=Number(u.searchParams.get("size"));pagedRequests.push(page);return{ok:true,json:async()=>({roles:[{...role,identity:"server-page-"+page}],collections:[],drafts:[],recycle:[],labels,projects,pagination:{page,size,total:77,pages:Math.ceil(77/size)},analysisEnabled:true,modelConfig:config})}}return pageFetch(path,opts)};w.taskChecks.state.page=1;w.taskChecks.state.view="library";await w.taskChecks.refresh(true);assert(d.querySelector(".gallery-pagination").textContent.includes("共 77 项"));click('[data-page="1"]');await wait();await wait();assert(pagedRequests.includes(2));assert(d.querySelector('[data-detail="server-page-2"]'));
// The selected parent takes effect immediately. Network replies must not dismiss its options.
openList('style');chooseFilter('写实摄影');const popupBeforeRefresh=d.querySelector('#filterPopover');
await wait();await wait();
assert.equal(d.querySelector('#filterPopover'),popupBeforeRefresh);assert(detailsShown().includes('超写实'));
assert.match(d.querySelector('#filterPopover .filter-total').textContent,/\b77\s*项/);
assert.equal(d.querySelector('[data-filter-trigger="style"]').getAttribute('aria-expanded'),'true');
detailFilter('超写实');await wait();await wait();
assert.equal(d.querySelector('#filterPopover'),popupBeforeRefresh);
assert.deepEqual(currentFilters(),{style:automatic(group('写实摄影','超写实'))});
detailFilter('人像写真');await wait();await wait();
assert.equal(d.querySelector('#filterPopover'),popupBeforeRefresh);
assert.deepEqual(currentFilters().style,automatic(group('写实摄影','超写实','人像写真')));
doneFilter();assert(!d.querySelector('#filterPopover'));
click('#clearFilters');await wait();await wait();
const pagedFetch=w.fetch;let delayedFilter;
w.fetch=async(path,opts)=>{
 const reply=await pagedFetch(path,opts);
 await new Promise(resolve=>{delayedFilter=resolve});
 return {...reply,json:async()=>({...await reply.json(),roles:[]})};
};
openList('theme');chooseFilter('东方古风');await wait();click('#filterPopover .filter-clear');outside();
delayedFilter();await wait();await wait();assert(d.querySelector('[data-detail="server-page-1"]'));
w.fetch=pageFetch;w.taskChecks.state.serverPagination=false;

// Collection upload: pick the second image before preparing files, then save one cover and children.
click('#uploadButton');assert.equal(d.querySelector('#uploadMode').value,'independent');d.querySelector('#uploadMode').value='collection';change('#uploadMode');
Object.defineProperty(d.querySelector('#fileInput'),'files',{configurable:true,value:Array.from({length:3},(_,i)=>new w.File(['pixels'],'group-cover-'+i+'.png',{type:'image/png'}))});change('#fileInput');assert.equal(d.querySelectorAll('[data-pick-upload-main]').length,3);assert.equal(d.querySelector('[data-pick-upload-main="0"]').getAttribute('aria-pressed'),'true');click('[data-pick-upload-main="1"]');assert.equal(d.querySelector('[data-pick-upload-main="1"]').getAttribute('aria-pressed'),'true');const groupTaskId=d.querySelector('#modal').dataset.taskId;const groupUploadBefore=calls.filter(c=>c.path==='/api/assets').length;click('#directSaveUpload');for(let i=0;i<150&&d.querySelector('#uploadTaskBody')?.dataset.running==='true';i++)await wait();const groupUploadCalls=calls.filter(c=>c.path==='/api/assets').slice(groupUploadBefore);assert.equal(groupUploadCalls.length,3);assert(groupUploadCalls.every(c=>c.opts.body.get('uploadMode')==='collection'));const coverRequest=groupUploadCalls.find(c=>c.opts.body.get('file').name==='group-cover-1.png');assert(coverRequest);const groupCommit=calls.findLast(c=>c.path==='/api/upload-batches'&&JSON.parse(c.opts.body).batch===groupTaskId&&JSON.parse(c.opts.body).action==='save');assert.equal(JSON.parse(groupCommit.opts.body).mode,'collection');const groupMembers=roles.filter(r=>r.uploadBatch===groupTaskId);assert.equal(groupMembers.filter(r=>!r.relatedAssetIdentity).length,1);assert.equal(groupMembers.filter(r=>r.relatedAssetIdentity).length,2);assert.equal(groupMembers.find(r=>!r.relatedAssetIdentity).name,'group-cover-1');assert(d.querySelector('#uploadMainPicker').textContent.includes('集合已创建'));click('#closeModal');roles=roles.filter(r=>r.uploadBatch!==groupTaskId);
console.log('PASS: collection upload mode, default and changed cover, collection-only save and child display.');
// Professional tools use the real compiled UI, with transport fixtures only.
await w.taskChecks.refresh(true);const proRole={...roles.find(r=>!r.relatedAssetIdentity),analysisLocks:['description'],visualHash:'0123456789abcdef'};const proOther={...proRole,identity:'pro-other',name:'候选图',revision:1};let proRequests=[];const baseTransport=w.fetch;
w.fetch=async(path,opts={})=>{const body=opts.body&&typeof opts.body==='string'?JSON.parse(opts.body):{};proRequests.push({path,body});let data;
 if(path==='/api/assets/batch-edit')data={updated:1};
 else if(path==='/api/assets/analysis-apply')data={role:{...proRole,generationPrompt:'模型新提示词',revision:proRole.revision+1}};
 else if(String(path).startsWith('/api/library/health'))data={summary:[{category:'main',count:1,originalBytes:2000,previewBytes:1000,unknownPreviews:0}],checked:1,originalBytes:2000,previewBytes:1000,issues:[{role:proRole,problems:['草稿已保留超过7天']}],nextCursor:null};
 else if(String(path).startsWith('/api/assets/similar?'))data={matches:[{role:proOther,reason:'图像特征接近'}],scanned:1,total:1,indexed:1};
 else if(String(path).startsWith('/api/assets/detail?')){const isOther=String(path).includes('pro-other');data={role:isOther?proOther:proRole,relatives:[proRole]}}
 else return baseTransport(path,opts);return{ok:true,status:200,json:async()=>data};};
w.taskChecks.state.selected=new Set([proRole.identity]);w.taskChecks.state.roles=[proRole];w.taskChecks.render();click('#batchEditButton');assert(d.querySelector('#batchAction'));click('[data-edit-family="半写实风"]');d.querySelector('#tagName').value='新增测试';click('#addTag');click('#batchRun');await wait();await wait();assert(proRequests.some(r=>r.path==='/api/assets/batch-edit'&&r.body.action==='addTags'&&r.body.items[0].identity===proRole.identity));
w.taskChecks.editRole(proRole);assert(d.querySelector('[data-analysis-lock="description"]').checked);click('#closeModal');
const childForReview={...proRole,relatedAssetIdentity:'parent',analysisLocks:[]};
const childSuggestion={proposal:{...childForReview,name:'子图新名',projectNames:['其他灵感集']}};
w.taskChecks.analysisReview(childForReview,childSuggestion);
assert(d.querySelector('[data-review-field="name"]').checked);
assert.equal(d.querySelector('[data-review-field="name"]').disabled,false);
assert(d.querySelector('[data-review-field="projects"]').disabled);
w.taskChecks.analysisReview({...childForReview,analysisLocks:['name']},childSuggestion);
assert(d.querySelector('[data-review-field="name"]').disabled);
w.taskChecks.analysisReview(proRole,{revision:proRole.revision,result:{test:true},source:{model:'test'},proposal:{...proRole,description:'不应覆盖',generationPrompt:'模型新提示词'}});assert(d.querySelector('[data-review-field="description"]').disabled);assert(d.querySelector('[data-review-field="generationPrompt"]').checked);click('#applyAnalysisReview');await wait();await wait();assert(proRequests.some(r=>r.path==='/api/assets/analysis-apply'&&r.body.fields.join(',')==='generationPrompt'));
await w.taskChecks.healthDialog();assert(d.querySelector('.pro-table').textContent.includes('主素材'));click('#scanHealth');await wait();await wait();assert(d.querySelector('#healthIssues').textContent.includes('草稿已保留超过7天'));assert(d.querySelector('#healthProgress').textContent.includes('检查完成'));
await w.taskChecks.similarDialog(proRole);assert(d.querySelector('[data-compare-similar="0"]'));click('[data-compare-similar="0"]');await wait();await wait();assert.equal(d.querySelectorAll('.pro-image-compare img').length,2);assert(d.querySelector('#copySimilarToCollection'));w.fetch=baseTransport;
console.log('PASS: batch edit submission, persisted lock controls, selective review, capacity scan and two-image similarity comparison.');
// An unchanged background refresh must preserve the existing DOM and focus.
click('#closeModal');await wait();w.taskChecks.state.view='library';w.taskChecks.state.page=1;await w.taskChecks.refresh();
const retainedContent=d.querySelector('#content').firstElementChild,retainedCard=d.querySelector('#content .card');
await w.taskChecks.refresh(true);assert.strictEqual(d.querySelector('#content').firstElementChild,retainedContent);assert.strictEqual(d.querySelector('#content .card'),retainedCard);
// Old requests must not overwrite the newer page, even if the transport ignores abort.
let releaseOld,seen=0;const stableFetch=w.fetch;
w.fetch=async(path,opts)=>{if(String(path).startsWith('/api/library?')){seen++;if(seen===1)return new Promise(resolve=>{releaseOld=async()=>resolve(await stableFetch(path,opts))})}return stableFetch(path,opts)};
const oldRefresh=w.taskChecks.refresh(true);await w.taskChecks.refresh(true);const newestContent=d.querySelector('#content').firstElementChild;await releaseOld();await oldRefresh;assert.strictEqual(d.querySelector('#content').firstElementChild,newestContent);w.fetch=stableFetch;
console.log('PASS: unchanged refresh retains DOM; stale requests cannot overwrite the newer view.');

// A partial page must not turn a main-only deletion into a whole-collection deletion.
const auditMain={...role,identity:'audit-main',revision:3},auditKeep={...role,id:'collection',identity:'audit-keep',relatedAssetIdentity:'audit-main',revision:4},auditDelete={...role,id:'collection',identity:'audit-delete',relatedAssetIdentity:'audit-main',revision:5};
const auditTransport=w.fetch;let auditDeleteBody;
w.fetch=async(path,opts={})=>{const body=opts.body?JSON.parse(opts.body):{};let data;
 if(String(path).startsWith('/api/assets/detail?')){const cursor=new URL(String(path),'https://local.test').searchParams.get('cursor');data={role:auditMain,relatives:cursor?[auditMain,auditKeep]:[auditMain,auditDelete],collectionPage:{anchor:auditMain.identity,total:3,nextCursor:cursor?null:'second',cursor:cursor||''}}}
 else if(path==='/api/assets/promote')data={role:{...auditKeep,id:role.id,relatedAssetIdentity:'',revision:5},relatives:[{...auditKeep,id:role.id,relatedAssetIdentity:'',revision:5},{...auditDelete,relatedAssetIdentity:auditKeep.identity,revision:9}],collectionPage:{anchor:auditKeep.identity,total:2,nextCursor:null,cursor:''}};
 else if(path==='/api/upload-state'&&body.identities.includes(auditDelete.identity))data={taskAssets:[{...auditDelete,relatedAssetIdentity:auditKeep.identity,revision:9}]};
 else if(path==='/api/assets/delete'){auditDeleteBody=body;data={ok:true,deleted:0,collectionDeleted:0}}
 else return auditTransport(path,opts);return {ok:true,status:200,json:async()=>data};};
w.taskChecks.state.serverPagination=true;
await w.taskChecks.deleteCollectionMain(auditMain,[auditMain,auditDelete],null,[auditMain,auditDelete]);assert(d.querySelector('#replacementMain'));assert.equal(d.querySelector('#replacementMain').value,auditKeep.identity);
click('#confirmMainSwitch');await wait();await wait();assert.equal(auditDeleteBody.items[0].revision,9);assert(d.querySelector('#detailError').textContent.includes('已删除 0 张'));assert(d.querySelector('#detailError').textContent.includes('重新选择'));
// Restore a split batch completely before exposing save/analyze controls.
const draftA={...auditDelete,identity:'draft-a',uploadDraft:true,uploadBatch:'hydrate-test'},draftB={...draftA,identity:'draft-b'};
w.taskChecks.restoreUploadJobs({drafts:[draftA],partial:true});const restored=w.taskChecks.uploadJobs.get('hydrate-test');let draftRequests=0;
w.fetch=async(path,opts)=>{if(String(path).startsWith('/api/drafts?')){draftRequests++;return {ok:true,status:200,json:async()=>draftRequests===1?{drafts:[draftA],nextCursor:'draft-a'}:{drafts:[draftB],nextCursor:null}}}return auditTransport(path,opts)};
await w.taskChecks.hydrateUploadJob(restored);assert.equal(draftRequests,2);assert.equal(restored.restoredIncomplete,false);assert.equal(restored.items.length,2);
w.fetch=auditTransport;click('#closeModal');
console.log('PASS: deletion checks off-page replacement candidates, uses fresh child revisions and reports zero-delete conflicts.');
click("#logoutButton");await wait();assert.equal(d.querySelector("#app").hidden,true);assert.equal(d.querySelector("#content").innerHTML,"");
dom.window.close();console.log("PASS: restored atlas layout, restored sidebar navigation, no all prefixes, Enter/add/save automatic child tags, finer thematic suggestions, actual UI scripts, independent signup, recovery reminder, seven filters with optional inline details, ZIP batch-download button, updated copy, age/era keyword search, metadata/aspect ratio, editable prompt, dynamic clothing groups, folder picker, naming modes, custom projects, secret cleanup, bulk selection/delete, independent account UI, logout clearing.");
