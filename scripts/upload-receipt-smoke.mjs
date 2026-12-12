import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../dist/server/index.js';

const sql=new DatabaseSync(':memory:');
for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+file,'utf8'));
let loseCommitAck=false;
const DB={
 prepare(statement){
  const stmt=sql.prepare(statement);let args=[];
  return {
   bind(...values){args=values;return this},
   async first(){
    const row=stmt.get(...args);
    if(row && loseCommitAck && statement.startsWith('INSERT INTO atlas_assets')){
     loseCommitAck=false;
     throw Error('Simulated connection loss after DB commit');
    }
    return row||null;
   },
   async all(){return {results:stmt.all(...args)}},
   run(){return {meta:{changes:stmt.run(...args).changes}}}
  };
 },
 async batch(items){
  sql.exec('BEGIN');
  try{const rows=items.map(item=>item.run());sql.exec('COMMIT');return rows}
  catch(e){sql.exec('ROLLBACK');throw e}
 }
};
const blobs=new Map();
let beforeOriginalPut;
const BUCKET={
 async put(key,value){if(beforeOriginalPut&&key.startsWith('originals/'))await beforeOriginalPut();blobs.set(key,Buffer.from(value))},
 async get(key){const bytes=blobs.get(key);return bytes?{body:bytes,arrayBuffer:async()=>Uint8Array.from(bytes).buffer}:null},
 async delete(key){blobs.delete(key)}
};
const origin='https://test.local', env={DB,BUCKET,TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,7).toString('base64')};
const png=fs.readFileSync('public/icon-192.png'),jpeg=Uint8Array.of(255,216,255,224,0,0);
const batch='batch-00000001',key='selection-00000001';
async function call(route,body,cookie=''){
 return worker.fetch(new Request(origin+route,{method:body?'POST':'GET',headers:{origin,cookie},body:body instanceof FormData?body:JSON.stringify(body)}),env,{});
}
async function register(email){
 const response=await call('/api/auth/register',{name:'测试',email,password:'receipt-isolated-test-123'});
 assert.equal(response.status,200);return response.headers.get('set-cookie').split(';')[0];
}
const first=await register('one@example.test'),second=await register('two@example.test');
function create({selection=key,album=batch,bytes=png,duplicate=false,account=first}={}){
 const form=new FormData();
 form.set('file',new File([bytes],'one.png',{type:'image/png'}));
 form.set('preview',new File([jpeg],'preview.jpg',{type:'image/jpeg'}));
 form.set('thumbnail',new File([jpeg],'thumbnail.jpg',{type:'image/jpeg'}));
 if(album!==null)form.set('uploadBatch',album);
 if(selection!==null)form.set('uploadRequestId',selection);
 if(duplicate)form.set('allowDuplicate','1');
 return call('/api/assets',form,account);
}
async function read(response,status){const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data}

try{
 const original=(await read(await create(),201)).role; // The browser never received this first reply.
 const retry=(await read(await create(),200)).role;
 assert.equal(retry.identity,original.identity);assert.equal(retry.uploadRequestId,key);assert.equal(retry.uploadDraft,true);
 const drafts=await read(await call('/api/drafts?batch='+batch,undefined,first),200);
 assert.equal(drafts.drafts.length,1);assert.equal(drafts.drafts[0].uploadRequestId,key);assert.equal(blobs.size,3);
 const changed=Buffer.concat([png,Buffer.from([1])]);
 assert.match((await read(await create({bytes:changed,duplicate:true}),409)).error,/另一张图片/);
 const duplicate=await read(await create({selection:'another-selection'}),409);
 assert.equal(duplicate.duplicate.identity,original.identity);
 const copy=(await read(await create({selection:'another-selection',duplicate:true}),201)).role;
 assert.notEqual(copy.identity,original.identity);
 assert.equal((await read(await create({selection:'another-selection',duplicate:true}),200)).role.identity,copy.identity);
 const isolated=(await read(await create({account:second}),201)).role;
 assert.notEqual(isolated.identity,original.identity);
 const nextBatch=(await read(await create({album:'batch-00000002',duplicate:true}),201)).role;
 assert.notEqual(nextBatch.identity,original.identity);
 const save=await read(await call('/api/upload-batches',{batch,action:'save',identities:[original.identity]},first),200);
 assert.equal(save.roles[0].identity,original.identity);
 assert.equal((await read(await create(),200)).role.uploadDraft,false);
 // Force both requests past the receipt and hash lookups before either can commit.
 for(const duplicateAllowed of [false,true]){
  const before=blobs.size,waiters=[];
  beforeOriginalPut=()=>new Promise(resolve=>{waiters.push(resolve);if(waiters.length===2){beforeOriginalPut=null;for(const done of waiters)done()}});
  const options={selection:duplicateAllowed?'concurrent-copy':'concurrent-first',bytes:changed,duplicate:duplicateAllowed};
  const responses=await Promise.all([create(options),create(options)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  const roles=await Promise.all(responses.map(r=>r.json().then(data=>data.role)));
  assert.equal(roles[0].identity,roles[1].identity);
  assert.equal(blobs.size,before+3);
  const download=await call(roles[0].downloadUrl,undefined,first);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),changed);
 }
 loseCommitAck=true;
 const ambiguous=(await read(await create({selection:'db-response-lost',duplicate:true}),200)).role;
 assert.deepEqual(Buffer.from(await (await call(ambiguous.downloadUrl,undefined,first)).arrayBuffer()),png);
 await read(await create({selection:'old',duplicate:true}),400);
 await read(await create({album:null}),400);
 await read(await create({selection:null,duplicate:true}),201);
 console.log('PASS: lost upload replies, concurrent selection retries, saved receipts, different files, explicit copies, account and batch scope, legacy clients, and surviving an ambiguous SQL commit.');
}finally{sql.close()}
