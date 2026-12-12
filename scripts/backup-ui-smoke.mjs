import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<button id="storageButton"></button>',{url:'https://local.test',runScripts:'outside-only'}),w=dom.window;
let steps=[],statusCalls=0,stepCalls=0,pending=0,scheduled=[];
w.setTimeout=(fn,delay)=>{scheduled.push({fn,delay});return scheduled.length};
w.clearTimeout=id=>{if(id)scheduled[id-1]=null};
w.api=async()=>{statusCalls++;return {configured:true,connection:{status:'connected'},counts:{pending}}};
w.post=async()=>{stepCalls++;const next=steps.shift();if(next instanceof Error)throw next;return next||{worked:false}};
const appSource=fs.readFileSync('public/app.js','utf8');
const statusStart=appSource.indexOf('let backgroundBaidu=null;');
const statusEnd=appSource.indexOf('\n}',appSource.indexOf('async function loadBaiduStatus(',statusStart));
assert.ok(statusStart>=0 && statusEnd>statusStart);
w.eval(`
 const state={user:{id:'owner'}},$=s=>document.querySelector(s);
 let uploadSession=new AbortController();
 ${appSource.slice(statusStart,statusEnd+2)}
 ${fs.readFileSync('public/storage.js','utf8')}
 window.backupChecks={
  pause(){baiduStop=true},
  owner(id){uploadSession.abort();backgroundBaidu=null;uploadSession=new AbortController();state.user=id?{id}:null;baiduStop=false},
  currentStatus(){return backgroundBaidu}
 };
`);
try{
 steps=[{worked:true,failed:true},{worked:true},{worked:false}];await w.resumeBaiduBackup();assert.equal(stepCalls,3);assert(!scheduled.some(Boolean));
 pending=1;steps=[{worked:false}];await w.resumeBaiduBackup();assert.equal(scheduled.filter(Boolean).at(-1).delay,65000);
 const resume=scheduled.filter(Boolean).at(-1);pending=0;steps=[{worked:true},{worked:false}];await resume.fn();await w.resumeBaiduBackup();assert(!scheduled.some(Boolean));
 steps=[new Error('temporary disconnect')];await w.resumeBaiduBackup();assert.equal(scheduled.filter(Boolean).at(-1).delay,5000);
 const retry=scheduled.filter(Boolean).at(-1);w.backupChecks.pause();const before=stepCalls;await retry.fn();w.dispatchEvent(new w.Event('online'));assert.equal(stepCalls,before);
 // A timer belonging to a previous account cannot resume under another account.
 w.backupChecks.owner('other');await retry.fn();assert.equal(stepCalls,before);
 w.backupChecks.owner('owner');steps=[{worked:false}];await w.resumeBaiduBackup();assert(statusCalls>0);
 // An old account's delayed status must not enqueue backups for the new one.
 let finishOldRequest;
 const oldSteps=stepCalls;
 w.api=()=>new Promise(resolve=>{finishOldRequest=resolve});
 const oldRun=w.resumeBaiduBackup();
 w.backupChecks.owner('primary');
 w.api=async()=>({primaryStorage:'baidu',configured:true,connection:{status:'connected'}});
 await w.resumeBaiduBackup();
 finishOldRequest({configured:true,connection:{status:'connected'},counts:{pending:1}});
 await oldRun;
 assert.equal(stepCalls,oldSteps);
 assert.equal(w.backupChecks.currentStatus().primaryStorage,'baidu');
 console.log('PASS: failed backup isolation, leased-job wakeup, network backoff, pause and account-bound recovery; Baidu primary storage skips the legacy queue.');
}finally{dom.window.close()}

const libraryUiSource = fs.readFileSync('public/pro-tools.js', 'utf8');
const dialogStart = libraryUiSource.indexOf('async function clearBackupImport(');
const dialogEnd = libraryUiSource.indexOf('const backupMenuButton=', dialogStart);
assert.ok(dialogStart >= 0 && dialogEnd > dialogStart);
const libraryUi = new JSDOM('<dialog open><main></main></dialog>', {url:'https://local.test', runScripts:'outside-only'});
const ui = libraryUi.window;
try {
 const select = selector => ui.document.querySelector(selector);
 ui.$ = select;
 ui.state = {user:{id:'owner'}};
 ui.modal = (_, content) => {select('main').innerHTML='<button id="closeModal"></button>'+content};
 ui.TextDecoder=TextDecoder;
 Object.defineProperty(ui.crypto,'subtle',{value:(await import('node:crypto')).webcrypto.subtle});
 ui.uploadSession=new ui.AbortController();
 ui.setTimeout=fn=>{queueMicrotask(fn);return 1};
 ui.confirm=()=>true;
 const rows=new Map(),requests=[];
 let lostFinish=false,breakAt='',onceAt='',breakFinish=false,failRefresh=false;
 let completed=0;
 const temporary=()=>Object.assign(new Error('百度网盘连接超时'),{status:502});
 const history=[{batch:'old-cancel',state:'cancelling'},{batch:'foreign-receiving',state:'receiving'}];
 ui.api=async()=>({pending:history});
 ui.refresh=async()=>{if(failRefresh)throw Error('列表离线')};
 ui.post=async(_route,payload)=>{
  requests.push(payload);
  const id=payload.batch,action=payload.action;
  let row=rows.get(id);
  if(action==='status')return row?{state:row.state,imported:row.count}:{state:'unknown'};
  if(action==='cancel'){
   if(row?.state==='completed')return {state:'completed',imported:row.count};
   if(id==='old-cancel'&&requests.filter(r=>r.batch===id).length===1)return {more:true};
   rows.set(id,{state:'cancelled'});return {};
  }
  if(action==='record'){
   const name=payload.record.data.identity;
   if(!row){row={state:'receiving',items:new Set()};rows.set(id,row)}
   if(name===onceAt){onceAt='';throw temporary()}
   if(name===breakAt)throw temporary();
   row.items.add(name);return {};
  }
  if(action==='finish'){
   assert.equal(row.items.size,payload.count);
   if(breakFinish)throw temporary();
   row.state='completed';row.count=payload.count;completed++;
   if(lostFinish){lostFinish=false;throw temporary()}
   return {imported:row.count};
  }
  assert.fail('Unexpected action '+action);
 };
 ui.eval(libraryUiSource.slice(dialogStart,dialogEnd)+'\nwindow.openBackupForTest=libraryBackupDialog;');
 const backup=(names)=>new Blob([[{format:'atlas-library-backup',version:1},...names.map(identity=>({data:{identity}})),{end:true,count:names.length}].map(JSON.stringify).join('\n')]);
 const first=backup(['a','b']),second=backup(['c','d']);
 let selected;
 async function open(){
  await ui.openBackupForTest();
  const input=select('#importLibraryBackup');
  Object.defineProperties(input,{files:{get:()=>selected?[selected]:[]},value:{get:()=>selected?'backup.atlas':'',set(v){assert.equal(v,'');selected=undefined}}});
  await new Promise(resolve=>setImmediate(resolve));
 }
 async function choose(file){
  const input=select('#importLibraryBackup');assert(!input.disabled);
  selected=file;await input.onchange();assert.equal(input.value,'');assert(!select('#closeModal').disabled);
 }
 const button=text=>[...ui.document.querySelectorAll('button')].find(e=>e.textContent===text);
 const error=()=>select('#backupError').textContent;
 await open();
 assert.equal(requests.filter(r=>r.batch==='old-cancel'&&r.action==='cancel').length,2);
 assert(!requests.some(r=>r.batch==='foreign-receiving'));
 history.length=0;requests.length=0;
 breakAt='b';await choose(first);
 assert.equal(requests.filter(r=>r.action==='record'&&r.record.data.identity==='b').length,4);
 assert(!requests.some(r=>r.action==='cancel'));
 assert.match(error(),/重新选择同一备份/);
 const original=requests[0].batch;
 const oldResume=button('继续迁移');assert(!oldResume.hidden && oldResume.onclick);
 const dialog=select('dialog');dialog.removeAttribute('open');dialog.dispatchEvent(new ui.Event('close'));
 assert(oldResume.hidden);assert.equal(oldResume.onclick,null);dialog.setAttribute('open','');
 // A new dialog and a new File with identical bytes recover the same accepted prefix.
 requests.length=0;breakAt='';onceAt='b';lostFinish=true;
 await open();await choose(backup(['a','b']));
 assert(requests.every(r=>r.batch===original));
 assert.deepEqual(requests.map(r=>r.action),['status','record','record','finish','status']);
 assert(requests.filter(r=>r.action==='record').every(r=>r.record.data.identity==='b'));
 assert.equal(select('#backupProgress').textContent,'已导入 2 张');assert.equal(completed,1);
 requests.length=0;await choose(first);
 assert.deepEqual(requests.map(r=>r.action),['status']);assert.equal(completed,1);
 await button('另导入一份独立副本').onclick();requests.length=0;failRefresh=true;
 await choose(first);
 assert.notEqual(original,requests[0].batch);assert.equal(completed,2);
 assert.match(error(),/素材已保存，列表刷新失败/);failRefresh=false;
 requests.length=0;breakFinish=true;
 await choose(second);
 assert(!requests.some(r=>r.action==='cancel'));
 const other=requests[0].batch;assert.notEqual(other,original);
 breakFinish=false;requests.length=0;
 const resume=button('继续迁移');assert(!resume.hidden);assert.equal(selected,undefined);
 await resume.onclick();
 assert.deepEqual(requests.map(r=>r.action),['status','finish']);assert(requests.every(r=>r.batch===other));
 assert(resume.hidden);assert.equal(resume.onclick,null);
 requests.length=0;breakAt='z';await choose(backup(['z']));
 assert(!requests.some(r=>r.action==='cancel'));
 await button('放弃并清理此批暂存').onclick();
 assert(requests.some(r=>r.action==='cancel'&&r.paged));
 breakAt='timeout';await choose(backup(['timeout']));assert(!button('继续迁移').hidden);
 requests.length=0;
 ui.uploadSession.abort();assert(button('继续迁移').hidden);assert.equal(button('继续迁移').onclick,null);
 await choose(first);
 assert.equal(requests.length,0);assert.match(error(),/登录状态已变化/);
 console.log('PASS: partial-import retry, content-scoped resume, lost finish receipt, explicit duplicate and cancel, session isolation, and legacy cancellation recovery.');
} finally {libraryUi.window.close()}

const exportUi=new JSDOM('<dialog open><main></main></dialog>',{url:'https://local.test',runScripts:'outside-only'});
try{
 const w=exportUi.window,$=s=>w.document.querySelector(s);
 const status={primaryStorage:'baidu',connection:{status:'connected'}};
 Object.assign(w,{$,state:{user:{id:'owner'}},uploadSession:new w.AbortController(),backgroundBaidu:status,
  api:async()=>({pending:[]}),showBaiduStorageRequirement:async()=>{},TextEncoder,Blob});
 w.modal=(_,html)=>{$('main').innerHTML='<button id="closeModal"></button>'+html};
 w.eval(libraryUiSource.slice(dialogStart,dialogEnd));
 const clicks=[],revoked=[];
 w.URL.createObjectURL=()=> 'blob:test';
 w.URL.revokeObjectURL=href=>revoked.push(href);
 w.setTimeout=fn=>queueMicrotask(fn);
 w.HTMLAnchorElement.prototype.click=function(){assert(this.isConnected);clicks.push(this.download)};
 let pickers=0;
 w.showSaveFilePicker=async()=>{pickers++;throw new w.DOMException('unavailable','NotAllowedError')};
 w.fetch=async url=>url.includes('part=header')?new Response('{"format":"atlas-library-backup","version":1}\n'):Response.json({rows:[]});
 for(const desktop of [true,false]){
  w.atlasDesktop=desktop;
  await w.libraryBackupDialog();
  const btn=$('#exportLibraryBackup');
  assert(!btn.disabled);assert.equal(btn.nextElementSibling.hidden,desktop);
  await btn.onclick({currentTarget:btn});
  assert.match($('.backup-download').download,/\.atlas$/);
  assert.match($('#backupProgress').textContent,/已校验/);
  $('.backup-download').click();
  $('dialog').dispatchEvent(new w.Event('close'));await Promise.resolve();
  assert.equal($('.backup-download'),null);
 }
 assert.equal(pickers,1);assert.equal(clicks.length,4);assert.equal(revoked.length,2);
 w.showSaveFilePicker=async()=>{throw new w.DOMException('cancelled','AbortError')};
 await w.libraryBackupDialog();
 const btn=$('#exportLibraryBackup');
 await btn.onclick({currentTarget:btn});assert.equal(clicks.length,4);
 assert.match($('#backupProgress').textContent,/取消/);
 await btn.nextElementSibling.onclick({currentTarget:btn.nextElementSibling});assert.equal(clicks.length,5);
 w.uploadSession.abort();assert.equal($('.backup-download'),null);
 console.log('PASS: EXE and blocked picker use verified download link, cancellation, direct save and account cleanup.');
}finally{exportUi.window.close()}
