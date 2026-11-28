// Windows / desktop app: the same web app in its own window, with its own offline storage.
const { app, BrowserWindow, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Automatic backups, written by the page through preload.cjs.
const backupDir = () => { const d = path.join(app.getPath('documents'), 'Note', 'Backup'); fs.mkdirSync(d, { recursive: true }); return d; };
const safeName = (n) => path.basename(String(n)).replace(/[^A-Za-z0-9._-]/g, '_');
ipcMain.handle('backup-save', (_e, name, text) => { const f = path.join(backupDir(), safeName(name)); fs.writeFileSync(f, text, 'utf8'); return f; });
ipcMain.handle('backup-list', () => fs.readdirSync(backupDir()).filter((f) => f.endsWith('.json')).sort());
ipcMain.handle('backup-remove', (_e, name) => { fs.rmSync(path.join(backupDir(), safeName(name)), { force: true }); return true; });

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 900, minWidth: 420, minHeight: 500,
    title: 'Note', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    // webSecurity off: lets the app save copies of web pages (it only ever loads its own local files).
    webPreferences: { contextIsolation: true, sandbox: true, webSecurity: false, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // Links open in the normal browser, not inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// One window only: a second launch focuses the first.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
