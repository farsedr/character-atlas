import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {JSDOM} from 'jsdom';

// Exercise the HTML and minified scripts actually shipped together, including older layouts.
const worker=fs.readFileSync(process.argv[2] || 'dist/server/index.js','utf8');
const assets=JSON.parse(worker.match(/^const STATIC=(.*);$/m)[1]);
const asset=name=>Buffer.from(assets[name].base64,'base64').toString('utf8');
const owner={id:'owner',name:'Owner',email:'owner@example.test'};
const guest={id:'guest',name:'Guest',email:'guest@example.test'};
const code='invite-only-0123456789abcdef0123456789';
const ids=Object.fromEntries(['pending','expired','revoked','active','paused','new'].map((key,i)=>[key,'1234567'+i+'-abcd-4abc-89ab-123456789abc']));
const reply=(body,status=200)=>({ok:status<400,status,json:async()=>body});

async function exercise(canInvite,test){
 const {window:w}=new JSDOM(asset('/index.html'),{url:'https://atlas.test',runScripts:'outside-only',pretendToBeVisual:true});
 const d=w.document,$=selector=>d.querySelector(selector);
 const click=selector=>{const el=$(selector);assert(el,'Missing '+selector);el.click()};
 async function until(ready,description){
  for(let i=0;i<100;i++){if(ready())return;await delay(10)}
  assert.fail(description+' '+['#authError','#inviteError','#toast'].map(s=>$(s)?.textContent).filter(Boolean).join(' '));
 }
 const requests=[],copies=[],unexpected=[];
 const now=Date.now();
 let createAttempts=0;
 const invitations=['pending','expired','revoked','active','paused'].map(status=>({
  id:ids[status],email:['active','paused'].includes(status)?status+'@example.test':null,status,createdAt:now-100000,
  expiresAt:now+(status==='expired'?-1:1)*60000
 }));
 w.setInterval=()=>0;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copies.push(text)}});
 w.fetch=async(url,opts={})=>{
  const path=new URL(url,w.location.href).pathname,method=opts.method||'GET';
  const body=opts.body?JSON.parse(opts.body):null;
  requests.push({path,method,body});
  if(path==='/api/auth/me')return reply({user:canInvite?owner:null,ownerSetup:false});
  if(path==='/api/auth/register')return reply({user:guest});
  if(path==='/api/library')return reply({roles:[],labels:[],projects:[],recycle:[]});
  if(path==='/api/auth/sessions')return reply({sessions:[],canInvite});
  if(path==='/api/invitations'&&canInvite){
   if(method==='GET')return reply({invitations:structuredClone(invitations)});
   if(method==='POST'&&body.action==='create'){
    if(++createAttempts===1)return reply({error:'请稍后重试'},429);
    const created={id:ids.new,email:null,status:'pending',createdAt:now,expiresAt:now+60000};
    invitations.unshift(created);
    return reply({code,id:created.id,expiresAt:created.expiresAt});
   }
   const row=invitations.find(r=>r.id===body?.id);
   const next={revoke:'revoked',pause:'paused',resume:'active'}[body?.action];
   if(method==='POST'&&row&&next){row.status=next;return reply({ok:true})}
  }
  unexpected.push(method+' '+path);
  return reply({error:'Unexpected request'},400);
 };
 try{
  // The compiled app.js already contains the library and pro tools.
  const scripts=[...d.scripts].map(s=>s.getAttribute('src')).filter(src=>src&&!['/storage.js','/cloud-refresh.js'].includes(src));
  w.eval(scripts.map(asset).join('\n;'));
  await until(()=>!$(canInvite?'#app':'#authScreen').hidden,'startup');
  await test({w,$,click,until,requests,copies,invitations});
  assert.deepEqual(unexpected,[]);
 }finally{w.close()}
}

await exercise(false,async({w,$,click,until,requests})=>{
 const form=$('#authForm'),input=form.elements.inviteCode;
 assert(input,'Missing registration invite code');
 const hidden=()=>{
  assert($('#inviteCodeLabel').hidden);
  assert(input.disabled&&!input.required);
  assert(!new w.FormData(form).has('inviteCode'));
 };
 hidden();
 assert.equal($('[data-auth="register"]').textContent,'账号注册');
 assert($('#authHint').textContent.includes('「账号注册」'));
 click('[data-auth="register"]');
 assert.equal($('#authTitle').textContent,'账号注册');
 assert(!$('#inviteCodeLabel').hidden&&input.required&&!input.disabled);
 assert.equal([...form.querySelectorAll('input')].at(-1),input,'invitation code must be the last registration input');
 input.value=code;
 click('[data-auth="recover"]');hidden();
 click('[data-auth="login"]');hidden();
 click('[data-auth="register"]');assert.equal(input.value,'');
 for(const [name,value] of Object.entries({name:guest.name,email:guest.email,password:'fixture-password-123',confirmPassword:'fixture-password-123'}))form.elements[name].value=value;
 assert(!form.checkValidity(),'registration must require an invitation');
 input.value='   ';click('#authSubmit');await delay(0);
 assert(!requests.some(r=>r.path==='/api/auth/register'),'blank invitation blocked');
 input.value=' '+code+' ';
 click('#authSubmit');
 await until(()=>!$('#app').hidden,'registration');
 const registrations=requests.filter(r=>r.path==='/api/auth/register');
 assert.equal(registrations.length,1);
 assert.equal(registrations[0].method,'POST');
 assert.equal(registrations[0].body.inviteCode,code);
 assert.equal(registrations[0].body.email,guest.email);
 click('#accountButton');
 await until(()=>$('#passwordForm'),'guest account settings');
 assert(!$('#manageInvites')&&!$('#invitePanel'));
 assert(!requests.some(r=>r.path==='/api/invitations'));
});

await exercise(true,async({w,$,click,until,requests,copies,invitations})=>{
 const mutations=()=>requests.filter(r=>r.path==='/api/invitations'&&r.method==='POST').map(r=>r.body);
 const action=(name,id)=>'#inviteList [data-invite-action="'+name+'"][data-invite-id="'+id+'"]';
 const panel=async()=>{
  await until(()=>$('#manageInvites'),'owner invitation entry');
  click('#manageInvites');
  await until(()=>$('#invitePanel')&&$('#inviteList')?.textContent.includes('active@example.test'),'owner invitation list');
 };
 click('#accountButton');await panel();
 const list=$('#inviteList');
 for(const row of invitations)assert(list.textContent.includes(row.email||row.id.slice(0,8)),row.status);
 assert(!list.textContent.includes('null'));
 assert.equal(list.querySelectorAll('[data-invite-action]').length,3);
 assert($(action('revoke',ids.pending))&&$(action('pause',ids.active))&&$(action('resume',ids.paused)));
 assert(!$('#inviteForm [name=email]'),'invite creation needs no recipient address');
 click('#createInvite');
 await until(()=>$('#inviteError').textContent.includes('请稍后重试'),'create rejection');
 assert(!$('#createInvite').disabled);
 click('#createInvite');
 await until(()=>$('#issuedInviteCode')?.value===code&&$(action('revoke',ids.new)),'issued code and list refresh');
 assert.deepEqual(mutations(),[{action:'create'},{action:'create'}]);
 assert(!$('#inviteResult').hidden);
 assert(!$('#inviteList').textContent.includes(code));
 click('#copyInvite');await until(()=>copies.length===1,'copy code');
 assert.equal(copies[0],code);
 click('#copyInvitationText');await until(()=>copies.length===2,'copy invitation message');
 assert(copies[1].includes(code)&&copies[1].includes('「账号注册」'));
 assert.deepEqual(copies[1].match(/https?:\/\/\S+/g),[w.location.origin+'/'],'keep invite code out of links');
 assert(!JSON.stringify([w.localStorage,w.sessionStorage]).includes(code));
 invitations.find(row=>row.id===ids.new).status='expired';
 click('#refreshInvites');
 await until(()=>$('#inviteResult').hidden&&!$('#issuedInviteCode').value,'clear expired invitation code');
 click('#inviteBack');await panel();
 assert(!$('#issuedInviteCode')?.value,'the code must not be shown again');
 w.confirm=()=>false;
 click(action('pause',ids.active));await delay(0);
 assert.equal(mutations().length,2,'cancelled pause');
 w.confirm=()=>true;
 for(const [name,id,next] of [['pause',ids.active,'resume'],['resume',ids.active,'pause'],['revoke',ids.pending,null]]){
  const before=mutations().length;
  click(action(name,id));
  await until(()=>mutations().length>before&&!$(action(name,id))&&(!next||$(action(next,id))),name+' list update');
  assert.deepEqual(mutations().slice(before),[{action:name,id}]);
 }
});

console.log('PASS: invite-only registration, guest isolation, owner creation and copy, error recovery, one-time display, pause, resume and revoke.');
