import fs from "node:fs";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";

const read=name=>fs.readFileSync("public/"+name,"utf8");
const scripts=["data.js","tag-groups.js","app.js","library-tools.js","pro-tools.js","cloud-refresh.js"].map(read).join("\n;");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const reply=(data,status=200)=>({status,ok:status<400,json:async()=>data});
const signed=id=>({sessionId:"session-"+id,user:{id,name:id,email:id+"@example.test"}});
const gallery=id=>({roles:[],labels:[],collections:[],drafts:[],recycle:[],projects:[{name:"project-"+id}],pagination:{total:0,page:1,pages:1}});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

async function fixture(options,run){
 const dom=new JSDOM(read("index.html"),{url:"https://local.test",runScripts:"outside-only",pretendToBeVisual:true});
 const w=dom.window,$=selector=>w.document.querySelector(selector);
 let attempts=0,index=0,online=options.online??true;
 const calls=[],timers=new Map();
 w.setInterval=()=>0;
 w.setTimeout=(fn,ms)=>{timers.set(++index,{fn,ms});return index};
 w.clearTimeout=id=>timers.delete(id);
 Object.defineProperty(w.navigator,"onLine",{get:()=>online});
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.fetch=async(path,opts)=>{
  calls.push({path,opts});
  if(path==="/api/auth/me")return options.check(++attempts,opts);
  if(path==="/api/auth/login")return reply(signed("B"));
  if(path==="/api/auth/logout")return reply({ok:true});
  if(path==="/api/auth/security-notice")return reply({notice:null});
  if(path.startsWith("/api/library?"))return options.library?options.library(path,opts):reply(gallery("A"));
  throw Error("Unexpected request "+path);
 };
 const connectivity=available=>{online=available;w.dispatchEvent(new w.Event(available?"online":"offline"))};
 const advance=async ms=>{
  const task=[...timers].find(([,t])=>t.ms===ms);
  assert(task,"missing retry after "+ms+" ms");
  timers.delete(task[0]);task[1].fn();await tick();
 };
 try{
  w.eval(scripts+"\n;window.t={state,refresh,renderFilters};");await tick();
  await run({w,$,calls,...w.t,attempts:()=>attempts,connectivity,advance});
 }finally{w.close()}
}

// A browser filling a hidden login form must not leave both screens hidden.
const initial=deferred();
await fixture({check:()=>initial.promise},async({w,$,state})=>{
 const field=$("#authForm").elements.email;
 field.value="prefilled@example.test";field.dispatchEvent(new w.Event("input",{bubbles:true}));
 initial.resolve(reply(signed("A")));await tick();
 assert(!$("#app").hidden&&state.user?.id==="A");
});

// A failed startup only retries reads. Online, focus and visibility bursts cannot race each other.
const waiting=deferred();
await fixture({online:false,check:n=>{if(n===1)throw new TypeError("offline");return waiting.promise}},async({$,state,attempts,connectivity})=>{
 assert(!$("#authScreen").hidden&&$("#app").hidden);
 connectivity(true);connectivity(true);assert.equal(attempts(),2);
 waiting.resolve(reply(signed("A")));await tick();
 assert.equal(state.user?.id,"A");assert(!$("#app").hidden);
 await $("#logoutButton").onclick();connectivity(true);await tick();
 assert.equal(attempts(),2);assert.equal(state.user,null);
});
await fixture({check:n=>n<3?reply({},503):reply({user:null})},async({state,attempts,advance,connectivity})=>{
 await advance(2000);await advance(4000);
 connectivity(true);await tick();
 assert.equal(attempts(),3);assert.equal(state.user,null);
});
await fixture({check:()=>reply({},401)},async({attempts,connectivity})=>{
 connectivity(true);await tick();assert.equal(attempts(),1);
});

// Late replies must not overwrite typed information, password-manager values, or a deliberate mode/session change.
for(const action of ["typing","autofill","recover","session"]){
 const late=deferred();
 await fixture({check:n=>n===1?reply({},502):late.promise},async({w,$,state,connectivity,attempts})=>{
  connectivity(true);
  const email=$("#authForm").elements.email;
  if(action==="session")w.dispatchEvent(new w.StorageEvent("storage",{key:"atlas-session-changed",newValue:"other"}));
  else if(action==="recover")$('[data-auth="recover"]').click();
  else{
   email.value="draft@example.test";
   if(action==="typing")email.dispatchEvent(new w.Event("input",{bubbles:true}));
  }
  late.resolve(reply(signed("A")));await tick();
  connectivity(true);await tick();
  assert.equal(attempts(),2);assert.equal(state.user,null);assert(!$("#authScreen").hidden);
  if(action==="typing"||action==="autofill")assert.equal(email.value,"draft@example.test");
  if(action==="recover")assert.equal(state.authMode,"recover");
 });
}

// Switch accounts while the old library read is still outstanding. The transport deliberately ignores cancellation.
let reads=0;
const late=deferred(),next=deferred();
await fixture({check:()=>reply(signed("A")),library:()=>++reads===1?reply(gallery("A")):reads===2?late.promise:next.promise},async({$,calls,state,renderFilters,refresh,connectivity,advance})=>{
 $("#search").value="private-query";$("#projectFilter").value="project-A";$("#sort").value="name";
 state.filters={style:{mode:"auto",groups:[{parent:"private-tag",details:[]}]}};
 state.page=5;state.selected.add("A1");state.recycleSelected.add("A2");state.modelConfig={model:"private-model"};
 state.editTags=[{name:"private-tag"}];renderFilters();
 const old=refresh();
 const prior=calls.find(c=>c.path.startsWith("/api/library?")&&c.path.includes("private-query"));
 assert(prior);
 await $("#logoutButton").onclick();
 assert(prior.opts.signal.aborted);
 assert(!$("#app").textContent.includes("project-A"));assert.equal($("#search").value,"");
 const form=$("#authForm");form.elements.email.value="b@example.test";form.elements.password.value="example-local-only";
 const loggingIn=form.onsubmit({preventDefault(){},currentTarget:form});
 await tick();
 const first=calls.find(c=>c.path.startsWith("/api/library?")&&c.opts.headers["X-Atlas-Owner"]==="B");
 assert(first);const params=new URL(first.path,"https://local.test").searchParams;
 for(const [key,val] of Object.entries({q:"",project:"",page:"1",filters:"{}",sort:"id",view:"library"}))assert.equal(params.get(key),val,key);
 assert.equal(state.modelConfig,null);assert.equal(state.editTags.length,0);
 assert.equal(state.selected.size+state.recycleSelected.size,0);assert(!$("#activeFilters [data-remove-filter]"));assert(!$("#activeFilters").textContent.includes("private-tag"));
 late.resolve(reply(gallery("A")));await old;
 next.resolve(reply(gallery("B")));await loggingIn;
 assert.equal(state.user?.id,"B");assert.equal(state.projects[0].name,"project-B");assert(!$("#app").textContent.includes("project-A"));
 connectivity(false);connectivity(true);await advance(0);
 assert.equal(reads,4);assert.equal(calls.filter(c=>c.path==="/api/auth/me").length,1);
});
console.log("PASS: startup reconnect, bounded retry cadence, form and logout priority, clean first query after switching accounts, signed-in catch-up.");
