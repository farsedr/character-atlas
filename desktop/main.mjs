import {app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell} from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createConnector, run} from '../scripts/codex-connector.mjs';
import {discoverCli} from '../scripts/local-models.mjs';
import {cloudOrigin, configureCloudSession, guardNavigation, isAppPage, loadCloudWindow} from './cloud-window.mjs';
import {registerUploadPicker} from './upload-picker.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cloudWrites = new Set();
let window, pageReady = false, connector, connection;

app.setName('拾光图鉴');
app.setAppUserModelId('com.characteratlas.desktop');
const settingsPath = () => path.join(app.getPath('userData'), 'window.json');
const showError = error => dialog.showErrorBox('拾光图鉴', error.message || String(error));

if (!app.requestSingleInstanceLock()) {
 app.quit();
} else {
 app.on('second-instance', () => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
 });
 app.whenReady().then(start).catch(error => { showError(error); app.exit(1); });
}

async function start() {
 const cloudSession = session.fromPartition('persist:atlas-cloud', {cache:false});
 await startConnector();
 configureCloudSession(cloudSession, connection?.baseURL);
 configureSession(cloudSession);
 const getTarget = event => {
  const frame = event.senderFrame;
  if (pageReady && window && !window.isDestroyed() && event.sender === window.webContents &&
      frame && !frame.isDestroyed() && frame === event.sender.mainFrame && isAppPage(frame.url, cloudOrigin)) {
   return {window, origin:cloudOrigin};
  }
 };
 registerUploadPicker({ipcMain, dialog, getTarget});
 ipcMain.handle('atlas:connection', event => {
  if (!getTarget(event)) throw Error('来源无效');
  if (!connection) throw Error('本机模型连接器未就绪，请重启桌面版后重试。');
  return connection;
 });
 ipcMain.handle('atlas:version', event => {
  if (!getTarget(event)) throw Error('来源无效');
  return app.getVersion();
 });

 let bounds = {};
 try { bounds = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch {}
 const display = screen.getPrimaryDisplay().workAreaSize;
 window = new BrowserWindow({
  width:Math.min(bounds.width || 1440, display.width), height:Math.min(bounds.height || 960, display.height),
  minWidth:900, minHeight:640, title:'拾光图鉴 · 网页同步库', icon:path.join(root, 'public/icon-512.png'),
  backgroundColor:'#151a27', show:false, autoHideMenuBar:true,
  webPreferences:{session:cloudSession, preload:path.join(root, 'desktop/preload.cjs'), contextIsolation:true, nodeIntegration:false, sandbox:true, webSecurity:true}
 });
 const contents = window.webContents;
 guardNavigation(window, cloudOrigin);
 window.on('page-title-updated', event => event.preventDefault());
 window.on('close', event => {
  if (cloudWrites.size || connector?.activeRequests()) {
   event.preventDefault();
   void dialog.showMessageBox(window, {type:'info', message:'请等待当前保存、上传或分析完成后退出。'});
   return;
  }
  try { fs.writeFileSync(settingsPath(), JSON.stringify({...window.getNormalBounds(), maximized:window.isMaximized()})); } catch {}
 });
 contents.on('did-start-navigation', (_event, _url, inPage, main) => { if (main && !inPage) pageReady = false; });
 contents.on('did-navigate', (_event, url, status) => {
  pageReady = isAppPage(url, cloudOrigin) && ((status >= 200 && status < 300) || status === 304);
 });
 const liveRefresh = fs.readFileSync(path.join(root, 'public/cloud-refresh.js'), 'utf8');
 contents.on('did-finish-load', () => {
  if (pageReady && isAppPage(contents.getURL(), cloudOrigin)) contents.executeJavaScript(liveRefresh).catch(() => {});
 });
 contents.on('render-process-gone', async () => {
  pageReady = false;
  if (window.isDestroyed()) return;
  const {response} = await dialog.showMessageBox(window, {type:'error', message:'界面进程已退出。', buttons:['重新打开','关闭窗口']});
  if (!window.isDestroyed()) {
   if (response === 0) window.loadURL(cloudOrigin + '/').catch(() => {});
   else window.close();
  }
 });
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'文件', submenu:[{role:'quit',label:'退出'}]},
  {label:'编辑', submenu:[{role:'undo',label:'撤销'},{role:'redo',label:'重做'},{type:'separator'},{role:'cut',label:'剪切'},{role:'copy',label:'复制'},{role:'paste',label:'粘贴'},{role:'selectAll',label:'全选'}]},
  {label:'窗口', submenu:[{label:'刷新',accelerator:'Ctrl+R',click:() => { if (pageReady) contents.reload(); else window.loadURL(cloudOrigin + '/').catch(() => {}); }},{role:'resetZoom',label:'实际大小'},{role:'zoomIn',label:'放大'},{role:'zoomOut',label:'缩小'},{role:'togglefullscreen',label:'全屏'}]},
  {label:'帮助', submenu:[
   {label:'桌面版使用说明',click:() => shell.openPath(path.join(root, 'docs/DESKTOP-GUIDE.md'))},
   {label:'在浏览器打开网站',click:() => shell.openExternal(cloudOrigin + '/')},
   {label:'关于拾光图鉴',click:() => dialog.showMessageBox(window, {type:'info', message:'拾光图鉴 ' + app.getVersion(), detail:'使用网页账号登录，素材统一保存到云端。'})}
  ]}
 ]));
 if (bounds.maximized) window.maximize();
 window.show();
 await loadCloudWindow(window);
}

async function startConnector() {
 try {
  process.env.ELECTRON_RUN_AS_NODE = '1';
  const token = crypto.randomBytes(24).toString('hex');
  connector = createConnector({token, port:0, origins:[cloudOrigin], analyze:async (image, options, skill, collections) => {
   const cli = await discoverCli(options.provider || 'codex');
   if (!cli) throw Error('请先安装并登录所选本机模型');
   return run(image, cli, options, skill, collections);
  }});
  await new Promise((resolve,reject) => { connector.once('error',reject); connector.listen(0,'127.0.0.1',resolve); });
  connection = {token, baseURL:'http://127.0.0.1:' + connector.address().port};
 } catch (error) {
  connector?.close();
  connector = null;
  console.warn('本机模型连接器启动失败', error.code || error.name);
 }
}

function configureSession(cloudSession) {
 const permissions = new Set(['clipboard-sanitized-write','local-network-access','loopback-network']);
 const trustedPage = wc => !!wc && !wc.isDestroyed() && pageReady && wc === window?.webContents && isAppPage(wc.getURL(), cloudOrigin);
 cloudSession.setPermissionRequestHandler((wc, permission, done, details) => {
  done(trustedPage(wc) && details.isMainFrame !== false && isAppPage(details.requestingUrl, cloudOrigin) && permissions.has(permission));
 });
 cloudSession.setPermissionCheckHandler((wc, permission, requestOrigin) =>
  trustedPage(wc) && requestOrigin === cloudOrigin && permissions.has(permission)
 );
 const api = {urls:[cloudOrigin + '/api/*']};
 cloudSession.webRequest.onSendHeaders(api, request => {
  if (['POST','PUT','PATCH','DELETE'].includes(request.method)) cloudWrites.add(request.id);
 });
 cloudSession.webRequest.onCompleted(request => cloudWrites.delete(request.id));
 cloudSession.webRequest.onErrorOccurred(request => cloudWrites.delete(request.id));
 cloudSession.on('will-download', (event, item, source) => {
  if (!trustedPage(source)) { event.preventDefault(); return; }
  item.setSaveDialogOptions({title:'保存文件', defaultPath:path.join(app.getPath('downloads'), path.basename(item.getFilename()))});
  item.once('done', (_event, status) => {
   if (status !== 'completed' && status !== 'cancelled') showError(Error('下载未完成，请重试'));
  });
 });
}

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => connector?.close());
