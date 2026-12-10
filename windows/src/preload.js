'use strict';
const { contextBridge, ipcRenderer: r } = require('electron');
contextBridge.exposeInMainWorld('pd', {
  invoke: (c, ...a) => r.invoke(c, ...a),
  on: (c, f) => r.on(c, (_, v) => f(v)),
});
