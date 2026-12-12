import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const load=name=>fs.readFileSync('public/'+name,'utf8');
const dom=new JSDOM(load('index.html'),{url:'https://local.test',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,d=w.document;
w.setInterval=()=>0;
w.HTMLDialogElement.prototype.close=function(){this.open=false};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
let writes=0;
const reply=data=>({ok:true,status:200,json:async()=>data});
w.fetch=async(path,opts={})=>{
 if(path==='/api/auth/me')return reply({user:null,ownerSetup:false});
 if(path==='/api/upload-batches'){
  writes++;assert.equal(JSON.parse(opts.body).action,'cancel');
  return reply({failed:0});
 }
 throw Error('Unexpected network request '+path);
};
w.eval(['data.js','tag-groups.js','app.js','library-tools.js','pro-tools.js'].map(load).join('\n')+
 '\nwindow.recoveryTest={state,uploadJobs,restoreTaskReceipts,writeTaskReceipt,restoreUploadJobs,paintUploadCollection,cancelUploadItem,saveUploadTask,stopUploadSession,attach(job){job.sessionSignal=uploadSession.signal;uploadJobs.set(job.id,job)},newSession(id){uploadSession=new AbortController();state.user={id}},isolate(){refresh=async()=>true}}');
const t=w.recoveryTest,owner='local-owner',batch='fixture-batch',key='atlas-task:'+owner+':'+batch;
const read=()=>JSON.parse(w.localStorage.getItem(key));
const role=n=>({identity:'asset-'+n,uploadRequestId:'request-'+n,uploadBatch:batch,uploadMode:'collection',uploadDraft:true,name:'picture-'+n});
const root=d.createElement('div');
const picker=n=>root.querySelector('[data-pick-upload-main="'+n+'"]');
const paint=job=>t.paintUploadCollection(job,root);
const reload=()=>{
 t.uploadJobs.clear();t.restoreTaskReceipts(owner);
 const recovered=t.uploadJobs.get(batch);assert(recovered);
 paint(recovered);return recovered;
};
try{
 await new Promise(resolve=>setTimeout(resolve,0));
 t.isolate();t.newSession(owner);
 const job={owner,id:batch,started:true,collectionMode:true,createdAt:Date.now(),items:[1,2,3].map(n=>({
  uploadRequestId:role(n).uploadRequestId,name:role(n).name,role:n===2?null:role(n),file:new w.File(['not stored'],'x.png')
 }))};
 t.attach(job);paint(job);t.writeTaskReceipt(job);
 assert.equal(read().mainRequest,'request-1');
 picker(1).click();assert.equal(read().mainRequest,'request-2');
 assert(!w.localStorage.getItem(key).includes('not stored'));
 // A response may be lost after upload. Reconcile the request ID with a reordered cloud draft.
 w.localStorage.setItem('atlas-task:'+owner+':bad','{');
 const first=reload();assert.equal(first.mainItem,first.items[1]);
 t.restoreUploadJobs({partial:true,drafts:[role(3),role(2),role(1)]});
 assert.equal(first.mainItem.role.identity,'asset-2');
 paint(first);picker(2).click();
 assert.equal(read().mainRequest,'request-3');
 assert.equal(read().mainIdentity,'asset-3');
 const legacy=read();delete legacy.mainRequest;legacy.items.forEach(i=>delete i.uploadRequestId);
 w.localStorage.setItem(key,JSON.stringify(legacy));
 const second=reload();assert.equal(second.mainItem.role.identity,'asset-3');
 // An explicit cancellation must survive refresh without silently promoting the first item.
 await t.cancelUploadItem(second,second.mainItem);
 assert.equal(read().mainNeedsSelection,true);
 const third=reload();assert(!third.mainItem);
 assert(!root.querySelector('[aria-pressed="true"]'));
 await t.saveUploadTask(third);
 assert.match(third.error,/主图/);assert.equal(writes,1);
 picker(1).click();assert.equal(read().mainIdentity,'asset-2');
 assert.equal(read().mainNeedsSelection,false);
 const stale=picker(0);
 t.stopUploadSession();t.newSession('other-owner');
 t.restoreTaskReceipts('other-owner');assert.equal(t.uploadJobs.size,0);
 stale.click();assert.equal(read().mainIdentity,'asset-2');
 t.newSession(owner);stale.click();assert.equal(read().mainIdentity,'asset-2');
 // Cloud-only drafts have no confirmed local cover. Require a choice before committing.
 w.localStorage.removeItem(key);
 t.restoreUploadJobs({partial:true,drafts:[role(2),role(1)]});
 const cloud=t.uploadJobs.get(batch);cloud.started=true;paint(cloud);
 assert(!cloud.mainItem);picker(1).click();
 assert.equal(read().mainIdentity,'asset-1');
 assert.equal(reload().mainItem.role.identity,'asset-1');
 console.log('PASS: immediate cover persistence, lost acknowledgments, identity fallback, explicit reselection, stale session isolation, cloud-only drafts.');
}finally{w.close()}
