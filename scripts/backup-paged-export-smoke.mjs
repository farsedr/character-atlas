import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const worker=readFileSync(new URL('../worker/backup.js',import.meta.url),'utf8');
const front=readFileSync(new URL('../public/pro-tools.js',import.meta.url),'utf8');
const db=new DatabaseSync(':memory:');
db.exec("CREATE TABLE atlas_assets(id TEXT PRIMARY KEY,owner_id TEXT,body TEXT,original_key TEXT,preview_key TEXT,filename TEXT,mime TEXT,size INT,revision INT,created_at TEXT,deleted_at TEXT);CREATE TABLE atlas_projects(owner_id TEXT,name TEXT);CREATE TABLE atlas_labels(owner_id TEXT,dimension TEXT,name TEXT,group_name TEXT);INSERT INTO atlas_projects VALUES('me','set');");
const files=new Map();
function asset(id,owner,body,deleted=null){
 const bytes=Buffer.from('source-'+id);
 const key='originals/'+id,view='previews/'+id;
 files.set(key,bytes);files.set(view,Buffer.from('jpg-'+id));if(body.hasThumbnail)files.set(view+'.thumb',Buffer.from('jpg-'+id));
 db.prepare("INSERT INTO atlas_assets VALUES(?,?,?,?,?,?,'image/png',?,3,'today',?)").run(id,owner,JSON.stringify(body),key,view,id+'.png',bytes.length,deleted);
}
asset('a-deleted','me',{name:'回收站',hasThumbnail:true},'yesterday');
asset('c-child','me',{name:'子图',relatedAssetIdentity:'b-main',hasThumbnail:true});
asset('b-main','me',{name:'主图',hasThumbnail:false});
asset('d-draft','me',{name:'草稿',uploadDraft:true});
asset('e-pending','me',{name:'导入中',backupPending:'temp'});
asset('f-other','other',{name:'其他账号'});
function query(_env,sql,...args){const stmt=db.prepare(sql);return {all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args)};}
let reads=[];
const md5=bytes=>createHash("md5").update(bytes).digest("hex");
let tamper=null;
const bucket=()=>({async get(key){reads.push(key);const bytes=files.get(key);if(!bytes)return null;const obj={body:new Uint8Array(bytes),size:bytes.length,storedMD5:md5(bytes)};if(tamper)tamper(obj,key);return obj;}});
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const shared={TextEncoder,TextDecoder,ReadableStream,Response,URL,URLSearchParams,Blob,Uint8Array,crypto:webcrypto,JSON,Buffer,AbortController,console,btoa};
const ctx={...shared,query,bucket,mediaMD5:md5,json:Response.json.bind(Response),HttpError,encode64:x=>Buffer.from(x).toString('base64'),assetObjectKeys:row=>[row.original_key,row.preview_key,...(JSON.parse(row.body).hasThumbnail?[row.preview_key+'.thumb']:[])]};
runInNewContext(worker+'\nglobalThis.runExport=exportLibraryBackup;',ctx);
const orig=await (await ctx.runExport({},'me')).text();
const legacyWithQuery=await ctx.runExport({},'me',new URL('https://allowed.test/api/library/backup?part=index'));
assert.equal(await legacyWithQuery.text(),orig);
const originalRows=orig.trimEnd().split('\n').map(x=>JSON.parse(x));assert.equal(originalRows.at(-1).count,3);
const columns=originalRows.slice(1,-1).map(r=>[r.data.identity,r.data.files.length]);assert.deepEqual(columns,[['a-deleted',3],['b-main',2],['c-child',3]]);
let filesWritten=[],lastFile=null,change=null,apiCalls=[];
const nativeFile=()=>{const result={chunks:[],closed:false,aborted:false,async write(v){result.chunks.push(v instanceof Blob?Buffer.from(await v.arrayBuffer()):Buffer.from(v))},async close(){result.closed=true;filesWritten.push(Buffer.concat(result.chunks))},async abort(){result.aborted=true}};lastFile=result;return result};
const fetch=async(path,opts)=>{
 assert.equal(opts.headers['X-Atlas-Owner'],'me');assert.equal(opts.credentials,'same-origin');const url=new URL(path,'https://allowed.test');assert.equal(url.pathname,'/api/library/backup');apiCalls.push(url.searchParams.get('part'));
 if(change)change(url);
 let response;
 try{response=await ctx.runExport({BAIDU_PRIMARY:true},'me',url)}catch(e){if(e.status)return new Response(null,{status:e.status});throw e}
 if(url.searchParams.get('part')!=='record')return response;
 const before=reads.length;const bytes=await response.arrayBuffer();assert(reads.length-before<=3);return new Response(bytes,{headers:response.headers});
};
const exportFilename=/^atlas-library-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.atlas$/;
const ui={...shared,state:{user:{id:'me'}},uploadSession:new AbortController(),window:{showSaveFilePicker:async options=>{assert.match(options.suggestedName,exportFilename);return {createWritable:async()=>nativeFile()};}},fetch};
const fn=front.slice(front.indexOf('async function downloadPagedLibraryBackup('),front.indexOf('async function libraryBackupDialog('));runInNewContext(fn+'\nglobalThis.go=downloadPagedLibraryBackup;',ui);
const run=()=>ui.go({textContent:''},ui.uploadSession.signal);
assert.equal(await run(),3);assert(lastFile.closed);assert.equal(filesWritten.at(-1).toString(),orig);assert.equal(apiCalls.filter(x=>x==='record').length,3);
tamper=(obj,key)=>{if(key==='originals/a-deleted')obj.body[0]^=1};
await assert.rejects(run,/校验值不一致/);assert(lastFile.aborted&&!lastFile.closed);
tamper=(obj,key)=>{if(key==='previews/a-deleted.thumb')obj.body=obj.body.slice(0,-1)};
await assert.rejects(run,/大小不一致/);assert(lastFile.aborted&&!lastFile.closed);
tamper=(obj,key)=>{if(key==='previews/a-deleted')obj.storedMD5=''};
await assert.rejects(run,/缺少有效/);assert(lastFile.aborted&&!lastFile.closed);
tamper=null;
files.delete('previews/a-deleted.thumb');await assert.rejects(run,/备份源文件缺失/);assert(lastFile.aborted&&!lastFile.closed);assert.equal(filesWritten.length,1);files.set('previews/a-deleted.thumb',Buffer.from('jpg-a-deleted'));
change=url=>{if(url.searchParams.get('part')==='record'){db.exec("UPDATE atlas_assets SET revision=revision+1 WHERE id='a-deleted'");change=null}};
await assert.rejects(run,/素材已变化/);assert(lastFile.aborted&&!lastFile.closed);
const foreign=await ctx.runExport({BAIDU_PRIMARY:true},'other',new URL('https://allowed.test/api/library/backup?part=index'));assert.deepEqual((await foreign.json()).rows,[['f-other',3]]);
console.log('PASS: legacy and paged v1 are byte-for-byte identical; exact objects read, recycled main included, staged/draft/foreign assets excluded, at most three Baidu reads per invocation; missing real thumbnail and revision conflict abort the file.');

db.exec("DELETE FROM atlas_assets");files.clear();reads=[];apiCalls=[];
for(let i=0;i<122;i++)asset('synthetic-'+String(i).padStart(3,'0'),'me',{name:'synthetic',hasThumbnail:i<26},i===1?'yesterday':null);
assert.equal(await run(),122);assert.equal(reads.length,270);assert.equal(apiCalls.filter(p=>p==='record').length,122);
assert.equal(JSON.parse(filesWritten.at(-1).toString().trimEnd().split('\n').at(-1)).count,122);
console.log('PASS: 122 synthetic assets, 270 separately stored files, 122 independent media-page requests and a complete v1 file.');


for(let i=122;i<201;i++)asset('synthetic-'+String(i).padStart(3,'0'),'me',{name:'synthetic'});
ui.window.showSaveFilePicker=undefined;
let downloadBlob,downloadName,revoked=false;
class BrowserURL extends URL{
  static createObjectURL(blob){downloadBlob=blob;return 'blob:synthetic';}
  static revokeObjectURL(){revoked=true;}
}
ui.URL=BrowserURL;
ui.document={createElement(){return {click(){downloadName=this.download;}}}};
ui.setTimeout=fn=>fn();
apiCalls=[];
assert.equal(await run(),201);
assert.equal(apiCalls.filter(p=>p==='index').length,4);
assert.match(downloadName,exportFilename);
assert(revoked);
const reference=await (await ctx.runExport({},'me')).text();
assert.equal(await downloadBlob.text(),reference);
console.log('PASS: index pagination crosses 200 records and the browser download fallback preserves every v1 byte.');

db.close();
