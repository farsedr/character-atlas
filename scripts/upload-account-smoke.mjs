import assert from "node:assert/strict";
import fs from "node:fs";
import {JSDOM} from "jsdom";

const load=name=>fs.readFileSync("public/"+name,"utf8");
const dom=new JSDOM(load("index.html"),{url:"https://local.test",runScripts:"outside-only",pretendToBeVisual:true});
const w=dom.window;
w.setInterval=()=>0;
w.HTMLDialogElement.prototype.close=function(){this.open=false};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
const reply=(body={},status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});
const library={roles:[],drafts:[],projects:[],labels:[],recycle:[],collections:[]};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
const assets=[],followups=[];
let finishUpload,finishLogout;
w.fetch=async(path,opts={})=>{
 if(path==="/api/auth/me")return reply({user:null,ownerSetup:false});
 if(path==="/api/auth/logout")return finishLogout?finishLogout.promise:reply();
 if(path.startsWith("/api/library?"))return reply(library);
 if(path==="/api/assets"){
  assets.push(opts);
  return finishUpload?finishUpload.promise:reply({role:{identity:"created",id:"CHAR-00001",name:"example",revision:1,uploadDraft:true}});
 }
 if(path==="/api/upload-batches"){followups.push(opts);return reply({roles:[]})}
 throw Error("Unexpected request "+path);
};
w.eval(["data.js","tag-groups.js","app.js","library-tools.js","pro-tools.js"].map(load).join("\n")+
 '\nwindow.testTasks={loginReady,state,runUploadTask,uploadJobs,api,attach(job){job.sessionSignal=uploadSession.signal;uploadJobs.set(job.id,job)},setPreview(fn){preview=fn},setHash(fn){imageFingerprint=fn}}');
const t=w.testTasks;
const owner=id=>({id,email:id+"@test.invalid",name:id});
let sequence=0;
const makeJob=()=>{
 const name="image"+(++sequence);
 const item={file:new w.File([name],name+".png",{type:"image/png"}),name,previewUrl:"blob:fixture/"+name};
 const job={id:"testbatch"+sequence,owner:t.state.user.id,fields:{namingMode:"original",groupingMode:"manual"},projects:[],tags:[],items:[item],directSave:true,status:"等待处理"};
 t.attach(job);
 return job;
};
const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5))}assert.fail("Expected asynchronous task to reach test point")};
try {
 await t.loginReady(owner("a"));
 // Pause on the last await before the upload. Logout starts while the network is slow.
 t.setPreview(async()=>new w.Blob(["jpeg"],{type:"image/jpeg"}));
 const hashStarted=deferred(),hashDone=deferred();
 t.setHash(()=>{hashStarted.resolve();return hashDone.promise});
 const job=makeJob(),run=t.runUploadTask(job);
 await hashStarted.promise;
 finishLogout=deferred();
 const logout=w.document.querySelector("#logoutButton").onclick();
 assert(job.sessionSignal.aborted);
 hashDone.resolve("fingerprint");await run;
 assert.equal(assets.length,0);assert.equal(followups.length,0);
 finishLogout.resolve(reply());await logout;
 await t.loginReady(owner("b"));await t.runUploadTask(job);
 assert.equal(assets.length,0);
 // Returning to A must not revive A's old promises, even when a transport ignores abort.
 await t.loginReady(owner("a"));
 finishLogout=null;finishUpload=deferred();
 t.setHash(async()=>"fingerprint");
 const inFlight=makeJob(),oldRun=t.runUploadTask(inFlight);
 await until(()=>assets.length===1);
 assert.equal(assets[0].headers["X-Atlas-Owner"],"a");
 await w.document.querySelector("#logoutButton").onclick();
 assert(assets[0].signal.aborted);
 await t.loginReady(owner("b"));await t.loginReady(owner("a"));
 finishUpload.resolve(reply({error:"old session expired"},401));await oldRun;
 assert.equal(t.state.user.id,"a");assert.equal(inFlight.items[0].role,undefined);assert.equal(followups.length,0);
 await t.runUploadTask(inFlight);assert.equal(assets.length,1);
 // A current expired upload signs the client out; its save/cancel continuations cannot write.
 finishUpload=deferred();
 const expired=makeJob(),expireRun=t.runUploadTask(expired);
 await until(()=>assets.length===2);
 finishUpload.resolve(reply({error:"expired"},401));await expireRun;
 assert.equal(t.state.user,null);assert(expired.sessionSignal.aborted);assert.equal(followups.length,0);
 // A fresh upload by the next account still works.
 await t.loginReady(owner("b"));finishUpload=null;
 const fresh=makeJob();fresh.directSave=false;
 await t.runUploadTask(fresh);
 assert.equal(assets.length,3);assert.equal(assets.at(-1).headers["X-Atlas-Owner"],"b");
 assert.equal(fresh.items[0].role.identity,"created");
 console.log("PASS: logout during image preparation, in-flight abort, A/B/A callbacks, session expiry and fresh uploads are isolated.");
} finally {dom.window.close()}
