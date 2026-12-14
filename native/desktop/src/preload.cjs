'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let deviceInfo = null;
try {
  if (process.env.LCPC_DEVICE_INFO) {
    deviceInfo = JSON.parse(process.env.LCPC_DEVICE_INFO);
  }
} catch {
  deviceInfo = null;
}

contextBridge.exposeInMainWorld('lcpcNative', {
  platform: process.platform,
  arch: process.arch,
  version: process.env.LCPC_APP_VERSION || '1.0.0',
  deviceInfo,
  checkForUpdates: () => ipcRenderer.invoke('lcpc:check-updates'),
  retryConnection: () => ipcRenderer.invoke('lcpc:retry-connection'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('lcpc:update-status', listener);
    return () => ipcRenderer.removeListener('lcpc:update-status', listener);
  },
});
