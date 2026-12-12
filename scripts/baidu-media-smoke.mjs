import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import worker from "../dist/server/index.js";

const sql = new DatabaseSync(":memory:");
for (const name of fs.readdirSync("drizzle").filter(n => n.endsWith(".sql")).sort()) sql.exec(fs.readFileSync("drizzle/"+name, "utf8"));
const DB = {
  prepare(q) {
    const stmt = sql.prepare(q);
    return {bind(...values) { return {
      async first() { return stmt.get(...values) ?? null; },
      async all() { return {results:stmt.all(...values)}; },
      async run() { return {meta:{changes:Number(stmt.run(...values).changes)}}; }
    }; }};
  },
  async batch(stmts) { sql.exec("BEGIN"); try { const out=[]; for(const stmt of stmts) out.push(await stmt.run()); sql.exec("COMMIT"); return out; } catch(e) { sql.exec("ROLLBACK"); throw e; } }
};
const origin = "https://atlas.test", env = {DB, BAIDU_PRIMARY:true, TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,4).toString("base64"),
  BAIDU_CLIENT_ID:"mock", BAIDU_CLIENT_SECRET:"mock", BAIDU_SITE_ORIGIN:origin, BAIDU_APP_FOLDER:"/apps/atlas"};
const call = (path, cookie="", method="GET", body) => worker.fetch(new Request(origin+path, {
  method, headers:{origin,cookie}, ...(body === undefined ? {} : {body:body instanceof FormData ? body : JSON.stringify(body)})
}), env, {});
async function signup(email) {
  const res=await call("/api/auth/register","","POST",{email,name:"test",password:"test-password-long-enough"});
  assert.equal(res.status,200); return res.headers.get("set-cookie").split(";")[0];
}
async function connect(cookie, code) {
  const auth=await (await call("/api/storage/baidu/connect",cookie,"POST",{})).json();
  const state=new URL(auth.url).searchParams.get("state");
  return (await call("/api/storage/baidu/callback?state="+state+"&code="+code,cookie)).headers.get("location");
}
const png=Buffer.alloc(4*1024*1024+321,87);
fs.readFileSync("public/icon-192.png").copy(png);
const jpg=Buffer.from([255,216,255,224,1,2,3]);
function form() {
  const f=new FormData();
  f.set("file",new File([png],"sample.png",{type:"image/png"}));
  f.set("preview",new File([jpg],"preview.jpg",{type:"image/jpeg"}));
  f.set("thumbnail",new File([jpg],"thumb.jpg",{type:"image/jpeg"}));
  return f;
}
const md5=bytes=>createHash("md5").update(bytes).digest("hex");
const pending=new Map(), files=new Map();
let next=100, failPreview=false, loseCreateAck=false, driveWrites=0, bodyReads=0;
const creates=new Map(), timeouts=new WeakMap(), nativeTimeout=AbortSignal.timeout;
AbortSignal.timeout=ms=>{const signal=nativeTimeout.call(AbortSignal,ms);timeouts.set(signal,ms);return signal;};
const nativeFetch=globalThis.fetch;
globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input), method=u.searchParams.get("method"), account=u.searchParams.get("access_token");
  assert.equal(opts.cache,"no-store");
  if(["precreate","upload","create","filemanager"].includes(method))driveWrites++;
  if(method==="uinfo"||method==="filemetas")assert(timeouts.get(opts.signal)<=30_000);
  if(method==="precreate"||method==="create")assert(timeouts.get(opts.signal)>=60_000);
  if(u.pathname.endsWith("superfile2"))assert(timeouts.get(opts.signal)>=90_000);
  const data=payload=>new Response(JSON.stringify({errno:0,...payload}).replace(/"fs_id":"(\d+)"/g,'"fs_id":$1'),{headers:{"Content-Type":"application/json"}}), p=opts.body;
  if(u.hostname==="openapi.baidu.com")return data({access_token:p.get("code"),refresh_token:"mock",expires_in:7200});
  if(method==="uinfo")return data({uk:account==="first"?1:2,netdisk_name:"mock"});
  const info=f=>({fs_id:f.id,path:f.path,size:f.bytes.length,md5:md5(f.bytes),isdir:0});
  if(method==="precreate"){
    const path=p.get("path"), parts=JSON.parse(p.get("block_list"));
    if(failPreview&&path.endsWith("-preview.jpg")) { failPreview=false; return data({errno:31034}); }
    const id=String(next++);
    pending.set(id,{path,account,parts,bytes:[]});
    assert.equal(p.get("rtype"),"0");
    return data({uploadid:id,block_list:parts.map((_,i)=>i)});
  }
  if(u.pathname.endsWith("superfile2")){
    const stage=pending.get(u.searchParams.get("uploadid")), i=Number(u.searchParams.get("partseq"));
    assert.equal(stage.account,account);
    const bytes=Buffer.from(await p.get("file").arrayBuffer()); assert.equal(md5(bytes),stage.parts[i]); stage.bytes[i]=bytes;
    return data({md5:stage.parts[i]});
  }
  if(method==="create"){
    const stage=pending.get(p.get("uploadid"));assert.equal(stage.account,account);
    const f={path:stage.path,id:String(9223372036854000000n+BigInt(next++)),account,bytes:Buffer.concat(stage.bytes)};
    assert.equal(f.bytes.length,Number(p.get("size")));files.set(f.id,f);
    creates.set(f.path,(creates.get(f.path)||0)+1);
    if(loseCreateAck){loseCreateAck=false;throw new TypeError("Mock lost merge acknowledgement");}
    return data(info(f));
  }
  if(method==="filemetas"){
    const f=files.get(u.searchParams.get("fsids").slice(1,-1));
    return data({list:f&&f.account===account?[{...info(f),dlink:"https://d.pcs.baidu.com/blob/"+f.id}]:[]});
  }
  if(method==="search")return data({list:[...files.values()].filter(f=>f.account===account&&f.path.endsWith("/"+u.searchParams.get("key"))).map(info)});
  if(method==="filemanager"){
    const [path]=JSON.parse(p.get("filelist")), f=[...files.values()].find(f=>f.path===path&&f.account===account);
    assert(f);files.delete(f.id);return data({info:[{errno:0}]});
  }
  if(u.pathname.startsWith("/blob/")){bodyReads++;
    const f=files.get(u.pathname.split("/").pop());assert.equal(f.account,account);
    return new Response(f.bytes,{headers:{"Content-Length":String(f.bytes.length)}});
  }
  throw new Error("Unexpected mock operation "+method);
};
try {
  const a=await signup("a@example.test"), b=await signup("b@example.test");
  assert.equal((await (await call("/api/storage/baidu",a)).json()).primaryStorage,"baidu");
  assert.equal((await call("/api/assets",a,"POST",form())).status,409);
  assert((await connect(a,"first")).endsWith("connected"));assert((await connect(b,"second")).endsWith("connected"));
  failPreview=true;
  assert.equal((await call("/api/assets",a,"POST",form())).status,502);
  assert.equal(sql.prepare("SELECT count(*) n FROM atlas_assets").get().n,0);
  assert.equal(files.size,0);
  assert.equal(sql.prepare("SELECT count(*) n FROM atlas_baidu_objects").get().n,0);
  loseCreateAck=true;
  const uploaded=await call("/api/assets",a,"POST",form());const stored=await uploaded.json();
  assert(!loseCreateAck);assert([...creates.values()].every(count=>count===1));
  assert.equal(uploaded.status,201,JSON.stringify(stored));const role=stored.role;
  assert.equal(files.size,3);
  assert.match(sql.prepare("SELECT fs_id FROM atlas_baidu_objects LIMIT 1").get().fs_id,/^9223372036854\d{6}$/);
  assert([...files.values()].every(f=>f.path.startsWith("/apps/atlas/atlas-media-")));
  assert.equal(sql.prepare("SELECT count(*) n FROM atlas_baidu_objects WHERE fs_id<>''").get().n,3);
  assert.deepEqual(Buffer.from(await (await call(role.downloadUrl,a)).arrayBuffer()),png);
  const preview=await call(role.imageUrl,a);
  assert.equal(preview.headers.get("Cache-Control"),"private, no-store");
  assert.equal(preview.headers.get("Cloudflare-CDN-Cache-Control"),"no-store");
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()),jpg);
  assert.deepEqual(Buffer.from(await (await call(role.thumbnailUrl,a)).arrayBuffer()),jpg);
  assert.equal((await call(role.downloadUrl,b)).status,404);
  const index="/api/library/backup?part=index", record="/api/library/backup?part=record&after=&id="+role.identity+"&revision="+role.revision;
  assert.equal((await call(index)).status,401);
  assert.equal((await call(record)).status,401);
  assert.deepEqual((await (await call(index,b)).json()).rows,[]);
  assert.deepEqual((await (await call(index,a)).json()).rows,[[role.identity,role.revision]]);
  assert.equal((await call(record,b)).status,409);
  const verify="/api/library/health?verifyMedia="+role.identity+"&revision="+role.revision;
  const mutationsBefore=[driveWrites,sql.prepare("SELECT total_changes() AS n").get().n];
  assert.equal((await call(verify)).status,401);
  assert.equal((await call(verify,b)).status,409);
  const verifyIndex="/api/library/health?verifyIndex=1&after=";
  assert.equal((await call(verifyIndex)).status,401);
  assert.deepEqual((await (await call(verifyIndex,b)).json()).rows,[]);
  assert.deepEqual((await (await call(verifyIndex,a)).json()).rows,[[role.identity,role.revision]]);
  const readsBefore=bodyReads;
  assert.equal((await call(verify.replace(/revision=\d+$/,"revision="+(role.revision+1)),a)).status,409);
  assert.equal(bodyReads,readsBefore);
  const verifyFiles=async()=>{
    const r=await call(verify,a);assert.equal(r.status,200);
    assert.match(r.headers.get("Cache-Control"),/no-store/);
    const data=await r.json();assert.equal(data.identity,role.identity);
    assert.equal(data.revision,role.revision);
    return Object.fromEntries(data.files.map(file=>[file.kind,file.ok]));
  };
  const healthy={original:true,preview:true,thumbnail:true};
  assert.deepEqual(await verifyFiles(),healthy);
  const original=[...files.values()].find(file=>file.path.endsWith("-original.png"));
  original.bytes[original.bytes.length-1]^=1;
  try { assert.deepEqual(await verifyFiles(),{...healthy,original:false}); }
  finally { original.bytes[original.bytes.length-1]^=1; }
  const thumb=[...files.values()].find(file=>file.path.endsWith("-thumb.jpg"));
  files.delete(thumb.id);
  try { assert.deepEqual(await verifyFiles(),{...healthy,thumbnail:false}); }
  finally { files.set(thumb.id,thumb); }
  assert.deepEqual([driveWrites,sql.prepare("SELECT total_changes() AS n").get().n],mutationsBefore);
  assert.equal((await call("/api/storage/baidu/enqueue",a,"POST",{})).status,409);
  assert.equal(sql.prepare("SELECT count(*) n FROM atlas_baidu_backups").get().n,0);
  assert.equal((await call("/api/storage/baidu",a,"DELETE")).status,200);
  assert.equal((await (await call("/api/storage/baidu",a)).json()).connection,null);
  assert.equal((await call(role.downloadUrl,a)).status,409);
  const stale=await worker.fetch(new Request(origin+role.imageUrl,{headers:{cookie:a,"If-None-Match":preview.headers.get("ETag")}}),env,{});
  assert.equal(stale.status,409);
  assert((await connect(a,"second")).endsWith("different-account"));
  assert((await connect(a,"first")).endsWith("connected"));
  assert.deepEqual(Buffer.from(await (await call(role.downloadUrl,a)).arrayBuffer()),png);
  assert.equal((await call("/api/assets/delete",a,"POST",{items:[{identity:role.identity,revision:role.revision}]})).status,200);
  assert.equal(files.size,3);
  files.set(999,{id:999,account:"first",path:"/apps/atlas/old-site-original.png",bytes:png});
  const purge=await call("/api/assets/purge",a,"POST",{items:[{identity:role.identity,revision:role.revision+1}],deleteBaiduBackup:true});
  const result=await purge.json();assert.equal(result.deleted,1,JSON.stringify(result));assert.equal(files.size,1);assert(files.has(999));
  assert.equal(sql.prepare("SELECT count(*) n FROM atlas_baidu_objects").get().n,0);
  const batch="primary-raw-wire-test", data={identity:"legacy-raw-record",body:{name:"原图",tags:[]},filename:"source.png",
    mime:"image/png",size:png.length,createdAt:"2026-12-01T00:00:00Z",deletedAt:null,files:[png.toString("base64"),jpg.toString("base64")]};
  const text=JSON.stringify(data),sum=value=>createHash("sha256").update(value).digest("base64"),checksum=sum(text),wrong=sum("wrong");
  const status=await (await call("/api/library/backup",a,"POST",{action:"status",batch})).json();
  assert.equal(status.recordEncoding,"raw-record-v1");
  const raw=(body,hash=checksum,opts={})=>worker.fetch(new Request(origin+"/api/library/backup?format=raw-record-v1",{
    method:"POST",headers:{origin,cookie:a,"X-Atlas-Backup-Batch":batch,"X-Atlas-Backup-SHA256":hash,...opts},body
  }),env,{});
  const prior=driveWrites;
  assert.equal((await raw(text,wrong)).status,400);
  assert.equal((await raw(text,checksum,{origin:"https://other.local"})).status,403);
  assert.equal((await raw(text,checksum,{"X-Atlas-Owner":"different-owner"})).status,401);
  assert.equal((await raw(text,checksum,{"Content-Length":String(32*1024*1024+1)})).status,413);
  assert.equal((await call("/api/library/backup",a,"POST",{action:"record",batch,verifiedRawDigest:wrong,record:{data,checksum:wrong}})).status,400);
  assert.equal(driveWrites,prior);
  assert.equal((await raw(text)).status,200);
  const storedWrites=driveWrites;assert(storedWrites>prior);
  assert.equal((await raw(text)).status,200);
  assert.equal((await call("/api/library/backup",a,"POST",{action:"record",batch,record:{data,checksum}})).status,200);
  assert.equal(driveWrites,storedWrites);
  assert.equal((await (await call("/api/library/backup",a,"POST",{action:"finish",batch,count:1})).json()).imported,1);
  console.log("Baidu primary drive smoke passed: multipart, rollback/retry, three renditions, ownership, reconnect, recycle and permanent deletion.");
} finally { globalThis.fetch=nativeFetch;AbortSignal.timeout=nativeTimeout;sql.close(); }
