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
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 const scripts=assets?[...w.document.scripts].map(s=>s.getAttribute('src')?.slice(1)).filter(s=>s&&!['storage.js','cloud-refresh.js'].includes(s)):['data.js','tag-groups.js','app.js','library-tools.js','pro-tools.js'];
 function load(extra=''){w.eval(scripts.map(read).join('\n;')+'\n;'+extra)}
 return {w,$,load};
}
const reply=(body,status=200)=>({ok:status<400,status,json:async()=>body});
const user={id:'fixture',name:'Fixture',email:'fixture@example.test'},password='fixture-password-123';
const library={roles:[],collections:[],drafts:[],labels:[],projects:[],recycle:[]};

const key='atlas-pending-logout';
const issued={user,sessionId:'same-device-A'};
const response=(path,opts,dummy=issued)=>{
 if(path==='/api/auth/me'||path==='/api/auth/login')return reply(dummy);
 if(path.startsWith('/api/library?'))return reply(library);
 throw Error('Unexpected fixture request '+path);
};
const loadState='window.fixtureState=state;window.exitSignal=()=>uploadSession.signal;';
const a=fixture();
let offlineTicket;
try{
 let release;
 const slow=new Promise(resolve=>release=resolve);
 a.w.fetch=async(path,opts)=>{
  if(path!=='/api/auth/logout')return response(path,opts);
  offlineTicket=JSON.parse(opts.body).sessionId;
  await slow;throw Error('Offline');
 };
 a.load(loadState);await delay(20);
 const signal=a.w.exitSignal();
 assert(!a.$('#app').hidden);
 a.$('#content').textContent='fixture-private';
 a.$('#modalContent').textContent='fixture-private';
 const leaving=a.$('#logoutButton').onclick();
 assert(a.$('#app').hidden);assert(!a.$('#authScreen').hidden);
 assert(signal.aborted);assert.equal(a.w.fixtureState.user,null);
 assert.equal(a.$('#content').textContent,'');assert.equal(a.$('#modalContent').textContent,'');
 assert.equal(a.w.localStorage.getItem(key),issued.sessionId);
 release();await leaving;
 assert.match(a.$('#authError').textContent,/锁定/);
 assert.equal(offlineTicket,issued.sessionId);
}finally{a.w.close()}

// A fresh page with the old cookie may not restore the gallery while local sign-out is pending.
const b=fixture();
try{
 const calls=[];
 let online=false;
 b.w.localStorage.setItem(key,offlineTicket);
 b.w.fetch=async(path,opts)=>{
  calls.push(path);
  if(path==='/api/auth/logout'){
   assert.equal(JSON.parse(opts.body).sessionId,issued.sessionId);
   if(!online)throw Error('Offline');
   return reply({ok:true});
  }
  return response(path,opts);
 };
 b.load(loadState);await delay(20);
 assert.deepEqual(calls,['/api/auth/logout']);
 assert(b.$('#app').hidden&&!b.$('#authScreen').hidden);
 const form=b.$('#authForm');
 form.elements.email.value=user.email;form.elements.password.value=password;
 await form.onsubmit({currentTarget:form,preventDefault(){}});
 assert.deepEqual(calls,['/api/auth/logout','/api/auth/logout']);
 online=true;
 b.w.dispatchEvent(new b.w.Event('online'));
 await delay(20);
 assert.equal(b.w.localStorage.getItem(key),null);
 assert(b.$('#app').hidden&&!b.$('#authScreen').hidden);
 assert.equal(calls.length,3);assert.equal(calls[2],'/api/auth/logout');
 await form.onsubmit({currentTarget:form,preventDefault(){}});
 assert(!b.$('#app').hidden);
 // A delayed event for an unrelated login must not lock this one.
 b.w.dispatchEvent(new b.w.StorageEvent('storage',{key,newValue:'other-session'}));
 assert(!b.$('#app').hidden);
 b.w.dispatchEvent(new b.w.StorageEvent('storage',{key,newValue:issued.sessionId}));
 assert(b.$('#app').hidden);assert(b.w.exitSignal().aborted);
}finally{b.w.close()}

// Session changed in another tab before the retry. Never send an unscoped logout.
const c=fixture();
try{
 let exits=0;
 c.w.localStorage.setItem(key,offlineTicket);
 c.w.fetch=async(path,opts)=>{
  assert.equal(path,'/api/auth/logout');assert.equal(JSON.parse(opts.body).sessionId,issued.sessionId);
  exits++;return reply({code:'SESSION_CHANGED',error:'已更换账号'},409);
 };
 c.load();await delay(20);
 assert.equal(exits,1);assert.equal(c.w.localStorage.getItem(key),null);
 assert(c.$('#app').hidden&&!c.$('#authScreen').hidden);
 c.w.dispatchEvent(new c.w.Event('online'));await delay(5);
 assert.equal(exits,1);
}finally{c.w.close()}
// When persistent storage is unavailable, keep the lock for a same-tab refresh.
const restricted=fixture();
try{
 Object.defineProperty(restricted.w,'localStorage',{get(){throw new restricted.w.DOMException('blocked','SecurityError')}});
 restricted.w.fetch=async(path,opts)=>{
  if(path==='/api/auth/logout')throw Error('Offline');
  return response(path,opts);
 };
 restricted.load();await delay(20);
 assert(!restricted.$('#app').hidden);
 await restricted.$('#logoutButton').onclick();
 assert.equal(restricted.w.sessionStorage.getItem(key),issued.sessionId);
 assert(restricted.$('#app').hidden);
}finally{restricted.w.close()}

// Returning from the browser's frozen page cache must recheck the cookie before showing old content.
const frozen=fixture();
try{
 let active=true;
 frozen.w.fetch=async(path,opts)=>response(path,opts,active?issued:{user:null});
 frozen.load();await delay(20);
 assert(!frozen.$('#app').hidden);
 active=false;
 const event=new frozen.w.Event('pageshow');
 Object.defineProperty(event,'persisted',{value:true});
 frozen.w.dispatchEvent(event);
 assert(frozen.$('#app').hidden);
 await delay(20);assert(!frozen.$('#authScreen').hidden);
}finally{frozen.w.close()}
console.log('PASS: offline local lock, no silent session restoration, scoped retries on reconnect, cross-tab sign-out and safe handling of a replacement session.');
