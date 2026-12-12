import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';
import {JSDOM} from 'jsdom';
import worker from '../dist/server/index.js';

// Exercise the dialog against the built Worker. No network or production files.
const sql=new DatabaseSync(':memory:');
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
const DB={
 prepare(q){
  const stmt=sql.prepare(q);let args=[];
  return {bind(...values){args=values;return this},async first(){return stmt.get(...args)||null},
   async all(){return {results:stmt.all(...args)}},async run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}};
 },
 async batch(ops){
  sql.exec('BEGIN');const results=[];
  try{for(const stmt of ops)results.push(await stmt.run());sql.exec('COMMIT');return results}
  catch(e){sql.exec('ROLLBACK');throw e}
 }
};
const removed=[],blocked=new Set(['child-b/full']);
const env={DB,TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,7).toString("base64"),BUCKET:{async delete(key){if(blocked.has(key))throw Error('private storage diagnostic');removed.push(key)}}};
const origin='https://local.test';
let cookie='';
const send=(path,body)=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{origin,cookie},body:body&&JSON.stringify(body)}),env,{});
const result=await send('/api/auth/register',{email:'purge@example.test',name:'Fixture',password:'fixture-only-password'});
assert.equal(result.status,200);
cookie=result.headers.get('set-cookie').split(';')[0];
const owner=(await result.json()).user.id,stamp=new Date().toISOString();
function add(id,parent='',linked=false,account=owner){
 const body={name:id,relatedAssetIdentity:parent,...(linked?{deletedWithMain:parent}:{})};
 sql.prepare('INSERT INTO atlas_assets(id,body,original_key,preview_key,mime,filename,size,created_at,owner_id,deleted_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
   .run(id,JSON.stringify(body),id+'/full',id+'/small','image/png',id+'.png',10,stamp,account,stamp);
}
const post=async(path,body)=>{
 const response=await send(path,body),data=await response.json();
 if(!response.ok)throw Error(data.error||path);
 return data;
};
const ref=identity=>({identity,revision:1});
const preview='/api/assets/purge-preview',purge='/api/assets/purge';
const dom=new JSDOM('<dialog id="modal" open></dialog>'),$=s=>dom.window.document.querySelector(s);
const app=fs.readFileSync('public/app.js','utf8');
const calls=[],notices=[];
const open=runInNewContext('('+app.slice(app.indexOf('async function purgeDialog('),app.indexOf('function roleByIdentity(')).trim()+')',{
 $,uploadSession:new AbortController(),backgroundBaidu:{primaryStorage:'baidu'},state:{serverPagination:true},
 modal(title,html){$('#modal').open=true;$('#modal').innerHTML='<button id="closeModal"></button>'+html},
 post,async securePost(path,body){calls.push(body.items.map(i=>i.identity).join(','));return post(path,body)},
 async refresh(){},toast:s=>notices.push(s)
});
$('#modal').close=()=>{$('#modal').open=false};
try{
 add('main');add('child-a','main',true);add('child-b','main',true);add('separate','main');
 add('foreign','main',true,'other-owner');
 assert.equal((await send(preview,{items:[ref('foreign')]})).status,409);
 await open([ref('main'),ref('child-a')]);
 assert.match($('#purgeSummary').textContent,/4 张素材.*主图 1 张，子图 3 张.*2 张.*1 张子图曾单独/);
 assert.equal(removed.length,0);
 await $('#confirmPurge').onclick();
 assert.deepEqual(calls,['child-a,child-b','separate,main']);
 assert.match($('#purgeSummary').textContent,/2 \/ 4/);
 assert.match($('#purgeError').textContent,/child-b/);
 assert(!$('#purgeError').textContent.includes('private storage'));
 assert.equal($('#confirmPurge').textContent,'仅重试失败项');
 const recycle=(await (await send('/api/library?view=recycle')).json()).recycle;
 const child=recycle.find(i=>i.identity==='child-b'),main=recycle.find(i=>i.identity==='main');
 assert.equal(recycle.length,2);
 assert(child.purgeError&&child.purgePending);assert(main.purgeError);
 for(const row of [child,main])assert.equal((await send('/api/assets/restore',{identity:row.identity,revision:row.revision})).status,409);
 blocked.clear();
 await $('#confirmPurge').onclick();
 assert.equal(calls[2],'child-b,main');
 assert.match(notices.at(-1),/4 \/ 4/);
 assert.equal(new Set(removed).size,8);
 assert.equal(removed.length,8);
 assert(!removed.includes('foreign/full'));
 // The second confirmation check must stop if a collection changes while open.
 add('kept');await open([ref('kept')]);add('late','kept',true);await $('#confirmPurge').onclick();
 assert.match($('#purgeError').textContent,/已变化/);assert.equal(calls.length,3);
 // Also guard a change that occurs after preflight but before the write.
 const stale=await post(purge,{items:[ref('kept')],exact:true});
 assert.equal(stale.deleted,0);assert.equal(stale.failed,1);
 assert.equal(removed.length,8);
 // A child-only deletion must not include the parent.
 await open([ref('late')]);await $('#confirmPurge').onclick();
 assert.equal(calls.at(-1),'late');assert(!removed.includes('kept/full'));
 assert.equal((await post(preview,{clear:true})).rows.length,1);
 // Large collections can span multiple deletion batches.
 for(let n=0;n<26;n++)add('extra-'+n,'kept',true);
 await open([ref('extra-0')],true);
 await $('#confirmPurge').onclick();
 assert.match(notices.at(-1),/27 \/ 27/);
 assert.equal((await post(preview,{clear:true})).rows.length,0);
 assert.equal(sql.prepare('SELECT id FROM atlas_assets').get().id,'foreign');
 console.log('PASS: exact purge preview, mixed selected/linked/independent children, failed-only retry, partial restore guard, revision conflicts, owner isolation and cross-batch totals.');
}finally{dom.window.close();sql.close()}
