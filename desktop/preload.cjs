// Windows app: lets the page save automatic backups into Documents\Note\Backup.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveBackup: (name, text) => ipcRenderer.invoke('backup-save', name, text),
  listBackups: () => ipcRenderer.invoke('backup-list'),
  removeBackup: (name) => ipcRenderer.invoke('backup-remove', name),
});
