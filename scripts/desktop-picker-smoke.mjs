import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {registerUploadPicker} from '../desktop/upload-picker.mjs';

const origin='https://atlas.local';
const dom=new JSDOM('<dialog id="modal" open data-kind="upload-task" data-task-id="A"><form id="uploadForm"><button id="chooseFiles"></button><button id="chooseFolder"></button><input id="fileInput" type="file" multiple><input id="folderInput" type="file" webkitdirectory></form></dialog>', {url:origin, runScripts:'outside-only'});
const modal=dom.window.document.querySelector('dialog');
const activation={isActive:true};
Object.defineProperty(dom.window.navigator,'userActivation',{value:activation});
const frame={url:origin+'/',isDestroyed:()=>false};
const applied=[], choices=[];
let attached=false, openDevTools=false, nextDialog, handler;
const debuggerApi={
 isAttached:()=>attached, attach(){assert(!attached);attached=true}, detach(){assert(attached);attached=false},
 async sendCommand(method, parameters){
  assert(attached);
  if(method==='Runtime.evaluate'){
   const input=dom.window.eval(parameters.expression);
   return {result:input ? {objectId:input.id} : {subtype:'null'}};
  }
  assert.equal(method,'DOM.setFileInputFiles');applied.push(parameters);
 }
};
const web={
 mainFrame:frame, debugger:debuggerApi, isDestroyed:()=>false, isDevToolsOpened:()=>openDevTools,
 executeJavaScript:expression=>Promise.resolve(dom.window.eval(expression))
};
const window={webContents:web};
registerUploadPicker({
 origin, window,
 ipcMain:{handle(channel,fn){assert.equal(channel,'atlas:choose-upload-files');handler=fn}},
 dialog:{async showOpenDialog(parent,options){assert.equal(parent,window);choices.push(options);return nextDialog()}}
});
const choose=(kind,...args)=>handler({sender:web,senderFrame:frame},kind,...args);
const selected=(...filePaths)=>({canceled:false,filePaths});
const dismissed={selected:false};
try {
 nextDialog=()=>selected('C:/test/a.png','C:/test/b.webp');
 assert.deepEqual(await choose('images','A'),{selected:true});
 assert.deepEqual(choices.at(-1).properties,['openFile','multiSelections']);
 assert.deepEqual(applied.at(-1),{objectId:'fileInput',files:['C:/test/a.png','C:/test/b.webp']});
 nextDialog=()=>selected('C:/test/folder');
 assert.deepEqual(await choose('folder'),{selected:true});
 assert.deepEqual(choices.at(-1).properties,['openDirectory']);
 assert.deepEqual(applied.at(-1),{objectId:'folderInput',files:['C:/test/folder']});
 nextDialog=()=>({canceled:true,filePaths:[]});
 assert.deepEqual(await choose('images'),dismissed);
 const before=choices.length;
 activation.isActive=false; assert.deepEqual(await choose('images'),dismissed); activation.isActive=true;
 assert.deepEqual(await choose('images','other'),dismissed);
 const button=modal.querySelector('#chooseFiles');button.disabled=true;
 assert.deepEqual(await choose('images'),dismissed);button.disabled=false;
 await assert.rejects(choose('C:/not-a-picker'));
 await assert.rejects(handler({sender:web,senderFrame:{...frame}},'images'));
 assert.equal(choices.length,before);
 openDevTools=true; await assert.rejects(choose('images'),/开发者工具/);openDevTools=false;
 let opened, release;const entered=new Promise(r=>{opened=r});
 nextDialog=()=>{opened();return new Promise(r=>{release=r})};
 const waiting=choose('folder','A');await entered;
 assert.deepEqual(await choose('images'),dismissed);
 modal.dataset.taskId='B';
 release(selected('C:/test/folder'));assert.deepEqual(await waiting,dismissed);
 assert.equal(applied.length,2);
 nextDialog=()=>selected('C:/test/next.png');
 assert.deepEqual(await choose('images','B'),{selected:true});
 assert.equal(attached,false);
 console.log('PASS: parented image/folder dialog, user gesture, trusted main frame, cancellation, stale task and duplicate-click isolation.');
} finally {dom.window.close()}
