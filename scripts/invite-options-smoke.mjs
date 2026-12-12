import assert from "node:assert/strict";
import fs from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {pathToFileURL} from "node:url";

const {default:worker}=await import(process.argv[2]?pathToFileURL(process.argv[2]).href:"../dist/server/index.js");
const db=new DatabaseSync(":memory:");
const migrations=new URL("../drizzle/",import.meta.url);
for(const file of fs.readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort()){
 db.exec(fs.readFileSync(new URL(file,migrations),"utf8"));
}
const DB={
 prepare(sql){
  const statement=db.prepare(sql);
  let args=[];
  return {
   bind(...values){args=values;return this},
   first(){return statement.get(...args)||null},
   all(){return {results:statement.all(...args)}},
   run(){return {success:true,meta:{changes:Number(statement.run(...args).changes)}}}
  };
 },
 batch(items){
  db.exec("BEGIN");
  try{const rows=items.map(item=>item.run());db.exec("COMMIT");return rows}
  catch(e){db.exec("ROLLBACK");throw e}
 }
};
const env={DB,TEST_OPEN_SIGNUP:true,AI_CONFIG_KEY:Buffer.alloc(32,5).toString("base64"),BAIDU_PRIMARY:true};
const password="fixture-not-for-real-use",origin="https://options.example.test",targetEmail="recipient@example.test";
const send=async(path,body,cookie="")=>{
 const response=await worker.fetch(new Request(origin+path,{
  method:body?"POST":"GET",body:JSON.stringify(body),
  headers:{origin,cookie,"Content-Type":"application/json","CF-Connecting-IP":"192.0.2.20"}
 }),env,{waitUntil(){}});
 return {status:response.status,cookie:response.headers.get("Set-Cookie")?.split(";")[0],data:await response.json()};
};
const outbound=[],realFetch=globalThis.fetch;
let delivery=true;
globalThis.fetch=async (url,init)=>{
 assert.equal(url,"https://api.resend.com/emails");
 assert.equal(init.headers.Authorization,"Bearer mock");
 outbound.push(JSON.parse(init.body));
 return new Response("{}",{status:delivery?200:503});
};
try{
 const owner=await send("/api/auth/register",{password,email:"owner@example.test",name:"Owner"});
 env.TEST_OPEN_SIGNUP=false;
 assert.equal(owner.status,200);
 db.prepare("INSERT INTO atlas_access (id,email,user_id,is_owner,issued_at,accepted_at) VALUES ('owner',?,?,1,?,?)")
  .run(owner.data.user.email,owner.data.user.id,Date.now(),Date.now());
 const invitations=body=>send("/api/invitations",body,owner.cookie);
 const issue=opts=>invitations({action:"create",...opts});
 assert.equal((await send("/api/auth/verify",{password},owner.cookie)).status,200);
 assert.equal((await invitations()).data.emailBindingAvailable,false);
 assert.equal((await issue({targetEmail})).status,503);
 for(const opts of [{count:11},{count:0},{count:1.5},{days:0},{days:2},{note:"z".repeat(61)}]){
  assert.equal((await issue(opts)).status,400);
 }
 const batch=await issue({count:10,days:1,note:"示例备注"});
 assert.equal(batch.status,201);
 assert.equal(batch.data.codes.length,10);
 assert.equal(new Set(batch.data.codes.map(item=>item.code)).size,10);
 const list=(await invitations()).data.invitations;
 assert.equal(list.length,10);
 for(const entry of list){
  assert.equal(entry.note,"示例备注");
  assert.equal(entry.expiresAt-entry.createdAt,86400000);
  assert.equal(entry.status,"pending");
 }
 env.RESEND_API_KEY="mock";env.INVITE_EMAIL_FROM="noreply@example.test";
 assert.equal((await invitations()).data.emailBindingAvailable,true);
 assert.equal((await issue({targetEmail,count:2})).status,400);
 const bound=await issue({targetEmail:targetEmail.toUpperCase(),days:3,note:"定向"});
 assert.equal(bound.status,201);
 const {code,id}=bound.data;
 const entry=async()=> (await invitations()).data.invitations.find(item=>item.id===id);
 const pending=await entry();
 assert.equal(pending.targetEmail,targetEmail);
 assert.equal(pending.expiresAt-pending.createdAt,3*86400000);
 const register=(pin,email=targetEmail)=>send("/api/auth/register",{password,email,inviteCode:code,emailCode:pin,name:"Member"});
 assert.equal((await register(undefined,"other@example.test")).status,403);
 assert.equal(outbound.length,0);
 const challenge=await register();
 assert.equal(challenge.data.code,"EMAIL_VERIFICATION_REQUIRED");
 assert.equal(outbound.length,1);
 assert.deepEqual(outbound[0].to,[targetEmail]);
 assert(!outbound[0].text.includes(code));
 const pin=message=>message.text.match(/\b\d{6}\b/)[0];
 const first=pin(outbound[0]);
 assert(!JSON.stringify(challenge).includes(first));
 assert.equal((await register()).data.code,"EMAIL_VERIFICATION_REQUIRED");
 assert.equal(outbound.length,1);
 const wrong=first==="000000"?"111111":"000000";
 for(let i=0;i<4;i++)assert.equal((await register(wrong)).data.code,"EMAIL_VERIFICATION_REQUIRED");
 assert.equal((await register(wrong)).status,429);
 assert.equal((await register(first)).status,400);
 const expireCooldown=()=>db.prepare("UPDATE atlas_access SET otp_sent_at=0 WHERE id=?").run(id);
 expireCooldown();
 delivery=false;
 assert.equal((await register()).status,503);
 assert.equal((await register()).status,429);
 expireCooldown();
 delivery=true;
 assert.equal((await register()).data.code,"EMAIL_VERIFICATION_REQUIRED");
 db.prepare("UPDATE atlas_access SET otp_expires_at=0 WHERE id=?").run(id);
 assert.equal((await register(pin(outbound.at(-1)))).status,400);
 expireCooldown();
 assert.equal((await register()).data.code,"EMAIL_VERIFICATION_REQUIRED");
 const latest=pin(outbound.at(-1));
 assert.equal((await register(latest)).status,200);
 const accepted=await entry();
 assert.equal(accepted.email,targetEmail);
 assert(accepted.acceptedAt);
 assert.equal(accepted.status,"active");
 assert(!("otp_hash" in accepted));
 const stored=db.prepare("SELECT invite_hash,otp_hash FROM atlas_access WHERE id=?").get(id);
 assert.equal(stored.invite_hash,null);
 assert.equal(stored.otp_hash,null);
 assert.equal((await register(latest)).status,403);
 assert.equal(outbound.length,4);
 console.log("PASS: invitation batch limits, expiry choices, owner notes, mock email proof, cooldown, attempt cap, delivery failure, expiry and single use.");
}finally{
 globalThis.fetch=realFetch;
 db.close();
}
