'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioSettings', {
  get: () => ipcRenderer.invoke('settings:get'),
  save: (payload) => ipcRenderer.invoke('settings:save', payload),
  saveProjectFile: (defaultName, content) => ipcRenderer.invoke('dialog:saveProject', { defaultName, content }),
  openProjectFile: () => ipcRenderer.invoke('dialog:openProject'),
  driveConfig: () => ipcRenderer.invoke('drive:config'),
  driveSignIn: () => ipcRenderer.invoke('drive:signIn'),
  saveMp4Native: (defaultName, bytes) => ipcRenderer.invoke('dialog:saveMp4', { defaultName, bytes }),
  setRenderProgress: (progress01, label) => ipcRenderer.send('render:progress', { progress01, label }),
  startDragMp4: (filePath) => ipcRenderer.send('render:dragMp4', { filePath }),
});
