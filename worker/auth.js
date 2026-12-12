
const LEGACY_OWNER="d1bb8e6c-e86f-403b-8267-53bd994c2aba";
const enc=new TextEncoder(), now=()=>Date.now();
const token=()=>encode64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const hash=async s=>encode64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));
function equal(a,b){if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
function password(p){if(typeof p!=="string"||p.length<12||p.length>128)throw new HttpError(400,"密码须为12至128个字符");return p}
function emailAddress(e){if(typeof e!=="string"||e.length>200||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))throw new HttpError(400,"请输入有效邮箱");return e.trim().toLowerCase()}
async function passwordHash(env,p,salt){
 if(!env.AI_CONFIG_KEY)throw new HttpError(503,"账号安全服务尚未配置");
 const pepper=await crypto.subtle.importKey("raw",decode64(env.AI_CONFIG_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const secret=await crypto.subtle.sign("HMAC",pepper,enc.encode("atlas-password-v1:"+p));
 const key=await crypto.subtle.importKey("raw",secret,"PBKDF2",false,["deriveBits"]);
 return encode64(new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode(salt),iterations:100000,hash:"SHA-256"},key,256)));
}
const publicUser=u=>({id:u.id,email:u.email,name:u.name,});
const cookieValue=r=>r.headers.get("cookie")?.match(/(?:^|;\s*)__Host-atlas=([A-Za-z0-9_-]+)/)?.[1];
// Only isolated test fixtures opt into open registration. The public entry point forces private access.
const requiresInvite=env=>env.TEST_OPEN_SIGNUP!==true;
const accessJoin=" JOIN atlas_access a ON a.user_id=u.id AND a.email=u.email AND a.accepted_at IS NOT NULL AND a.revoked_at IS NULL ";
function authorizedAccount(env,email){
 return query(env,"SELECT u.* FROM atlas_users u"+(requiresInvite(env)?accessJoin:" ")+"WHERE u.email=? AND u.disabled=0",email).first();
}

const validInvite="invite_hash=? AND expires_at>? AND revoked_at IS NULL AND user_id IS NULL AND is_owner=0";
const invalidInvite=()=>new HttpError(403,"邀请码无效、已使用或已过期，请联系站主。");
const revokedInviteRetentionMs=7*86400000;
// Paused members also have revoked_at. Only unclaimed invitations are disposable.
const revokedInviteDue="is_owner=0 AND user_id IS NULL AND accepted_at IS NULL AND email IS NULL AND revoked_at IS NOT NULL AND revoked_at<=?";
async function purgeRevokedInvitations(controller,env){
 await query(env,"DELETE FROM atlas_access WHERE "+revokedInviteDue,controller.scheduledTime-revokedInviteRetentionMs).run();
}
const invitationMailReady=env=>!!(env.RESEND_API_KEY?.trim()&&env.INVITE_EMAIL_FROM?.trim());
const emailChallenge=error=>json({error,code:"EMAIL_VERIFICATION_REQUIRED"},403);
const emailProof=(code,email,pin)=>hash("atlas-invite-email-v1:"+code+":"+email+":"+pin);

async function sendInviteProof(env,digest,code,email){
 if(!invitationMailReady(env))throw new HttpError(503,"邮件验证暂不可用，请联系站主");
 const ts=now();
 let number;
 do{number=crypto.getRandomValues(new Uint32Array(1))[0]}while(number>=4294000000);
 const pin=String(number%1000000).padStart(6,"0");
 // Bind the short proof to the secret invitation itself. Never store or return the digits.
 const proof=await emailProof(code,email,pin);
 const sent=await query(env,"UPDATE atlas_access SET otp_hash=?,otp_expires_at=?,otp_sent_at=?,otp_attempts=0 WHERE "+validInvite+" AND target_email=? AND (otp_sent_at IS NULL OR otp_sent_at<=?)",
  proof,ts+600000,ts,digest,ts,email,ts-60000).run();
 if(!sent.meta.changes)return emailChallenge("请查看刚才收到的验证码，发送间隔为 60 秒。");
 try{
  const response=await fetch("https://api.resend.com/emails",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
   headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},
   body:JSON.stringify({from:env.INVITE_EMAIL_FROM,to:[email],subject:"拾光图鉴注册验证码",
    text:"你的注册验证码为 "+pin+"，10 分钟内有效。请勿转发。若非本人操作，请忽略此邮件。"})
  });
  if(!response.ok)throw new Error("mail");
 }catch{
  await query(env,"UPDATE atlas_access SET otp_hash=NULL,otp_expires_at=NULL WHERE invite_hash=? AND otp_hash=? AND otp_sent_at=?",digest,proof,ts).run();
  throw new HttpError(503,"邮件发送失败，请在 60 秒后重试或联系站主");
 }
 return emailChallenge("验证码已发送到你的邮箱，10 分钟内有效。");
}

async function acceptInvitation(request,env,b,email){
 const code=typeof b.inviteCode==="string"?b.inviteCode.trim():"";
 if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw invalidInvite();
 const digest=await hash("atlas-invite-v1:"+code);
 const invite=await query(env,"SELECT id,target_email,otp_hash,otp_sent_at FROM atlas_access WHERE "+validInvite,digest,now()).first();
 if(!invite||invite.target_email!==null&&invite.target_email!==email)throw invalidInvite();
 if(await query(env,"SELECT id FROM atlas_users WHERE email=?",email).first())throw new HttpError(409,"该邮箱已注册，邀请码未使用");
 const name=clean(b.name||email.split("@")[0]),secret=password(b.password);
 let proof=null;
 if(invite.target_email!==null){
  const pin=typeof b.emailCode==="string"?b.emailCode.trim():"";
  if(!pin){
   if(!invite.otp_hash&&invite.otp_sent_at&&invite.otp_sent_at>now()-60000)throw new HttpError(429,"请在上次申请 60 秒后重新发送验证码");
   return sendInviteProof(env,digest,code,email);
  }
  if(!/^\d{6}$/.test(pin))return emailChallenge("请填写邮件中的 6 位验证码。");
  // Reserve one attempt atomically, including when two requests arrive at the same time.
  const ts=now();
  const challenge=await query(env,"UPDATE atlas_access SET otp_attempts=otp_attempts+1 WHERE "+validInvite+" AND target_email=? AND otp_hash IS NOT NULL AND otp_expires_at>? AND otp_attempts<5 RETURNING otp_hash,otp_attempts",
   digest,ts,email,ts).first();
  if(!challenge)throw new HttpError(400,"验证码已失效，请重新提交注册以获取新验证码");
  proof=await emailProof(code,email,pin);
  if(!equal(proof,challenge.otp_hash)){
   if(challenge.otp_attempts>=5)throw new HttpError(429,"验证码尝试次数过多，请稍后重新提交注册");
   return emailChallenge("验证码不正确，请重新输入。");
  }
 }
 const id=crypto.randomUUID(),salt=token(),recovery=token();
 const passwordDigest=await passwordHash(env,secret,salt),recoveryDigest=await hash(recovery);
 const ts=now();
 // Recheck the same invitation and proof inside the transaction, including expiry and resends.
 const redeemable=validInvite+" AND (target_email IS NULL OR (target_email=? AND otp_hash=? AND otp_expires_at>?))";
 const results=await getDb(env).batch([
  query(env,"INSERT INTO atlas_users (id,email,name,password_hash,salt,recovery_hash,created_at) SELECT ?,?,?,?,?,?,? FROM atlas_access WHERE "+redeemable+" AND NOT EXISTS(SELECT 1 FROM atlas_users WHERE email=?)",
   id,email,name,passwordDigest,salt,recoveryDigest,new Date(ts).toISOString(),digest,ts,email,proof,ts,email),
  query(env,"UPDATE atlas_access SET invite_hash=NULL,user_id=?,email=?,accepted_at=?,otp_hash=NULL,otp_sent_at=NULL,otp_expires_at=NULL,otp_attempts=0 WHERE "+validInvite+" AND EXISTS(SELECT 1 FROM atlas_users WHERE id=? AND email=?)",
   id,email,ts,digest,ts,id,email)
 ]);
 if(results[0].meta.changes!==1||results[1].meta.changes!==1)throw invalidInvite();
 return sessionResponse(request,env,{id,name,email},{recoveryCode:recovery},b.remember===true,"register",b.deviceId);
}

async function invitationsApi(request,env,user){
 if(user.can_invite!==1)throw new HttpError(403,"仅站主可以管理邀请");
 const ts=now();
 if(request.method==="GET"){
  const rows=await query(env,"SELECT id,email,user_id,issued_at,accepted_at,expires_at,revoked_at,note,target_email FROM atlas_access WHERE is_owner=0 AND NOT ("+revokedInviteDue+") ORDER BY issued_at DESC,id",ts-revokedInviteRetentionMs).all();
  return json({emailBindingAvailable:invitationMailReady(env),invitations:rows.results.map(row=>({
   id:row.id,email:row.email,createdAt:row.issued_at,acceptedAt:row.accepted_at,expiresAt:row.expires_at,
   note:row.note||"",targetEmail:row.target_email,
   status:row.user_id?(row.revoked_at===null?"active":"paused"):row.revoked_at!==null?"revoked":row.expires_at<=ts?"expired":"pending"
  }))});
 }
 if(request.method!=="POST")throw new HttpError(405,"请求方式无效");
 await requireRecent(env,user);
 const body=await request.json();
 if(body?.action==="create"){
  const {days=7,count=1,note="",targetEmail=""}=body;
  if(![1,3,7].includes(days))throw new HttpError(400,"请选择 1、3 或 7 天");
  if(!Number.isInteger(count)||count<1||count>10)throw new HttpError(400,"每次可生成 1 至 10 个邀请码");
  if(typeof note!=="string"||note.length>60||/[\x00-\x1f]/.test(note))throw new HttpError(400,"备注请填写不超过 60 个字符的单行文本");
  if(typeof targetEmail!=="string"||/[,;<>"\\]/.test(targetEmail))throw new HttpError(400,"请输入一个有效邮箱");
  const target=targetEmail.trim()?emailAddress(targetEmail.trim()):null;
  if(target){
   if(count!==1)throw new HttpError(400,"指定邮箱时只能生成一个邀请码");
   if(!invitationMailReady(env))throw new HttpError(503,"未配置邮件验证服务，暂时无法指定邮箱");
   if(await query(env,"SELECT id FROM atlas_users WHERE email=?",target).first())throw new HttpError(409,"该邮箱已注册");
  }
  const expiresAt=ts+days*86400000;
  const codes=Array.from({length:count},()=>({id:crypto.randomUUID(),code:token(),expiresAt}));
  const writes=await Promise.all(codes.map(async item=>query(env,"INSERT INTO atlas_access (id,invite_hash,issued_at,expires_at,note,target_email) VALUES (?,?,?,?,?,?)",
   item.id,await hash("atlas-invite-v1:"+item.code),ts,expiresAt,note.trim()||null,target)));
  await getDb(env).batch(writes);
  await logSecurity(env,user.id,"invite_create",request);
  return json(count===1?{...codes[0],codes}:{codes},201);
 }
 const {action,id}=body||{};
 if(typeof id!=="string"||!id||id.length>64)throw new HttpError(400,"请选择一条邀请");
 let result;
 if(action==="revoke"){
  result=await query(env,"UPDATE atlas_access SET invite_hash=NULL,revoked_at=?,otp_hash=NULL,otp_expires_at=NULL,otp_sent_at=NULL,otp_attempts=0 WHERE id=? AND is_owner=0 AND user_id IS NULL AND revoked_at IS NULL",ts,id).run();
 }else if(action==="pause"){
  [result]=await getDb(env).batch([
   query(env,"UPDATE atlas_access SET revoked_at=? WHERE id=? AND is_owner=0 AND user_id IS NOT NULL AND revoked_at IS NULL",ts,id),
   query(env,"DELETE FROM atlas_sessions WHERE user_id=(SELECT user_id FROM atlas_access WHERE id=? AND is_owner=0 AND revoked_at IS NOT NULL)",id)
  ]);
 }else if(action==="resume"){
  result=await query(env,"UPDATE atlas_access SET revoked_at=NULL WHERE id=? AND is_owner=0 AND user_id IS NOT NULL AND revoked_at IS NOT NULL",id).run();
 }else throw new HttpError(400,"未知的邀请操作");
 if(!result.meta.changes)throw new HttpError(409,"邀请状态已变化，请刷新列表");
 await logSecurity(env,user.id,"invite_"+action,request);
 return json({ok:true});
}

const DAY_MS=86400000, SECURITY_PERIOD=30*DAY_MS, AUTH_WINDOW=10*60000;
const sessionReference=h=>hash("atlas-session-ref:"+h);
function deviceSummary(agent){
 const os=/iPhone|iPad|iPod/i.test(agent)?"iOS":/Android/i.test(agent)?"Android":/Windows/i.test(agent)?"Windows":/Macintosh|Mac OS/i.test(agent)?"macOS":/Linux/i.test(agent)?"Linux":"未知系统";
 const desktop=/Electron\/|material-gallery\//i.test(agent);
 const client=desktop?"桌面端":"网页端";
 const app=desktop?"拾光图鉴":/Edg[A-Za-z]*\//.test(agent)?"Edge":/Firefox|FxiOS/.test(agent)?"Firefox":/Chrome|CriOS/.test(agent)?"Chrome":/Safari/.test(agent)?"Safari":"浏览器";
 return {os,client,device:os+" · "+app};
}
async function logSecurity(env,userId,kind,request,key=null){
 // Deliberately exclude raw agents, addresses, form contents and asset identifiers.
 const ts=now(),{device}=deviceSummary(request.headers.get("user-agent")||"");
 await getDb(env).batch([
  query(env,"INSERT INTO atlas_security_events(user_id,kind,at,device,device_key) VALUES (?,?,?,?,?)",userId,kind,ts,device,key),
  query(env,"DELETE FROM atlas_security_events WHERE at<?",ts-SECURITY_PERIOD)
 ]);
}
async function requireRecent(env,user){
 const ts=now();
 if(user.verified_at>ts-AUTH_WINDOW&&user.verified_at<=ts)return;
 throw Object.assign(new HttpError(428,"请先确认当前密码"),{code:"REAUTH_REQUIRED"});
}
async function sessionUser(request,env){
 const t=cookieValue(request);if(!t)return null;
 const restricted=requiresInvite(env),ts=now();
 const row=await query(env,"SELECT u.*,s.hash AS session_hash,s.verified_at,s.persistent,s.device_key,s.last_seen_at,s.created_at AS session_started,"+(restricted?"a.is_owner":"0")+" AS can_invite FROM atlas_sessions s JOIN atlas_users u ON s.user_id=u.id"+(restricted?accessJoin:" ")+"WHERE s.hash=? AND s.expires_at>? AND u.disabled=0",await hash(t),ts).first();
 // A heartbeat must never extend the absolute expiry.
 if(row&&(!row.last_seen_at||row.last_seen_at<ts-300000)){
  await query(env,"UPDATE atlas_sessions SET last_seen_at=? WHERE hash=? AND (last_seen_at IS NULL OR last_seen_at<?)",ts,row.session_hash,ts-300000).run();
 }
 return row;
}
async function sessionResponse(request,env,u,extra={},remember=false,kind="login",deviceId=""){
 const t=token(),h=await hash(t),ts=now(),date=new Date(ts).toISOString(),restricted=requiresInvite(env);
 const agent=(request.headers.get("user-agent")||"浏览器").slice(0,300);
 const hint=typeof deviceId==="string"&&/^[a-f0-9-]{36}$/i.test(deviceId)?deviceId:agent;
 const key=u.device_key||await hash("atlas-device:"+u.id+":"+hint);
 const known=kind==="login"&&await query(env,"SELECT 1 FROM atlas_security_events WHERE user_id=? AND device_key=? AND at>=? LIMIT 1",u.id,key,ts-SECURITY_PERIOD).first();
 const verified=kind==="register"||kind==="password"?ts:null;
 const placeholders="?,?,?,?,?,?,?,?,?";
 const grant=restricted?"SELECT "+placeholders+" FROM atlas_users u"+accessJoin+"WHERE u.id=? AND u.disabled=0":"VALUES ("+placeholders+")";
 const result=await query(env,"INSERT INTO atlas_sessions (hash,user_id,created_at,expires_at,agent,persistent,last_seen_at,verified_at,device_key) "+grant,
  h,u.id,date,ts+(remember?14*DAY_MS:12*3600000),agent,remember?1:0,ts,verified,key,...(restricted?[u.id]:[])).run();
 if(restricted&&!result.meta.changes)throw new HttpError(403,"账号已停用，请联系站主");
 const newDevice=kind==="login"&&!known;
 await logSecurity(env,u.id,newDevice?"new_device":kind,request,key);
 const res=json({user:publicUser(u),sessionId:await sessionReference(h),newDevice,...extra});
 res.headers.set("Set-Cookie","__Host-atlas="+t+"; Path=/; Secure; HttpOnly; SameSite=Lax"+(remember?"; Max-Age=1209600":""));return res;
}
async function securityOverview(env,u){
 const ts=now();
 const rows=await query(env,"SELECT hash,created_at,expires_at,agent,persistent,last_seen_at FROM atlas_sessions WHERE user_id=? AND expires_at>? ORDER BY created_at DESC",u.id,ts).all();
 const history=await query(env,"SELECT kind,at,device FROM atlas_security_events WHERE user_id=? AND at>=? ORDER BY at DESC,id DESC LIMIT 100",u.id,ts-SECURITY_PERIOD).all();
 return json({canInvite:u.can_invite===1,events:history.results,sessions:rows.results.map(r=>({
  hash:r.hash,created_at:r.created_at,expires_at:r.expires_at,current:r.hash===u.session_hash,persistent:r.persistent===1,
  lastSeenAt:r.last_seen_at||Date.parse(r.created_at),...deviceSummary(r.agent)
 }))});
}
async function throttle(request,env,email){
 for(const part of ["ip:"+(request.headers.get("cf-connecting-ip")||"unknown"),"account:"+email]){
  const k="auth:"+await hash(part);
  const r=await query(env,"INSERT INTO atlas_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count",k,now()+15*60000,now(),now()).first();
  if(r.count>20)throw new HttpError(429,"尝试次数过多，请15分钟后再试");
 }
}
async function authApi(request,env,url){
 const u=await sessionUser(request,env),path=url.pathname,m=request.method;
 if(path==="/api/auth/me"&&m==="GET"){
  if(requiresInvite(env))return json({user:u?publicUser(u):null,sessionId:u?await sessionReference(u.session_hash):null,ownerSetup:false});
  const legacy=await query(env,"SELECT id FROM atlas_users WHERE id=?",LEGACY_OWNER).first();
  return json({user:u?publicUser(u):null,sessionId:u?await sessionReference(u.session_hash):null,ownerSetup:!legacy&&request.headers.get("oai-authenticated-user-id")===LEGACY_OWNER});
 }
 if(["/api/auth/login","/api/auth/register","/api/auth/recover"].includes(path)&&m==="POST"){
  const b=await request.json(),email=emailAddress(b.email);await throttle(request,env,email);
  if(path.endsWith("/login")){
   const row=await authorizedAccount(env,email);
   const v=await passwordHash(env,typeof b.password==="string"?b.password:"",row?.salt||"invalid-account-dummy");
   if(!row||row.disabled||!equal(v,row.password_hash))throw new HttpError(401,"邮箱或密码不正确");
   return sessionResponse(request,env,row,{},b.remember===true,"login",b.deviceId);
  }
  if(path.endsWith("/recover")){
   const row=await authorizedAccount(env,email);
   if(!row||row.disabled||!equal(await hash(String(b.recoveryCode||"")),row.recovery_hash))throw new HttpError(401,"恢复信息不正确");
   const salt=token(),recovery=token();
   const changed=await query(env,"UPDATE atlas_users SET password_hash=?,salt=?,recovery_hash=? WHERE id=? AND recovery_hash=? RETURNING id",await passwordHash(env,password(b.password),salt),salt,await hash(recovery),row.id,row.recovery_hash).first();if(!changed)throw new HttpError(401,"恢复代码已失效");await query(env,"DELETE FROM atlas_sessions WHERE user_id=?",row.id).run();
   return sessionResponse(request,env,row,{recoveryCode:recovery},b.remember===true,"recover",b.deviceId);
  }
  if(requiresInvite(env))return acceptInvitation(request,env,b,email);
  const legacy=await query(env,"SELECT id FROM atlas_users WHERE id=?",LEGACY_OWNER).first();
  const setup=!legacy&&request.headers.get("oai-authenticated-user-id")===LEGACY_OWNER;
  const salt=token(),recovery=token(),id=setup?LEGACY_OWNER:crypto.randomUUID(),name=clean(b.name||email.split("@")[0]);
  try{await query(env,"INSERT INTO atlas_users (id,email,name,password_hash,salt,recovery_hash,created_at) VALUES (?,?,?,?,?,?,?)",id,email,name,await passwordHash(env,password(b.password),salt),salt,await hash(recovery),new Date().toISOString()).run()}catch{throw new HttpError(409,"此邮箱已注册")}
  const row=await query(env,"SELECT * FROM atlas_users WHERE id=?",id).first();
  return sessionResponse(request,env,row,{recoveryCode:recovery},b.remember===true,"register",b.deviceId);
 }
 if(!u)throw new HttpError(401,"请登录拾光图鉴");
 if(path==="/api/auth/verify"&&m==="GET"){await requireRecent(env,u);return json({ok:true})}
 if(path==="/api/auth/verify"&&m==="POST"){
  const b=await request.json();
  if(b.sessionId&&b.sessionId!==await sessionReference(u.session_hash))throw Object.assign(new HttpError(409,"登录设备已切换"),{code:"SESSION_CHANGED"});
  await throttle(request,env,u.email);
  if(!equal(await passwordHash(env,password(b.password),u.salt),u.password_hash))throw new HttpError(403,"当前密码不正确");
  const ts=now();
  const changed=await query(env,"UPDATE atlas_sessions SET verified_at=? WHERE hash=? AND user_id=? AND expires_at>? RETURNING hash",ts,u.session_hash,u.id,ts).first();
  if(!changed)throw new HttpError(401,"登录已失效，请重新登录");
  return json({ok:true,verifiedUntil:ts+AUTH_WINDOW});
 }
 if(path==="/api/auth/security-notice"&&m==="GET"){
  const since=Math.max(now()-SECURITY_PERIOD,Date.parse(u.session_started)||0);
  const row=await query(env,"SELECT at,device FROM atlas_security_events WHERE user_id=? AND kind='new_device' AND at>? AND device_key<>? ORDER BY at DESC LIMIT 1",u.id,since,u.device_key||"").first();
  return json({notice:row||null});
 }
 if(path==="/api/auth/logout"&&m==="POST"){
  const b=request.body?await request.json():{};
  if(b.sessionId&&b.sessionId!==await sessionReference(u.session_hash))throw Object.assign(new HttpError(409,"登录设备已切换"),{code:"SESSION_CHANGED"});
  await query(env,"DELETE FROM atlas_sessions WHERE hash=?",u.session_hash).run();
  await logSecurity(env,u.id,"logout",request);
  const r=json({ok:true});r.headers.set("Clear-Site-Data",'"cache"');r.headers.set("Set-Cookie","__Host-atlas=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");return r;
 }
 if(path==="/api/auth/sessions"&&m==="GET")return securityOverview(env,u);
 if(path==="/api/auth/sessions"&&m==="DELETE"){
  const b=await request.json();
  if(b.sessionId&&b.sessionId!==await sessionReference(u.session_hash))throw Object.assign(new HttpError(409,"登录设备已切换"),{code:"SESSION_CHANGED"});
  if(typeof b.hash!=="string"||!b.hash)throw new HttpError(400,"请选择设备");
  const result=await query(env,"DELETE FROM atlas_sessions WHERE user_id=? AND hash<>? AND (?='all' OR hash=?)",u.id,u.session_hash,b.hash,b.hash).run();
  if(result.meta?.changes)await logSecurity(env,u.id,"revoke_sessions",request);
  return json({ok:true});
 }
 if(path==="/api/auth/password"&&m==="PUT"){
  const b=await request.json();
  if(b.sessionId&&b.sessionId!==await sessionReference(u.session_hash))throw Object.assign(new HttpError(409,"登录设备已切换"),{code:"SESSION_CHANGED"});
  await throttle(request,env,u.email);
  if(!equal(await passwordHash(env,String(b.oldPassword||""),u.salt),u.password_hash))throw new HttpError(401,"当前密码不正确");
  const salt=token();
  const changed=await query(env,"UPDATE atlas_users SET password_hash=?,salt=? WHERE id=? AND password_hash=? RETURNING id",await passwordHash(env,password(b.password),salt),salt,u.id,u.password_hash).first();if(!changed)throw new HttpError(409,"密码已变化，请重新登录");await query(env,"DELETE FROM atlas_sessions WHERE user_id=?",u.id).run();
  return sessionResponse(request,env,u,{},u.persistent===1,"password");
 }
 throw new HttpError(404,"账号接口不存在");
}
