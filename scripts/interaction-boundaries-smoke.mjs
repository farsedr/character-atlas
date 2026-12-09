import fs from "node:fs";import assert from "node:assert/strict";import {JSDOM} from "jsdom";
const workerSource=fs.readFileSync("dist/server/index.js","utf8"),staticStart=workerSource.indexOf("const STATIC=")+"const STATIC=".length,compiled=JSON.parse(workerSource.slice(staticStart,workerSource.indexOf(";\n",staticStart))),scriptText=name=>Buffer.from(compiled["/"+name].base64,"base64").toString();
const dom=new JSDOM(fs.readFileSync("public/index.html","utf8"),{url:"https://local.test",runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window,d=w.document;
const nativeMatches=w.Element.prototype.matches;w.Element.prototype.matches=function(selector){return selector===":popover-open"?this.dataset.popoverOpen==="true":nativeMatches.call(this,selector)};w.HTMLElement.prototype.showPopover=function(){this.dataset.popoverOpen="true"};w.HTMLElement.prototype.hidePopover=function(){this.dataset.popoverOpen="false"};w.URL.createObjectURL=()=>"blob:https://local.test/selected-image";w.URL.revokeObjectURL=()=>{};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;setTimeout(()=>this.dispatchEvent(new w.Event("close")),0)};
const role={id:"CHAR-00001",identity:"one",revision:1,name:"童年角色",filename:"角色.png",description:"画面描述",projectName:"我自己的项目",tags:[{dimension:"style",name:"照片写实"},{dimension:"hairstyle",name:"长发"},{dimension:"makeup",name:"自然妆"},{dimension:"theme",name:"仙侠"},{dimension:"age",name:"儿童"},{dimension:"gender",name:"女性"},{dimension:"era",name:"民国"},{dimension:"clothing",name:"旗袍"}],width:1440,height:2160,size:2400000,createdAt:"2026-10-04T00:00:00Z",generationPrompt:"用户的提示词",imageUrl:"/api/assets/CHAR-00001/preview?v=one",downloadUrl:"/api/assets/CHAR-00001/download?v=one"};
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
 else if(path.startsWith("/api/assets/CHAR-00001")&&opts.method==="PATCH"){roles=[{...role,...body}];for(const tag of body.tags||[])if(!labels.some(t=>t.dimension===tag.dimension&&t.name===tag.name))labels.push({...tag,groupName:"自定义"});result={role:roles[0]}}
 else if(path==="/api/assets/promote"){const main=roles.find(r=>r.identity===body.mainIdentity),next=roles.find(r=>r.identity===body.identity),id=main.id;main.id="collection";main.relatedAssetIdentity=next.identity;main.revision++;if(body.deletePrevious){roles=roles.filter(r=>r!==main);recycle.push({...main,deletedAt:"2026-10-11"})}for(const member of [...roles,...drafts])if(member!==next&&member!==main&&member.relatedAssetIdentity===main.identity){member.relatedAssetIdentity=next.identity;member.revision++}next.id=id;next.relatedAssetIdentity="";next.revision++;result={role:{...next},relatives:[...roles,...drafts].filter(r=>r.identity===next.identity||r.relatedAssetIdentity===next.identity)}}
 else if(path==="/api/assets/delete"){const removed=roles.filter(r=>body.items.some(i=>i.identity===r.identity&&i.revision===r.revision));if(body.collectionOnly)assert(removed.every(r=>r.relatedAssetIdentity));roles=roles.filter(r=>!removed.includes(r));recycle.push(...removed.filter(r=>r.relatedAssetIdentity).map(r=>({...r,revision:r.revision+1,deletedAt:"2026-10-11"})));result={deleted:removed.length}}
 else if(path==="/api/auth/sessions")result={sessions:[]};
 else if(path==="/api/auth/logout")result={ok:true};
 else throw new Error("Unexpected UI API call "+path);
 const reply=result;return{ok:true,status:200,json:async()=>reply};
};
const downloads=[];w.URL.createObjectURL=()=>"blob:test";w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download)};w.setInterval=()=>0;w.eval(scriptText("data.js")+";globalThis.seed=ATLAS");labels=w.seed.taxonomy.flatMap(d=>d.groups.flatMap(g=>g.values.map(name=>({dimension:d.id,name,groupName:g.name}))));
w.ATLAS=w.seed;w.eval(scriptText("tag-groups.js"));w.eval(scriptText("app.js")+"\nglobalThis.taskChecks={writeTaskReceipt,restoreTaskReceipts,uploadSummary,paintCustomNames,details,modal,uploadRows,paintUploadTask,paintUploadCollection,syncUploadRoles,deleteCollectionMain,loadDetail,hydrateUploadJob,analysisReview,editRole,renderDetails,similarDialog,compareSimilar,healthDialog,reconcileUploadItem,saveUploadTask,restoreUploadJobs,uploadJobs,state,continueUpload,openUploadTask,refresh,render,libraryURL,codexLocal};\n"+scriptText("storage.js"));

await new Promise(r=>setTimeout(r,0));const t=w.taskChecks;t.state.user={id:'owner'};t.state.serverPagination=true;
// Reopen two actual upload forms and simulate restoring a task from the server.
w.createImageBitmap=async()=>({width:100,height:100,close(){}});
w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){},fillRect(){}});
w.HTMLCanvasElement.prototype.toBlob=function(done){done(new w.Blob(["jpeg"],{type:"image/jpeg"}))};
const pickFiles=(files,selector="#fileInput")=>{
 const input=d.querySelector(selector);
 Object.defineProperty(input,"files",{configurable:true,value:files});
 input.dispatchEvent(new w.Event("change"));
};
const imageFile=name=>new w.File([name],name+".png",{type:"image/png",lastModified:1});
const waitFor=async predicate=>{
 for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5))}
 assert.fail("upload interaction did not finish");
};
async function startBatch(name){
 d.querySelector("#uploadButton").click();
 const id=d.querySelector("#modal").dataset.taskId;
 d.querySelector("#autoAnalyze").checked=false;
 pickFiles([imageFile(name)]);
 d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{cancelable:true}));
 await waitFor(()=>t.uploadJobs.get(id)?.items[0]?.role&&!t.uploadJobs.get(id).active);
 d.querySelector("#closeModal").click();
 return t.uploadJobs.get(id);
}
async function reopenBatch(batch){
 await d.querySelector("#tasksButton").onclick();
 d.querySelector('[data-open-upload="'+batch.id+'"]').click();
 await waitFor(()=>d.querySelector("#modal").dataset.taskId===batch.id&&d.querySelector("#fileInput"));
}
const firstBatch=await startBatch("first"),secondBatch=await startBatch("second");
await reopenBatch(firstBatch);
const sharedFile=imageFile("shared");
pickFiles([sharedFile,sharedFile]);
const customName=d.querySelector('[data-custom-name="1"]');
customName.value="my first upload";customName.dispatchEvent(new w.Event("input"));
pickFiles([imageFile("extra")],"#folderInput");
assert.deepEqual(Array.from(firstBatch.items,i=>i.name),["first","my first upload","extra"]);
assert.deepEqual(Array.from(secondBatch.items,i=>i.name),["second"]);
d.querySelector('[data-task-cancel="2"]').click();
await waitFor(()=>firstBatch.items[2].cancelled);
await reopenBatch(secondBatch);
pickFiles([sharedFile]);
assert.deepEqual(Array.from(secondBatch.items,i=>i.name),["second","shared"]);
await reopenBatch(firstBatch);
assert.equal(d.querySelector('[data-custom-name="1"]').value,"my first upload");
assert.equal(firstBatch.items.length,3);
d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{cancelable:true}));
await waitFor(()=>firstBatch.items[1].role&&!firstBatch.active);
assert.equal(firstBatch.items[1].role.uploadBatch,firstBatch.id);
assert.equal(firstBatch.items[1].role.name,"my first upload");
assert.equal(secondBatch.items[1].role,null);
// A reload loses File objects, but keeps the original receipt and the cloud draft.
t.writeTaskReceipt(secondBatch);
t.uploadJobs.delete(secondBatch.id);
t.restoreTaskReceipts(t.state.user.id);
const reopened=t.uploadJobs.get(secondBatch.id);
assert.match(t.uploadSummary(reopened),/待保存 1 张.*需重选文件 1 张/);
await reopenBatch(reopened);
d.querySelector('[data-reselect-file="1"]').click();
pickFiles([imageFile("wrong")]);
assert.equal(reopened.items.length,2);assert.equal(reopened.items[1].file,null);
d.querySelector('[data-reselect-file="1"]').click();pickFiles([sharedFile]);
assert.equal(reopened.items.length,2);
assert.equal(reopened.items[1].uploadRequestId,secondBatch.items[1].uploadRequestId);
assert.equal(reopened.items[1].file,sharedFile);
assert.match(t.uploadSummary(reopened),/待上传 1 张/);
t.uploadJobs.delete(firstBatch.id);
t.restoreUploadJobs({drafts:drafts.filter(r=>r.uploadBatch===firstBatch.id),partial:true});
const restoredBatch=t.uploadJobs.get(firstBatch.id);
await reopenBatch(restoredBatch);
pickFiles([imageFile("after-reload")]);
d.querySelector("#uploadForm").dispatchEvent(new w.Event("submit",{cancelable:true}));
await waitFor(()=>restoredBatch.items.at(-1).role&&!restoredBatch.active);
assert.equal(restoredBatch.items.at(-1).role.uploadBatch,firstBatch.id);
assert.equal(secondBatch.items.length,2);
d.querySelector("#closeModal").click();
t.uploadJobs.clear();drafts=[];t.state.drafts=[];t.state.serverPagination=true;

let resolveOld;w.fetch=async path=>{const id=new URL(path,'https://local.test').searchParams.get('identity');if(id==='old')await new Promise(r=>resolveOld=r);return {ok:true,json:async()=>({role:{...role,identity:id},relatives:[],collectionPage:{anchor:id,total:1}})}};
const old=t.loadDetail({...role,identity:'old'}).catch(e=>e.name);await t.loadDetail({...role,identity:'new'});resolveOld();assert.equal(await old,'AbortError');assert.equal(t.state.collectionPage.anchor,'new');
t.modal('existing','test');t.details({...role,identity:'old'});d.querySelector('#closeModal').click();resolveOld();await new Promise(r=>setTimeout(r,0));assert.equal(d.querySelector('#modal').open,false);
const pendingFile={name:'lost-response.png',uploadRequestId:'client-selection-1',status:'准备失败',file:{}};
const pendingJob={id:'lost-response-batch',owner:t.state.user.id,items:[pendingFile],active:false};
t.uploadJobs.set(pendingJob.id,pendingJob);
const recovered={...role,identity:'committed-before-disconnect',uploadBatch:pendingJob.id,uploadRequestId:pendingFile.uploadRequestId,uploadDraft:true};
t.restoreUploadJobs({drafts:[recovered],partial:true});
assert.equal(pendingJob.items.length,1);assert.equal(pendingJob.items[0],pendingFile);assert.equal(pendingFile.role.identity,recovered.identity);
t.uploadJobs.delete(pendingJob.id);
const job={id:'big',owner:'owner',items:Array.from({length:1001},(_,i)=>({role:{...role,identity:'big-'+i,uploadDraft:true},name:'图片'+i,status:'等待分析'})),collectionMode:true,status:'等待处理',fields:{},projects:[],tags:[]};let sizes=[];
w.fetch=async(path,opts)=>{const ids=JSON.parse(opts.body).identities;sizes.push(ids.length);return {ok:true,json:async()=>({taskAssets:ids.map(id=>({...role,identity:id,uploadDraft:true}))})}};
await t.syncUploadRoles(job);assert.equal(sizes.length,11);assert(Math.max(...sizes)<=100);sizes=[];await t.syncUploadRoles(job,job.items[900]);assert.deepEqual(sizes,[1]);
t.modal('任务','<div id="uploadTaskBody"></div>');t.paintUploadTask(job);assert.equal(d.querySelectorAll('.task-items > .task-item').length,24);assert.equal(d.querySelectorAll('[data-pick-upload-main]').length,24);d.querySelector('[data-upload-next]').click();assert.equal(d.querySelector('[data-task-detail]').dataset.taskDetail,'24');assert.equal(d.querySelectorAll('.task-items > .task-item').length,24);job.page=42;t.paintUploadTask(job);assert.equal(d.querySelectorAll('.task-items > .task-item').length,17);assert(d.querySelector('[data-upload-next]').disabled);
const nameForm=d.createElement('form');nameForm.innerHTML='<div id="customNames"></div>';job.page=1;t.paintCustomNames(job,nameForm);assert.equal(nameForm.querySelectorAll('input').length,24);const input=nameForm.querySelector('input');input.value='保留名称';input.dispatchEvent(new w.Event('input'));job.page=2;t.paintCustomNames(job,nameForm);assert.equal(nameForm.querySelector('input').dataset.customName,'24');job.page=1;t.paintCustomNames(job,nameForm);assert.equal(nameForm.querySelector('input').value,'保留名称');
dom.window.close();console.log('PASS: out-of-order and closed detail requests ignored; 1001-item sync split and single-item scope; upload rows and cover picker bounded to 24 with stable indices.');
