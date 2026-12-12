import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash, webcrypto} from 'node:crypto';
import {JSDOM} from 'jsdom';

const js=readFileSync('public/pro-tools.js','utf8');
const page=new JSDOM('<dialog open><main></main></dialog>',{url:'https://test.invalid/',runScripts:'outside-only'});
const w=page.window,$=s=>w.document.querySelector(s);
const button=label=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label);
const waits=async fn=>{
 for(let i=0;i<100;i++){if(fn())return;await new Promise(resolve=>setTimeout(resolve,4))}
 assert.fail('Timed out waiting for '+fn+'; '+$('#backupProgress').textContent+' '+$('#backupError').textContent);
};
const rows=[['a',1],['b',2],['c',3]];
const header='{"format":"atlas-library-backup","version":1}\n';
const records=rows.map(([identity])=>{
 const data={identity,files:[btoa(identity)]};
 return JSON.stringify({data,checksum:createHash('sha256').update(JSON.stringify(data)).digest('base64')})+'\n';
});
const jobs=[];
let confirmations=0;
Object.assign(w,{$,state:{user:{id:'me'}},uploadSession:new w.AbortController(),backgroundBaidu:{primaryStorage:'baidu',connection:{status:'connected'}},
 api:async()=>({pending:[]}),showBaiduStorageRequirement:async()=>{},TextEncoder,Blob,
 confirmAccountPassword:async()=>{confirmations++},
 modal:(_,html)=>{$('main').innerHTML='<button id="closeModal"></button>'+html},
 showSaveFilePicker:async()=>({createWritable:async()=>{
  const chunks=[];
  const job={
   async write(part){chunks.push(await (part instanceof Blob?part.text():part))},
   async abort(){job.aborted=true},
   async close(){job.output=chunks.join('')}
  };
  jobs.push(job);
  return job;
 }})
});
Object.defineProperty(w,'crypto',{value:webcrypto});
w.setTimeout=fn=>queueMicrotask(fn);
w.eval(js.slice(js.indexOf('async function clearBackupImport('),js.indexOf('const backupMenuButton=')));
async function start(onRecord,changed=false){
 const got=[];
 w.fetch=async(path,options)=>{
  const q=new URL(path,w.location.origin).searchParams,part=q.get('part');
  assert.equal(options.headers['X-Atlas-Owner'],'me');
  if(part==='header')return new Response(header);
  if(part==='index')return Response.json({rows:changed&&got.length?rows.slice(0,2):rows});
  assert.equal(part,'record');
  const id=q.get('id'),n=rows.findIndex(r=>r[0]===id);
  assert.equal(q.get('after'),n?rows[n-1][0]:'');
  got.push(id);
  return await onRecord(id,got.filter(x=>x===id).length)||new Response(records[n]);
 };
 await w.libraryBackupDialog();
 const btn=$('#exportLibraryBackup');
 return {done:btn.onclick({currentTarget:btn}),got};
}
try{
 const normal=header+records.join('')+'{"end":true,"count":3}\n';
 const first=await start((id,n)=>{
  if(id!=='b')return;
  if(n===1)return new Response(null,{status:428});
  if(n===2)throw new TypeError('connection lost');
  if(n===3)return new Response(null,{status:503});
  if(n===4)return new Response('{"data":');
 });
 await waits(()=>button('继续导出')&&$('#backupProgress').textContent.includes('已暂停'));
 assert.match($('#backupProgress').textContent,/1 \/ 3/);
 button('继续导出').click();
 await first.done;
 assert.equal(confirmations,1);assert.equal(jobs.at(-1).output,normal);
 assert.deepEqual(first.got,['a','b','b','b','b','b','c']);
 const second=await start(id=>{if(id==='b')button('暂停导出').click()});
 await waits(()=>button('继续导出'));
 assert.deepEqual(second.got,['a','b']);
 button('继续导出').click();await second.done;
 assert.deepEqual(second.got,['a','b','c']);assert.equal(jobs.at(-1).output,normal);
 const conflict=await start(()=>{},true);
 await conflict.done;assert(jobs.at(-1).aborted);assert.match($('#backupError').textContent,/素材已变化/);
 const permission=await start(()=>new Response(null,{status:403}));
 await permission.done;assert(jobs.at(-1).aborted);assert.equal(permission.got.length,1);
 for(const switchAccount of [false,true]){
  const interrupted=await start(id=>{if(id==='b')button('暂停导出').click()});
  await waits(()=>button('继续导出'));
  if(switchAccount){w.state.user={id:'different'};w.uploadSession.abort()}
  else button('取消导出').click();
  await interrupted.done;
  assert(jobs.at(-1).aborted&&!jobs.at(-1).output);
  assert.deepEqual(interrupted.got,['a','b']);
 }
 console.log('PASS: export retry and resume at a torn record, manual pause, reauthentication, revision guard, cancellation and account switch.');
}finally{page.window.close()}
