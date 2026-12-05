// This function runs in the renderer. It only identifies the file input for the open upload task.
function activeInput(kind, taskId) {
 const modal = document.querySelector('dialog#modal[open][data-kind="upload-task"]');
 if (!modal?.dataset.taskId || (taskId != null && modal.dataset.taskId !== taskId)) return null;
 const form = modal.querySelector('form#uploadForm');
 const folder = kind === 'folder';
 const button = form?.querySelector(folder ? '#chooseFolder' : '#chooseFiles');
 const input = form?.querySelector(folder ? '#folderInput' : '#fileInput');
 if (!button || button.disabled || input?.type !== 'file' || input.disabled) return null;
 if (input.hasAttribute('webkitdirectory') !== folder) return null;
 return input;
}

export function registerUploadPicker({ipcMain, dialog, window, origin, getTarget = () => ({window, origin})}) {
 const picking = new WeakSet();
 ipcMain.handle('atlas:choose-upload-files', async (event, kind, taskId) => {
  const targetWindow = getTarget(event);
  if (!targetWindow) throw new Error('请在拾光图鉴桌面窗口内选择文件。');
  const {window, origin} = targetWindow;
  const web = window.webContents;
  const frame = event.senderFrame;
  const trusted = () => !web.isDestroyed() && event.sender === web && frame && !frame.isDestroyed()
   && frame === web.mainFrame && new URL(frame.url).origin === origin;
  if (!trusted()) throw new Error('请在拾光图鉴桌面窗口内选择文件。');
  if (!['images', 'folder'].includes(kind) || (taskId != null && typeof taskId !== 'string')) {
   throw new Error('无效的文件选择操作。');
  }
  if (picking.has(web)) return {selected:false};
  picking.add(web);
  const target = id => '(' + activeInput.toString() + ')(' + JSON.stringify(kind) + ',' + JSON.stringify(id ?? null) + ')';
  const debuggerApi = web.debugger;
  let attached = false;
  try {
   const currentTask = await web.executeJavaScript(
    'navigator.userActivation.isActive ? (' + target(taskId) + ')?.closest("dialog").dataset.taskId : null'
   );
   if (!currentTask || !trusted()) return {selected:false};
   if (debuggerApi.isAttached() || web.isDevToolsOpened()) throw new Error('请先关闭开发者工具，再选择图片。');
   const options = kind === 'folder'
    ? {title:'选择素材文件夹', properties:['openDirectory']}
    : {title:'选择素材图片', properties:['openFile','multiSelections'], filters:[{name:'图片', extensions:['png','jpg','jpeg','webp']}]};
   const result = await dialog.showOpenDialog(window, options);
   if (result.canceled || !result.filePaths.length || !trusted()) return {selected:false};

   // Chromium builds lazy, disk-backed File objects, including root-relative names for a directory.
   // Only the OS dialog can supply paths. The renderer's IPC arguments never contain paths to read.
   if (debuggerApi.isAttached() || web.isDevToolsOpened()) throw new Error('请先关闭开发者工具，再选择图片。');
   debuggerApi.attach();
   attached = true;
   const {result: input, exceptionDetails} = await debuggerApi.sendCommand('Runtime.evaluate', {expression:target(currentTask)});
   if (exceptionDetails || !input?.objectId || !trusted()) return {selected:false};
   await debuggerApi.sendCommand('DOM.setFileInputFiles', {objectId:input.objectId, files:result.filePaths});
   return {selected:true};
  } finally {
   if (attached && debuggerApi.isAttached()) debuggerApi.detach();
   picking.delete(web);
  }
 });
}
