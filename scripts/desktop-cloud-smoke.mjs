// Runs the actual Electron desktop entry and a plain browser window against one isolated Worker.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {spawn, spawnSync} from 'node:child_process';
import https from 'node:https';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const script = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(script), '..');
const cloud = 'https://atlas.wqlwoaiwo.workers.dev';
const desktopPackage = process.env.ATLAS_CLOUD_APP_ROOT || root;
const worker = pathToFileURL(path.resolve(process.env.ATLAS_CLOUD_TEST_WORKER || path.join(root, 'dist/server/index.js'))).href;

if (!process.versions.electron) {
 await launchFixture();
} else {
 // Electron needs to finish loading its entry module before the ready event fires.
 exercise().catch(error=>{console.error(error);createRequire(import.meta.url)('electron').app.exit(1)});
}

async function launchFixture() {
 const {createLocalRuntime} = await import('../desktop/local-runtime.mjs');
 const base=path.join(root,'test-output');
 fs.mkdirSync(base,{recursive:true});
 const fixtureDirectory=fs.mkdtempSync(path.join(base,'desktop-cloud-'));
 const profile=path.join(fixtureDirectory,'app-profile');
 fs.mkdirSync(profile);
 const imageMarker=crypto.randomBytes(48).toString('hex');
 const image=markedPng(fs.readFileSync(path.join(root,'public/icon-192.png')), imageMarker);
 fs.writeFileSync(path.join(fixtureDirectory,'Desktop-upload.png'),image);
 const keyFile=path.join(fixtureDirectory,'test-only.key'), certFile=path.join(fixtureDirectory,'test-only.pem');
 const args=['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+new URL(cloud).hostname,'-addext','subjectAltName=DNS:'+new URL(cloud).hostname,'-keyout',keyFile,'-out',certFile];
 let gen=spawnSync('openssl',args,{windowsHide:true});
 if(gen.error?.code==='ENOENT'&&process.platform==='win32')gen=spawnSync(path.join(process.env.ProgramFiles,'Git/usr/bin/openssl.exe'),args,{windowsHide:true});
 if(gen.status!==0)throw Error('OpenSSL is required for the isolated test TLS certificate');
 const cert=fs.readFileSync(certFile);
 const fixture=await createLocalRuntime({testOpenSignup:true,dataDirectory:path.join(fixtureDirectory,'test-cloud'),key:crypto.randomBytes(32).toString('base64'),migrationsDirectory:path.join(root,'drizzle'),workerURL:worker});
 let signIns=0;
 async function serve(req,res){
  if(req.url==='/api/auth/login'&&req.method==='POST')signIns++;
  if(req.headers.host!==new URL(cloud).host){res.writeHead(403);res.end();return}
  const bytes=[];
  for await(const chunk of req)bytes.push(chunk);
  const r=await fixture.fetch(new Request(cloud+req.url,{method:req.method,headers:req.headers,...(bytes.length?{body:Buffer.concat(bytes)}:{})}));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }
 const server=https.createServer({key:fs.readFileSync(keyFile),cert},(req,res)=>{serve(req,res).catch(error=>{console.error(error);res.writeHead(500);res.end()})});
 try {
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  for(const email of ['sync@example.test','other@example.test']){
   const r=await fixture.fetch(new Request(cloud+'/api/auth/register',{method:'POST',headers:{origin:cloud,'Content-Type':'application/json'},body:JSON.stringify({email,name:'云端测试',password:'isolated-desktop-test-password'})}));
   assert.equal(r.status,200);
  }
  const env={...process.env,ATLAS_QA_TLS_DIR:profile,ATLAS_QA_FIXTURE:fixtureDirectory,ATLAS_QA_TLS_HASH:new crypto.X509Certificate(cert).fingerprint256};
  delete env.ELECTRON_RUN_AS_NODE;
  const rules='MAP '+new URL(cloud).hostname+':443 127.0.0.1:'+server.address().port+', MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1';
  const exe=createRequire(import.meta.url)('electron');
  async function launch(phase) {
   const child=spawn(exe,['--no-proxy-server','--host-resolver-rules='+rules,script],{cwd:root,env:{...env,ATLAS_QA_PHASE:phase},windowsHide:true,stdio:'inherit'});
   const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>resolve(code??1))});
   assert.equal(code,0,'Electron test phase '+phase);
   assertNoImageBytes(profile,imageMarker);
  }
  await launch('write');
  assert.equal(signIns,3,'only the first login for each of the three isolated sessions');
  const library=path.join(profile,'library');
  assert(!fs.existsSync(library),'a fresh cloud desktop must not create a local material library');
  const auth=await fixture.fetch(new Request(cloud+'/api/auth/login',{method:'POST',headers:{origin:cloud,'content-type':'application/json'},body:JSON.stringify({email:'sync@example.test',password:'isolated-desktop-test-password'})}));
  assert.equal(auth.status,200);
  const headers={origin:cloud,cookie:auth.headers.get('set-cookie').split(';')[0]};
  const assets=await fixture.fetch(new Request(cloud+'/api/library?view=library',{headers})).then(r=>r.json());
  assert.equal(assets.roles.length,2,'offline writes must not be queued or applied');
  const saved=assets.roles.find(r=>r.name==='Desktop-upload');
  assert(saved,'desktop-uploaded asset must exist on the separate cloud server');
  assert.deepEqual(Buffer.from(await fixture.fetch(new Request(cloud+saved.downloadUrl,{headers})).then(r=>r.arrayBuffer())),image);
  const changed=await fixture.fetch(new Request(cloud+'/api/assets/'+saved.id+'?v='+encodeURIComponent(saved.identity),{method:'PATCH',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({identity:saved.identity,revision:saved.revision,name:'Edited-while-closed'})}));
  assert.equal(changed.status,200);
  // A pre-existing old profile is user data. Its files must survive a cloud-only launch untouched.
  fs.mkdirSync(path.join(library,'objects'),{recursive:true});
  const legacy=crypto.randomBytes(40);
  fs.writeFileSync(path.join(library,'atlas.sqlite'),legacy);
  fs.writeFileSync(path.join(library,'objects','old-original'),legacy);
  await launch('restart');
  assert.equal(signIns,4,'only the explicit account switch may submit a password after restarting');
  assert.deepEqual(fs.readdirSync(library).sort(),['atlas.sqlite','objects']);
  assert.deepEqual(fs.readdirSync(path.join(library,'objects')),['old-original']);
  assert.deepEqual(fs.readFileSync(path.join(library,'atlas.sqlite')),legacy);
  assert.deepEqual(fs.readFileSync(path.join(library,'objects','old-original')),legacy);
  console.log('PASS: cloud owns uploaded originals, an offline save fails, a fresh desktop creates no local library, a restarted desktop fetches the remote edit, and old local files remain intact.');
 } finally {
  server.closeAllConnections();server.close();
  await fixture.close();
 }
}

// Put a unique marker in a valid PNG tEXt chunk so incidental bundled PNG assets cannot match.
function markedPng(png, marker) {
 const content=Buffer.from('Comment\0'+marker);
 const payload=Buffer.concat([Buffer.from('tEXt'),content]);
 const length=Buffer.alloc(4),checksum=Buffer.alloc(4);
 length.writeUInt32BE(content.length);
 let crc=0xffffffff;
 for(const byte of payload){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 checksum.writeUInt32BE((crc^0xffffffff)>>>0);
 return Buffer.concat([png.subarray(0,-12),length,payload,checksum,png.subarray(-12)]);
}

function assertNoImageBytes(directory,marker) {
 for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
  const name=path.join(directory,entry.name);
  if(entry.isDirectory())assertNoImageBytes(name,marker);
  else if(entry.isFile())assert(!fs.readFileSync(name).includes(marker),'original image content written to '+name);
 }
}

async function exercise() {
 const {app,BrowserWindow,session}=createRequire(import.meta.url)('electron');
 const profile=process.env.ATLAS_QA_TLS_DIR;
 if(!profile||!process.env.ATLAS_QA_TLS_HASH)throw Error('Run this smoke with Node to start the isolated loopback fixture');
 app.setPath('userData',profile);
 app.setPath('sessionData',profile);
 app.setPath('crashDumps',profile);
 app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
 await app.whenReady();
 // Do not create the product session here. Electron only honors the cache setting on first creation.
 app.on('session-created',s => {
  s.setCertificateVerifyProc((details,done)=>{
   const matches=details.hostname===new URL(cloud).hostname && new crypto.X509Certificate(details.certificate.data).fingerprint256===process.env.ATLAS_QA_TLS_HASH;
   done(matches?0:-2);
  });
 });
 const browserSession=session.fromPartition('qa-browser');
 const otherSession=session.fromPartition('qa-other');
 const watchdog=setTimeout(()=>{console.error('Desktop cloud smoke timed out');app.exit(1)},170000);
 const run=(win,source)=>win.webContents.executeJavaScript(source);
 async function until(check,desc,limit=42000) {
  const start=Date.now();
  do {if(await check()) return Date.now()-start;await delay(150)} while(Date.now()-start<limit);
  throw Error('Timed out waiting for '+desc);
 }
 const rendered=(win,name)=>run(win,'document.querySelector("#content")?.innerText.includes('+JSON.stringify(name)+') === true');
 async function login(win,credentials) {
  await until(()=>run(win,'!!document.querySelector("#authSubmit") && !document.querySelector("#authScreen").hidden'),'login form',10000);
  await run(win,'(()=>{const f=document.querySelector("#authForm");const c='+JSON.stringify(credentials)+'; f.elements.email.value=c.email; f.elements.password.value=c.password; f.requestSubmit()})()');
  await until(()=>run(win,'!document.querySelector("#app").hidden && !!document.querySelector("#content").innerText'),'signed-in gallery',10000).catch(async error=>{throw Error(error.message+' auth='+await run(win,'document.querySelector("#authError")?.innerText')+' hidden='+await run(win,'document.querySelector("#app")?.hidden'))});
 }
 try {
  const loaded = new Promise((resolve,reject)=>{
   const limit=setTimeout(()=>{app.off('browser-window-created',listen);reject(Error('Desktop must open the real cloud URL in its dedicated session by default'))},20000);
   const listen=(_event,win)=>{
    app.off('browser-window-created',listen);
    win.webContents.once('did-finish-load',()=>{clearTimeout(limit);resolve(win)});
   };
   app.on('browser-window-created',listen);
  });
  loaded.catch(()=>{});
  const same={email:'sync@example.test',name:'云端测试',password:'isolated-desktop-test-password'};

  await import(pathToFileURL(path.join(desktopPackage,'desktop/main.mjs')).href);
  const desktop=await loaded;
  assert.equal(new URL(desktop.webContents.getURL()).origin,cloud);
  const desktopSession=desktop.webContents.session;
  assert.equal(desktopSession,session.fromPartition('persist:atlas-cloud'));
  const menu=createRequire(import.meta.url)('electron').Menu.getApplicationMenu();
  function labels(items){return items.flatMap(item=>[item.label,...(item.submenu?labels(item.submenu.items):[])])}
  assert(!labels(menu.items).some(name=>/本地素材库|本地备份|打开数据目录/.test(name)),'cloud-only menu must not offer local storage');
  const image=fs.readFileSync(path.join(process.env.ATLAS_QA_FIXTURE,'Desktop-upload.png'));
  if(process.env.ATLAS_QA_PHASE==='restart'){
   await until(()=>rendered(desktop,'Edited-while-closed'),'restored desktop session after process restart',10000);
   assert(await run(desktop,'document.querySelector("#authScreen").hidden && document.querySelector("#userName").textContent.includes("sync@example.test")'));
   const copy=await run(desktop,`(async()=>{const j=await fetch('/api/library?view=library').then(r=>r.json());const asset=j.roles.find(r=>r.name==='Edited-while-closed');return Array.from(new Uint8Array(await fetch(asset.downloadUrl).then(r=>r.arrayBuffer())))})()`);
   assert.deepEqual(Buffer.from(copy),image);
   const signedOut=()=>until(()=>run(desktop,'document.querySelector("#app").hidden && !document.querySelector("#authScreen").hidden && !document.querySelector("#content").textContent'),'signed out with no cached cards',8000);
   await run(desktop,'document.querySelector("#logoutButton").click()');
   await signedOut();
   // The UI locks immediately. Independently require server acknowledgement and cookie removal.
   await until(()=>run(desktop,'!localStorage.getItem("atlas-pending-logout")'),'logout acknowledgement after local lock',8000);
   assert.equal((await desktopSession.cookies.get({url:cloud,name:'__Host-atlas'})).length,0);
   await desktop.loadURL(cloud+'/');await signedOut();
   await login(desktop,{...same,email:'other@example.test'});
   await desktop.loadURL(cloud+'/');
   await until(()=>run(desktop,'!document.querySelector("#app").hidden && document.querySelector("#userName").textContent.includes("other@example.test") && !!document.querySelector("#content").textContent'),'restores only the newly selected account',8000);
   assert(!await rendered(desktop,'Edited-while-closed'));
   console.log('PASS: desktop restart reused the session, explicit logout survived reopening, switching accounts restored only the new library.');
   clearTimeout(watchdog);app.exit(0);return;
  }
  const browser=new BrowserWindow({show:true,width:900,height:700,webPreferences:{session:browserSession,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await browser.loadURL(cloud+'/');
  await Promise.all([login(desktop,same),login(browser,same)]);
  for(const win of [desktop,browser]){
   // A background Electron window has an activeElement but does not paint :focus.
   const devtools=win.webContents.debugger;
   devtools.attach();
   try {
    await devtools.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
    await run(win,'document.querySelector("#accountButton").click()');
    await until(()=>run(win,'!!document.querySelector("#passwordForm")'),'account security fields',6000);
    const clipped=await run(win,`(()=>{
     const form=document.querySelector('#passwordForm'),body=form.closest('.dialog-body');
     return ['oldPassword','password','confirm'].filter(name=>{
      const input=form.elements[name];
      input.focus();
      const style=getComputedStyle(input),frame=body.getBoundingClientRect(),field=input.getBoundingClientRect();
      const ring=Math.max(0,parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset));
      return document.activeElement!==input || style.outlineStyle==='none' ||
       field.left-ring<frame.left-1 || field.right+ring>frame.left+body.clientWidth+1;
     });
    })()`);
    assert.deepEqual(clipped,[],'account password focus must remain visible at both scroll edges');
    await run(win,'document.querySelector("#closeModal").click()');
   } finally { devtools.detach() }
  }
  async function checkFilterLayout(win){
   const layout=await run(win,`(()=>{
    const filters=document.querySelector('#filters'),rows=new Map();
    const bounds=filters.getBoundingClientRect();
    for(const button of filters.querySelectorAll('.filter-trigger')){
     const {top,left,right,width,height}=button.getBoundingClientRect();
     const row=rows.get(top)||[];
     row.push({left,right,width,height});
     rows.set(top,row);
    }
    return {width:innerWidth,center:(bounds.left+bounds.right)/2,rows:[...rows.values()],overflow:filters.scrollWidth>filters.clientWidth+1};
   })()`);
   const counts=layout.rows.map(row=>row.length);
   assert.deepEqual(counts,layout.width>1280?[7]:layout.width>760?[3,4]:[2,2,3]);
   assert(!layout.overflow);
   for(const dimension of ['width','height']){
    const values=layout.rows.flat().map(button=>button[dimension]);
    assert(Math.min(...values)>0&&Math.max(...values)-Math.min(...values)<=1,
     'Filter '+dimension+' mismatch at '+layout.width+'px: '+values.join(', '));
   }
   for(const row of layout.rows){
    assert(row.every((button,i)=>!i||button.left>=row[i-1].right));
    const midpoint=(row[0].left+row.at(-1).right)/2;
    assert(Math.abs(midpoint-layout.center)<=1,'Off-center filter row at '+layout.width+'px');
   }
   return counts;
  }
  async function checkCombinedFilters(win){
   const counts=await checkFilterLayout(win);
   const [dim,parent,detail]=win===desktop?['style','写实摄影','人像写真']:['hairstyle','头发长度','长发'];
   const click=async selector=>{
    const found=await run(win,'(()=>{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)return false;el.click();return true})()');
    assert(found,"Missing filter control "+selector+" in "+counts.join("/"));
   };
   await click('[data-filter-trigger="'+dim+'"]');
   await click('#filterPopover [data-value="'+parent+'"]');
   await delay(300);
   const popupLayout=await run(win,`(()=>{
    const menu=document.querySelector('#filterPopover'),r=menu.getBoundingClientRect();
    const options=menu.querySelector('.filter-options');
    const selected=options.querySelector('.filter-parent[aria-pressed="true"]');
    const other=options.querySelector('.filter-parent[aria-pressed="false"]');
    return {inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,
     highlighted:getComputedStyle(selected).backgroundColor!==getComputedStyle(other).backgroundColor,
     overflow:options.scrollWidth>options.clientWidth+1,
     active:menu.querySelector('[data-detail-value=""]').getAttribute('aria-pressed')};
   })()`);
   assert.deepEqual(popupLayout,{inside:true,highlighted:true,overflow:false,active:'true'});
   if(process.env.ATLAS_QA_FILTER_CAPTURE){
    const image=await win.webContents.capturePage();
    fs.writeFileSync(path.join(root,'test-output','filter-'+dim+'.png'),image.toPNG());
   }
   await click('#filterPopover [data-detail-value="'+detail+'"]');
   const [otherParent,otherDetail]=dim==='style'?['半写实风','游戏原画']:['基础发色','黑发'];
   await click('#filterPopover [data-value="'+otherParent+'"]');
   await click('#filterPopover [data-detail-value="'+otherDetail+'"]');
   const combined=await run(win,`(()=>{
    const menu=document.querySelector('#filterPopover'),r=menu.getBoundingClientRect();
    const selected=menu.querySelectorAll('[data-detail-value][aria-pressed="true"]');
    const chips=document.querySelector('#activeFilters');
    const done=menu.querySelector('.filter-done').getBoundingClientRect();
    return {inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,
     count:selected.length,chipCount:chips.querySelectorAll('[data-remove-filter]').length,
     clipped:chips.scrollWidth>chips.clientWidth+1||menu.scrollWidth>menu.clientWidth+1,
     footerVisible:done.height>0&&done.bottom<=r.bottom+1,
     mode:menu.querySelector('.filter-mode').value};
   })()`);
   assert.deepEqual(combined,{inside:true,count:2,chipCount:2,clipped:false,footerVisible:true,mode:'auto'});
   await checkFilterLayout(win);
   if(process.env.ATLAS_QA_FILTER_CAPTURE){
    const image=await win.webContents.capturePage();
    fs.writeFileSync(path.join(root,'test-output','combined-'+counts.join('-')+'.png'),image.toPNG());
   }
   await click('#filterPopover .filter-done');
   assert(await run(win,'!document.querySelector("#filterPopover")'));
   await click('#activeFilters [data-remove-filter="'+otherDetail+'"]');
   assert.deepEqual(await run(win,'[...document.querySelectorAll("#activeFilters [data-remove-filter]")].map(b=>b.dataset.removeFilter)'),[detail]);
   await click('[data-filter-trigger="'+dim+'"]');
   await click('#filterPopover .filter-clear');
   assert(await run(win,'!document.querySelector("#activeFilters [data-remove-filter]")'));
   if(await run(win,'!!document.querySelector("#filterPopover")'))await click('#filterPopover .filter-done');
   console.log('PASS: centered, equal-size filter rows and removable combined selections',counts);
  }
  for(const win of [desktop,browser])await checkCombinedFilters(win);
  const browserSize=browser.getContentSize();
  browser.setContentSize(420,browserSize[1]);
  await until(()=>run(browser,'innerWidth<=760'),'narrow filter viewport',5000);
  // Wait for resize handlers, which close an existing popup, before opening a new one.
  await run(browser,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  await checkCombinedFilters(browser);
  browser.setContentSize(...browserSize);
  await until(()=>run(browser,'innerWidth>760'),'restored browser viewport',5000);
  const [a,b]=await Promise.all([desktopSession,browserSession].map(s=>s.cookies.get({url:cloud,name:'__Host-atlas'})));
  assert(a[0]?.value&&b[0]?.value&&a[0].value!==b[0].value,'independent sessions required');
  for(const [cookie] of [a,b])assert(cookie.secure&&cookie.httpOnly&&!cookie.session&&cookie.expirationDate>Date.now()/1000,'persistent protected session required');
  const vis=await Promise.all([desktop,browser].map(w=>run(w,'document.visibilityState')));
  assert.deepEqual(vis,['visible','visible']);
  assert.equal(await run(browser,'typeof globalThis.atlasDesktop'),'undefined');
  const integrated = await run(desktop,`(async()=>{
   const bridge=await window.atlasDesktop.connection();
   const r=await fetch(bridge.baseURL+'/health',{headers:{'X-Atlas-Token':bridge.token}});
   return {status:r.status,version:await window.atlasDesktop.version()};
  })()`);
  assert.equal(integrated.status,200,'packaged connector');
  assert.equal(typeof integrated.version,'string');
  const record=await run(browser,`(async()=>{const f=new FormData();const data=await(await fetch('/icon-192.png')).blob();f.append('file',data,'sample.png');f.append('preview',new Blob([new Uint8Array([255,216,255,224,0,0])],{type:'image/jpeg'}),'preview.jpg');f.append('name','Web-created');f.append('namingMode','custom');const res=await fetch('/api/assets',{method:'POST',body:f});const j=await res.json();if(res.status!==201)throw Error(JSON.stringify(j));return j.role})()`);
  desktop.focus();
  const inbound=await until(()=>rendered(desktop,'Web-created'),'web upload to render on desktop');
  const pp='/api/assets/'+record.id+'?v='+encodeURIComponent(record.identity);
  const outsider=new BrowserWindow({show:false,webPreferences:{session:otherSession}});
  await outsider.loadURL(cloud+'/');
  await login(outsider,{...same,email:'other@example.test'});
  assert.equal(await run(outsider,'fetch('+JSON.stringify(record.downloadUrl)+').then(r=>r.status)'),404);
  outsider.destroy();
  const edit=async(w,role,name)=>{
   const result=await run(w,'fetch('+JSON.stringify(pp)+',{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify('+JSON.stringify({identity:role.identity,revision:role.revision,name})+')}).then(async r=>({status:r.status,body:await r.json()}))');
   assert.equal(result.status,200,JSON.stringify(result.body));
   return result.body.role;
  };
  for(const win of [desktop,browser])assert(await run(win,'document.querySelector("#syncStatus").hidden && !document.querySelector("#syncStatus").textContent'),'no timestamp after successful sync');
  await until(()=>rendered(browser,'Web-created'),'web upload visible after browser sync');
  await run(browser,'document.querySelector(".cover[data-detail]").click()');
  await until(()=>run(browser,'!!document.querySelector("#editRole")'),'browser detail');
  await run(browser,'document.querySelector("#editRole").click();document.querySelector("#editForm [name=name]").value="unsaved-local"');
  const changed=await edit(desktop,record,'Desktop-renamed');
  browser.focus();
  await until(()=>run(browser,'document.querySelector("#editForm [data-watch-revision]")?.hidden===false'),'remote revision notice while editing');
  assert.equal(await run(browser,'document.querySelector("#editForm [name=name]").value'),'unsaved-local');
  await run(browser,'window.confirm=()=>true;document.querySelector("[data-watch-revision]").click()');
  await until(()=>run(browser,'document.querySelector(".dialog-head h2")?.textContent==="Desktop-renamed"'),'load renamed asset on request');
  await run(browser,'document.querySelector("#closeModal").click()');
  const outbound=await until(()=>rendered(browser,'Desktop-renamed'),'desktop rename to render in browser');
  await browser.loadURL(cloud+'/');
  await until(()=>rendered(browser,'Desktop-renamed'),'restored browser session',9000);
  assert((await browserSession.cookies.get({url:cloud,name:'__Host-atlas'}))[0]?.value===b[0].value,'browser must reuse the active session');
  console.log('PASS: web reload opened the same library without submitting credentials.');
  // Create two children from the web session, then use the desktop search UI.
  for(const name of ['侧脸甲','侧脸乙']){
   const status=await run(browser,`(async()=>{
    const f=new FormData();f.append('file',await(await fetch('/icon-192.png')).blob(),'child.png');
    f.append('preview',new Blob([new Uint8Array([255,216,255,224,0,0])],{type:'image/jpeg'}),'preview.jpg');
    f.append('allowDuplicate','1');f.append('namingMode','custom');f.append('name',${JSON.stringify(name)});
    f.append('relatedAssetIdentity',${JSON.stringify(record.identity)});
    return (await fetch('/api/assets',{method:'POST',body:f})).status;
   })()`);assert.equal(status,201);
  }
  const search=async term=>run(desktop,'(()=>{const s=document.querySelector("#search");s.value='+JSON.stringify(term)+';s.dispatchEvent(new Event("input"))})()');
  await search('侧脸甲');
  await until(()=>run(desktop,'document.querySelector(".card-body button[data-detail]")?.textContent==="命中 1 张子图"'),'single child search');
  assert.equal(await run(desktop,'document.querySelectorAll(".card").length'),1);
  await run(desktop,'document.querySelector(".cover[data-detail]").click()');
  await until(()=>run(desktop,'document.querySelector(".dialog-head h2")?.textContent==="侧脸甲"'),'open matching child');
  await run(desktop,'document.querySelector("#closeModal").click()');
  await search('侧脸');
  await until(()=>run(desktop,'!!document.querySelector("[data-matches]")'),'grouped matches');
  await run(desktop,'document.querySelector("[data-matches]").click()');
  await until(()=>run(desktop,'document.querySelectorAll("#matchedChildren button").length===2'),'both children selectable');
  await run(desktop,'[...document.querySelectorAll("#matchedChildren button")].find(b=>b.textContent==="侧脸乙").click()');
  await until(()=>run(desktop,'document.querySelector(".dialog-head h2")?.textContent==="侧脸乙"'),'choose second child');
  await run(desktop,'document.querySelector("#closeModal").click()');await search('');
  // Exercise the real upload dialog's change + save path with an in-memory File.
  await run(desktop,'document.querySelector("#uploadButton").click()');
  await until(()=>run(desktop,'!!document.querySelector("#fileInput")'),'upload dialog',5000);
  await run(desktop,`(()=>{const input=document.querySelector('#fileInput'),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${image.toString('base64')}'),c=>c.charCodeAt(0))],'Desktop-upload.png',{type:'image/png'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await until(()=>run(desktop,'document.querySelector("#directSaveUpload")?.disabled===false'),'ready to upload',8000);
  await run(desktop,'document.querySelector("#directSaveUpload").click()');
  await until(()=>run(desktop,'document.querySelector("#directSaveUpload")?.textContent==="已保存"'),'desktop UI saves to cloud');
  await run(desktop,'document.querySelector("#closeModal").click()');
  const serverCopy=await run(browser,`(async()=>{const j=await fetch('/api/library?view=library').then(r=>r.json());const asset=j.roles.find(r=>r.name==='Desktop-upload');if(!asset)throw Error('desktop photo unavailable');return Array.from(new Uint8Array(await fetch(asset.downloadUrl).then(r=>r.arrayBuffer())))})()`);
  assert.deepEqual(Buffer.from(serverCopy),image);
  desktopSession.webRequest.onBeforeRequest({urls:[cloud+"/api/*"]},(_details,done)=>done({cancel:true}));
  assert.equal(await run(desktop,'fetch("/api/library?view=library").then(r=>r.ok).catch(()=>false)'),false);
  const offlineSave=await run(desktop,`(async()=>{const f=new FormData();f.append('name','Offline-attempt');f.append('file',new File([new Uint8Array([1])],'offline.png',{type:'image/png'}));try{await fetch('/api/assets',{method:'POST',body:f});return false}catch{return true}})()`);
  assert.equal(offlineSave,true,'saving offline must produce a network failure');
  await edit(browser,changed,'Online-again');
  assert.equal(await rendered(desktop,'Online-again'),false);
  desktopSession.webRequest.onBeforeRequest(null);
  await run(desktop,'window.dispatchEvent(new Event("online"))');
  desktop.focus();
  const recovered=await until(()=>rendered(desktop,'Online-again'),'catch-up after connection recovers');
  const received=await run(desktop,'fetch('+JSON.stringify(record.downloadUrl)+').then(r=>r.arrayBuffer()).then(b=>Array.from(new Uint8Array(b)))');
  assert.deepEqual(Buffer.from(received),fs.readFileSync(path.join(root,'public/icon-192.png')));
  const photo=await run(desktop,`(async()=>{const j=await fetch('/api/library?view=library').then(r=>r.json());const a=j.roles.find(r=>r.name==='Desktop-upload');const result=[];for(const url of [a.downloadUrl,a.imageUrl,a.thumbnailUrl]){const r=await fetch(url);result.push({status:r.status,cache:r.headers.get('cache-control')});await r.arrayBuffer()}return result})()`);
  for(const r of photo){assert.equal(r.status,200);assert.match(r.cache||'',/no-store/i,'private image requests must not be cached by the desktop');}
  const mediaInSw=await run(desktop,`(async()=>{for(const name of await caches.keys()){const cache=await caches.open(name);if((await cache.keys()).some(r=>new URL(r.url).pathname.startsWith('/api/')))return true}return false})()`);
  assert.equal(mediaInSw,false,'Service Worker cache contains no user material');
  assert.equal(await desktopSession.getCacheSize(),0,'desktop HTTP disk cache is disabled');
  assert(!fs.existsSync(path.join(profile,'library')));
  console.log('PASS: cloud-only desktop upload, UI updates in both directions, separate sessions, account isolation, offline failure, built-in connector, media no-store. Elapsed ms '+JSON.stringify({inbound,outbound,recovered}));
  clearTimeout(watchdog);app.exit(0);
 }catch(e){console.error(e);clearTimeout(watchdog);app.exit(1)}
}



