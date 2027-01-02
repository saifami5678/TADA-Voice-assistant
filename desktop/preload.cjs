/** The one door between Tada's page and the computer. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tadaDesktop', {
  platform: process.platform,
  do: (job, args) => ipcRenderer.invoke('tada:do', String(job), args),
  on: (fn) => { ipcRenderer.on('tada:event', (_, name, data) => fn(name, data)); },
});
