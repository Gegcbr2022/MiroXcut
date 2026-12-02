// MiroXcut — мост между окном программы и системой: сохранение файлов, пути к исходникам, запись файла экспорта
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('shaker', {
  isApp: true,
  saveFile: (name, ext, data) => ipcRenderer.invoke('save-file', { name, ext, data }),
  showInFolder: (p) => ipcRenderer.invoke('show-in-folder', p),
  // путь к импортированному файлу на диске — чтобы проект открывался после перезапуска
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  mediaUrl: (p) => 'shaker://media/?p=' + encodeURIComponent(p),
  licStatus: () => ipcRenderer.invoke('lic-status'),
  licActivate: (key) => ipcRenderer.invoke('lic-activate', key),
  licGo: () => ipcRenderer.invoke('lic-go'),
  copyText: (t) => ipcRenderer.invoke('copy-text', t),
  outPick: (o) => ipcRenderer.invoke('out-pick', o),
  wOpen: (p) => ipcRenderer.invoke('w-open', p),
  wWrite: (buf) => ipcRenderer.invoke('w-write', buf),
  wPatch: (at, buf) => ipcRenderer.invoke('w-patch', at, buf),
  wClose: () => ipcRenderer.invoke('w-close'),
  wAbort: () => ipcRenderer.invoke('w-abort'),
});
