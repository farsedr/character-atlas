import {dialog, shell} from 'electron';

export const cloudOrigin = 'https://character-atlas-wang-20261003.wqlwoaiwo.chatgpt.site';

export function isAppPage(address, origin) {
 try {
  const url = new URL(address);
  return url.origin === origin && !url.username && !url.password
   && (url.pathname === '/' || url.pathname === '/index.html');
 } catch { return false; }
}

// Keep asset responses out of HTTP caches and preserve all CSP directives except the connector port.
export function configureCloudSession(session, baseURL) {
 if (baseURL && !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) throw Error('无效的本机模型地址');
 session.webRequest.onHeadersReceived({urls:[cloudOrigin + '/*']}, (details, done) => {
  const headers = details.responseHeaders;
  if (!headers) return done({});
  if (new URL(details.url).pathname.startsWith('/api/')) {
   const cacheHeader = Object.keys(headers).find(h => h.toLowerCase() === 'cache-control') || 'Cache-Control';
   return done({responseHeaders:{...headers, [cacheHeader]:['no-store']}});
  }
  if (!baseURL || details.resourceType !== 'mainFrame' || !isAppPage(details.url, cloudOrigin)) return done({});
  const key = Object.keys(headers).find(header => header.toLowerCase() === 'content-security-policy');
  if (!key) return done({});
  const updated = headers[key].map(policy => policy.split(';').map(directive =>
   /^\s*connect-src(?:\s|$)/i.test(directive)
    ? directive.replace(/(^|\s)http:\/\/127\.0\.0\.1:4379(?=\s|$)/g, '$1' + baseURL)
    : directive
  ).join(';'));
  done({responseHeaders:{...headers,[key]:updated}});
 });
}

export function guardNavigation(window, origin) {
 const contents = window.webContents;
 let baiduFlow = false;
 function allow(address, canStartBaidu) {
  let url;
  try { url = new URL(address); } catch { return false; }
  if (url.username || url.password) return false;
  if (url.origin === origin) return true;
  if (canStartBaidu && isAppPage(contents.getURL(), origin) &&
      url.origin === 'https://openapi.baidu.com' && url.pathname === '/oauth/2.0/authorize' &&
      url.searchParams.get('redirect_uri') === origin + '/api/storage/baidu/callback') baiduFlow = true;
  return baiduFlow && url.protocol === 'https:' && (url.hostname === 'baidu.com' || url.hostname.endsWith('.baidu.com'));
 }
 function guard(event, address) {
  if (allow(address,true)) return;
  event.preventDefault();
  if (/^https?:\/\//i.test(address)) void shell.openExternal(address).catch(()=>{});
 }
 contents.on('will-navigate',guard);
 contents.on('will-redirect',(event,address,_inPage,mainFrame)=>{if(mainFrame)guard(event,address)});
 contents.on('did-navigate',(_event,address)=>{if(isAppPage(address,origin))baiduFlow=false});
 contents.setWindowOpenHandler(({url})=>{
  if (allow(url,false)) window.loadURL(url).catch(()=>{});
  else if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(()=>{});
  return {action:'deny'};
 });
}

export function loadCloudWindow(window) {
 let showingError = false;
 const load = () => window.loadURL(cloudOrigin + '/').catch(error=>{
  if (error.code !== 'ERR_ABORTED') void failure(error.code || error.message);
 });
 async function failure(reason) {
  if (showingError || window.isDestroyed()) return;
  showingError = true;
  try {
   const {response} = await dialog.showMessageBox(window, {
    type:'warning', title:'网页同步库', message:'暂时无法打开网页同步库',
    detail:'原站返回 ' + reason + '。请检查与原网站的网络连接后重试。',
    buttons:['重试','关闭提示'],defaultId:0,cancelId:1
   });
   if(window.isDestroyed())return;
   if(response===0){showingError=false;await load();}
  } finally {showingError = false;}
 }
 window.webContents.on('did-fail-load',(_event,code,description,url,main)=>{
  if(main && code!==-3 && isAppPage(url,cloudOrigin)) void failure(description || String(code));
 });
 window.webContents.on('did-navigate',(_event,url,status)=>{
  if(status>=400 && isAppPage(url,cloudOrigin)) void failure('HTTP '+status);
 });
 return load();
}
