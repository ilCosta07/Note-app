// Windows app: lets the page save automatic backups into Documents\Note\Backup.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveBackup: (name, text) => ipcRenderer.invoke('backup-save', name, text),
  // Big backups are written a piece at a time.
  appendBackup: (name, text) => ipcRenderer.invoke('backup-append', name, text),
  listBackups: () => ipcRenderer.invoke('backup-list'),
  removeBackup: (name) => ipcRenderer.invoke('backup-remove', name),
  // Files opened with the app from Windows ("Apri con").
  takeOpened: () => ipcRenderer.invoke('opened-take'),
  onOpened: (cb) => ipcRenderer.on('opened-files', () => cb()),
  // Speech to text (whisper.cpp, see whisper.cjs).
  whisper: {
    models: () => ipcRenderer.invoke('whisper-models'),
    download: (id) => ipcRenderer.invoke('whisper-download', id),
    remove: (id) => ipcRenderer.invoke('whisper-remove', id),
    transcribe: (o) => ipcRenderer.invoke('whisper-transcribe', o),
    cancel: () => ipcRenderer.invoke('whisper-cancel'),
    onEvent: (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on('whisper-event', f); return () => ipcRenderer.removeListener('whisper-event', f); },
  },
  // Gemma 4 E2B with llama.cpp (see gemma.cjs).
  gemma: {
    status: () => ipcRenderer.invoke('gemma-status'),
    download: () => ipcRenderer.invoke('gemma-download'),
    remove: () => ipcRenderer.invoke('gemma-remove'),
    generate: (o) => ipcRenderer.invoke('gemma-generate', o),
    cancel: () => ipcRenderer.invoke('gemma-cancel'),
    unload: () => ipcRenderer.invoke('gemma-unload'),
    onEvent: (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on('gemma-event', f); return () => ipcRenderer.removeListener('gemma-event', f); },
  },
});
