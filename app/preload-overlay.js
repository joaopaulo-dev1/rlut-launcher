'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  onShow: handler => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('tactic-overlay:show', listener);
    return () => ipcRenderer.removeListener('tactic-overlay:show', listener);
  },
  onHide: handler => {
    if (typeof handler !== 'function') return () => {};
    const listener = () => handler();
    ipcRenderer.on('tactic-overlay:hide', listener);
    return () => ipcRenderer.removeListener('tactic-overlay:hide', listener);
  },
  notifyHidden: () => ipcRenderer.send('tactic-overlay:hidden'),
});
