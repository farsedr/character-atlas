import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const front=readFileSync(new URL('../public/pro-tools.js',import.meta.url),'utf8');
const between=(start,end)=>front.slice(front.indexOf(start),front.indexOf(end,front.indexOf(start)));
const definitions=between('async function healthDialog()', 'async function clearBackupImport(')
 +between('function temporaryBackupError(', 'async function backupRequest(')
 +between('async function savedDriveIndex(', 'async function libraryBackupDialog(');
const dom=new JSDOM('<dialog id="modal"></dialog>',{url:'https://example.test',runScripts:'outside-only'});
const w=dom.window,$=selector=>w.document.querySelector(selector);
Object.assign(w,{$,backgroundBaidu:{primaryStorage:'baidu',connection:{status:'connected'}},uploadSession:new AbortController(),
 state:{user:{id:'owner'}},showBackgroundTasks(){},modal(title,html){const dialog=$('#modal');dialog.open=true;dialog.innerHTML=html;}});
w.setTimeout=fn=>queueMicrotask(fn);
w.eval('let proRun=0;'+definitions+'\nwindow.openHealth=healthDialog;');
const rows=Array.from({length:122},(_,i)=>['image-'+String(i).padStart(3,'0'),7]);
let indexes,reads,phase,accountChanged;
const calls=[];
w.api=async(path,options={})=>{
 calls.push(path);
 const u=new URL(path,'https://example.test');
 assert.equal(u.pathname,'/api/library/health');
 if(!u.search)return {summary:[]};
 assert.equal(options.cache,'no-store');options.signal.throwIfAborted();
 if(u.searchParams.has('verifyIndex')){
  indexes++;
  if(phase==='retry'&&indexes===1)throw Object.assign(new Error('temporarily unavailable'),{status:503});
  return {rows:phase==='conflict'&&indexes>1?rows.slice(1):rows};
 }
 const id=u.searchParams.get('verifyMedia'),i=Number(id.slice(6));assert.equal(rows[i][0],id);
 assert.equal(u.searchParams.get('revision'),'7');
 reads[i]=(reads[i]||0)+1;
 const files=['original','preview',...(i<26?['thumbnail']:[])].map(kind=>({kind,ok:true}));
 if(phase==='retry'&&i===0&&reads[i]===1)files[0]={kind:'original',ok:false,retryable:true,error:'稍后重试'};
 if(phase==='damage'&&i===2)files[2]={kind:'thumbnail',ok:false,error:'网盘文件不存在'};
 if(phase==='damage'&&i===3)files[0]={kind:'original',ok:false,error:'实际文件的 MD5 不一致'};
 if(phase==='stop')$('#stopHealth').click();
 if(phase==='switch'&&!accountChanged){w.uploadSession.abort();w.uploadSession=new AbortController();w.state.user.id='other';accountChanged=true;}
 return {identity:phase==='wrongRecord'?'other-image':id,revision:7,name:'<img src=x onerror=bad()>',files};
};
async function open(mode){
 phase=mode;indexes=0;reads=[];accountChanged=false;w.state.user.id='owner';calls.length=0;
 await w.openHealth();assert.deepEqual(calls,['/api/library/health']);
}
async function run(mode){
 await open(mode);const button=$('#verifyDriveFiles');assert(!button.hidden&&!button.disabled);
 await button.onclick();return $('#healthProgress').textContent;
}
const totals=await run('retry');
assert.match(totals,/核对完成 · 122 \/ 122 张 · 原图通过 122 份 · 预览通过 122 份 · 缩略图通过 26 份 · 失败 0 份/);
assert.equal(indexes,3);assert.equal(reads[0],2);
assert.equal(Object.values(reads).filter(n=>n===1).length,121);
assert.match(await run('damage'),/原图通过 121 份 · 预览通过 122 份 · 缩略图通过 25 份 · 失败 2 份/);
assert.match($('#healthIssues').textContent,/网盘文件不存在/);assert.match($('#healthIssues').textContent,/实际文件的 MD5 不一致/);
assert.equal($('#healthIssues img'),null);
assert.doesNotMatch(await run('conflict'),/核对完成/);assert.match($('#healthError').textContent,/版本已变化/);
assert.doesNotMatch(await run('wrongRecord'),/核对完成/);assert.match($('#healthError').textContent,/清单不符/);
assert.doesNotMatch(await run('stop'),/核对完成/);assert.match($('#healthError').textContent,/已停止/);assert.equal(indexes,1);assert.equal(reads.length,1);
assert.doesNotMatch(await run('switch'),/核对完成/);assert.equal($('#healthIssues').textContent,'');assert.equal(indexes,1);assert.equal(reads.length,1);
w.backgroundBaidu={primaryStorage:'baidu',connection:null};await open('unused');assert($('#verifyDriveFiles').disabled);
w.backgroundBaidu={configured:true};await open('unused');assert($('#verifyDriveFiles').hidden);
dom.window.close();
console.log('PASS: manual owner-scoped drive check, 122 assets / 270 file results, retries, failures, changed index, stop, session isolation and legacy UI.');
