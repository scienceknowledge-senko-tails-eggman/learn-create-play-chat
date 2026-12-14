'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lcpcNative', {
  platform: process.platform,
  arch: process.arch,
  version: process.env.LCPC_APP_VERSION || '1.0.0',
  checkForUpdates: () => ipcRenderer.invoke('lcpc:check-updates'),
  retryConnection: () => ipcRenderer.invoke('lcpc:retry-connection'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('lcpc:update-status', listener);
    return () => ipcRenderer.removeListener('lcpc:update-status', listener);
  },
});
