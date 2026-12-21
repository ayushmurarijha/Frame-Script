'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioSettings', {
  get: () => ipcRenderer.invoke('settings:get'),
  save: (key) => ipcRenderer.invoke('settings:save', key),
});
