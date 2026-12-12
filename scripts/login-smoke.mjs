import fs from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {JSDOM} from 'jsdom';

const assets=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8').match(/^const STATIC=(.*);$/m)[1]):null;
const read=name=>assets?Buffer.from(assets['/'+name].base64,'base64').toString():fs.readFileSync('public/'+name,'utf8');
function fixture(){
 const dom=new JSDOM(read('index.html'),{url:'https://local.test',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,$=s=>w.document.querySelector(s);
 w.setInterval=()=>0;
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event("close"))};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 const scripts=assets?[...w.document.scripts].map(s=>s.getAttribute('src')?.slice(1)).filter(s=>s&&!['storage.js','cloud-refresh.js'].includes(s)):['data.js','tag-groups.js','app.js','library-tools.js','pro-tools.js'];
 function load(extra=''){w.eval(scripts.map(read).join('\n;')+'\n;'+extra)}
 return {w,$,load};
}
const reply=(body,status=200)=>({ok:status<400,status,json:async()=>body});
const user={id:'fixture',name:'Fixture',email:'fixture@example.test'},password='fixture-password-123';
const library={roles:[],collections:[],drafts:[],labels:[],projects:[],recycle:[]};

const {w,$,load}=fixture();
let rotate,entered=0,credentialCalls=0;
w.setInterval=(fn,ms)=>{if(ms===20000)rotate=fn;return 0};
w.requestAnimationFrame=fn=>fn();
w.matchMedia=()=>({matches:false});
w.Image=class{set src(value){this.onload?.()}};
const requests=[];
w.fetch=async(path,opts={})=>{
 if(path==='/api/auth/me')return reply({user:null,ownerSetup:false});
 if(path.startsWith('/api/library?')){entered++;return reply(library)}
 if(path==='/api/auth/security-notice')return reply({notice:null});
 if(path==='/api/auth/logout')return reply({ok:true});
 const body=JSON.parse(opts.body);
 requests.push({path,body});
 if(path==='/api/auth/register'&&body.emailCode!=='123456')return reply({code:'EMAIL_VERIFICATION_REQUIRED',error:'请检查邮箱'},403);
 return reply({user,sessionId:'temporary-session'});
};
w.PasswordCredential=class{constructor(){credentialCalls++}};
Object.defineProperty(w.navigator,'credentials',{value:{get:async()=>{credentialCalls++;return {id:user.email,password}},store:async()=>credentialCalls++}});
w.localStorage.setItem('atlas-login-preference',JSON.stringify({email:user.email}));
let erased=0;
w.indexedDB={deleteDatabase(name){if(name==='atlas-login-vault')erased++}};
let codePrompts=0;
try{
 load();
 await delay(15);
 const form=$('#authForm'),keep=$('#rememberPassword');
 assert.equal(entered,0);assert.equal($('#authScreen').hidden,false);assert.equal($('#app').hidden,true);
 assert.equal(form.elements.password.value,'');assert.equal(form.elements.email.value,'');assert.equal(erased,1);
 assert.equal(w.localStorage.getItem('atlas-login-preference'),null);
 assert.equal(keep.getAttribute('aria-pressed'),'true');assert.match(keep.textContent,/保持登录/);
 assert.equal($('#rememberRow input'),null);
 const seen=new Set();
 for(let i=0;i<6;i++){
  rotate();
  const image=w.document.querySelectorAll('.scene-image')[1];
  seen.add(image.style.backgroundImage);
  const event=new w.Event('transitionend');
  Object.defineProperty(event,'propertyName',{value:'opacity'});image.dispatchEvent(event);
 }
 assert.equal(seen.size,6);
 async function submit(mode){
  $('[data-auth="'+mode+'"]').click();
  assert(!$('#rememberRow').hidden);
  form.elements.email.value=user.email;
  form.elements.password.value=password;
  form.elements.confirmPassword.value=password;
  if(mode==='register')form.elements.inviteCode.value='a'.repeat(43);
  if(mode==='recover')form.elements.recoveryCode.value='recovery-token';
  await form.onsubmit({currentTarget:form,preventDefault(){}});
 }
 await submit('login');
 assert.equal(entered,1);assert.equal(requests[0].body.remember,true);
 const device=requests[0].body.deviceId;
 assert.match(device,/^[0-9a-f-]{36}$/);assert.equal(w.localStorage.getItem('atlas-device-id'),device);
 await $('#logoutButton').onclick();
 assert.equal($('#app').hidden,true);assert.equal(form.elements.password.value,'');
 keep.click();assert.equal(keep.getAttribute('aria-pressed'),'false');
 const registering=submit('register');
 for(const code of ['654321','123456']){
  await delay(10);
  const proof=$('#securityPrompt form');
  assert(proof&&proof.textContent.includes('请检查邮箱'));
  proof.elements.secret.value=code;proof.requestSubmit();codePrompts++;
 }
 await registering;
 assert.equal(codePrompts,2);
 assert.equal(entered,2);
 assert.deepEqual(requests.slice(1).map(r=>r.body.emailCode),[undefined,'654321','123456']);
 await $('#logoutButton').onclick();
 await submit('recover');
 assert.equal(entered,3);
 assert.equal(requests.at(-1).path,'/api/auth/recover');
 for(const {body} of requests.slice(1)){
  assert.equal(body.remember,false);assert.equal(body.deviceId,device);
 }
 assert.equal(credentialCalls,0);
 assert(!JSON.stringify(w.localStorage).includes(password));
 assert(!JSON.stringify(w.localStorage).includes(user.email));
 console.log('PASS: retired password vault, no automatic credentials, explicit 14-day choice, stable device ID, registration email challenge, recovery and scene rotation.');
}finally{w.close()}
