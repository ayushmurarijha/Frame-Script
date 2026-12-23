'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioSettings', {
  get: () => ipcRenderer.invoke('settings:get'),
  save: (key) => ipcRenderer.invoke('settings:save', key),
  saveProjectFile: (defaultName, content) => ipcRenderer.invoke('dialog:saveProject', { defaultName, content }),
  openProjectFile: () => ipcRenderer.invoke('dialog:openProject'),
});
