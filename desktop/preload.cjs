const {contextBridge,ipcRenderer}=require('electron');
const url = new URL(location.href);
const origin = 'https://character-atlas-wang-20261003.wqlwoaiwo.chatgpt.site';
if (process.isMainFrame && url.origin === origin && (url.pathname === '/' || url.pathname === '/index.html')) {
 contextBridge.exposeInMainWorld('atlasDesktop',Object.freeze({connection:()=>ipcRenderer.invoke('atlas:connection'),version:()=>ipcRenderer.invoke('atlas:version')}));

 // Desktop uploads open the native dialog attached to this window. The original
 // file input still owns the selected Files and handles the normal change event.
 window.addEventListener('click', async event => {
  if (!event.isTrusted || !navigator.userActivation.isActive) return;
  const button = event.target.closest?.('#chooseFiles, #chooseFolder');
  const form = button?.closest('#uploadForm');
  const modal = form?.closest('#modal[open][data-kind="upload-task"]');
  if (!modal || button.disabled) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  const taskId = modal.dataset.taskId;
  const errorBox = form.querySelector('#uploadError');
  try {
   await ipcRenderer.invoke('atlas:choose-upload-files',button.id === 'chooseFolder' ? 'folder' : 'images',taskId);
  } catch (error) {
   if (form.isConnected && modal.dataset.taskId === taskId && errorBox) {
    const message = String(error.message || '').split('Error: ').pop();
    errorBox.textContent = '选择窗口未能完成。' + (message || '请重试。');
   }
  }
 }, true);
}
