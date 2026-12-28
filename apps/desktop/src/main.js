/**
 * ZapHop for Windows.
 *
 * The window shows the same web app as the website, loaded from local files.
 * This process adds what a browser cannot do: watch the clipboard, live in the
 * tray, save straight into a folder and accept files from "Send to".
 */
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, powerSaveBlocker, protocol, session, shell, Tray } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyFiles, watchClipboard, writeClipboard } from './clipboard.js';
import * as offline from './offline.js';
import { ORIGIN, serveApp, shareFile } from './protocol.js';
import { loadSettings, saveSettings, settings } from './settings.js';
import * as sinks from './sinks.js';

const asset = (name) => path.join(app.getAppPath(), 'assets', name);
const HOTKEY = 'Control+Alt+H';
let win, tray, blocker, quitting = false;
let pendingFiles = [];
let pageReady = false;

// Runs from source get their own identity, or Windows shows Electron's name and icon for the installed app.
app.setAppUserModelId(app.isPackaged ? 'app.zaphop.desktop' : 'app.zaphop.desktop.dev');
if (process.env.ZAPHOP_DATA) app.setPath('userData', process.env.ZAPHOP_DATA); // separate identity for tests
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { show(); takeFiles(argv); });
  app.whenReady().then(start);
}

function start() {
  loadSettings();
  if (app.isPackaged) serveApp(path.join(process.resourcesPath, 'web'), path.join(process.resourcesPath, 'pdf'));
  else serveApp(path.join(app.getAppPath(), '../web/dist-embedded'), path.join(app.getAppPath(), '../../node_modules/pdfjs-dist'));
  lockDown();
  createWindow();
  createTray();
  globalShortcut.register(HOTKEY, () => (win.isVisible() && win.isFocused() ? win.hide() : show()));
  watchClipboard((text) => { if (!settings.paused) win.webContents.send('clipboard', text); });
  integrate();
  takeFiles(process.argv);
}

/** The page may only use the camera (pairing codes) and the clipboard. */
function lockDown() {
  const allowed = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write', 'screen-wake-lock']);
  session.defaultSession.setPermissionRequestHandler((wc, what, done) => done(wc.getURL().startsWith(ORIGIN) && allowed.has(what)));
  session.defaultSession.setPermissionCheckHandler((_wc, what, origin) => origin.startsWith(ORIGIN) && allowed.has(what));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 380, minHeight: 560, show: false, title: 'ZapHop',
    icon: asset('icon.png'), backgroundColor: '#eceef1', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(app.getAppPath(), 'src/preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      backgroundThrottling: false, // transfers must keep running in the tray
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!settings.toldAboutTray) {
      saveSettings({ toldAboutTray: true });
      notify('ZapHop is still running', 'It lives in the tray so copying keeps working. Right-click it there to quit.');
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN)) return;
    e.preventDefault();
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
  });
  void win.loadURL(`${ORIGIN}/index.html`);
}

function show() { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function createTray() {
  tray = new Tray(nativeImage.createFromPath(asset('tray.png')));
  tray.setToolTip('ZapHop');
  tray.on('click', show);
  refreshTray();
}
function refreshTray() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open ZapHop', accelerator: HOTKEY, click: show },
    { label: 'Open received files', click: () => { fs.mkdirSync(settings.folder, { recursive: true }); void shell.openPath(settings.folder); } },
    { type: 'separator' },
    { label: 'Pause sending what I copy', type: 'checkbox', checked: settings.paused, click: (i) => { saveSettings({ paused: i.checked }); refreshTray(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

function notify(title, body) {
  const n = new Notification({ title, body, icon: asset('icon.png') });
  n.on('click', show);
  n.show();
}

/** Start with Windows, "Send to" menu, updates. Only for the installed app. */
function integrate() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: settings.startWithWindows, args: ['--hidden'], name: 'app.zaphop.desktop' });
  const link = path.join(app.getPath('appData'), 'Microsoft/Windows/SendTo/ZapHop.lnk');
  shell.writeShortcutLink(link, { target: process.execPath, args: '--send', description: 'Send to your devices', icon: process.execPath, iconIndex: 0 });
  void import('electron-updater').then(({ default: { autoUpdater } }) => {
    autoUpdater.on('error', () => {});
    const check = () => void autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    check();
    setInterval(check, 6 * 3600_000);
  }).catch(() => {});
}

function takeFiles(argv) {
  const at = argv.indexOf('--send');
  if (at < 0) return;
  // Windows appends the chosen paths. Folders are skipped for now.
  const files = argv.slice(at + 1).filter((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  pendingFiles.push(...files.map((p) => ({ name: path.basename(p), path: shareFile(p), size: fs.statSync(p).size })));
  handOver();
}
function handOver() {
  if (!pageReady || !pendingFiles.length) return;
  win.webContents.send('open-files', pendingFiles);
  pendingFiles = [];
}

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); offline.stop(); });

// Bridge -------------------------------------------------------------------

/** Every call must come from our own page. */
const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => {
  if (!e.senderFrame?.url.startsWith(ORIGIN)) throw new Error('refused');
  return fn(...args);
});
const publicSettings = () => ({ startWithWindows: settings.startWithWindows, folder: settings.folder, paused: settings.paused });

handle('clipboard:write', (text) => writeClipboard(String(text)));
handle('clipboard:files', (paths) => (Array.isArray(paths) && paths.length > 0 && paths.every(sinks.isOurs) ? copyFiles(paths.map((p) => path.normalize(p))) : false));
handle('sink:open', (id, files) => sinks.open(id, files));
handle('sink:write', (id, file, offset, data) => sinks.write(id, file, offset, data));
handle('sink:finish', (id) => sinks.finish(id));
handle('sink:abort', (id) => sinks.abort(id));
handle('notify', (title, body) => { if (!win.isFocused()) notify(String(title), String(body)); });
handle('reveal', (p) => { if (sinks.isOurs(p)) shell.showItemInFolder(path.normalize(p)); });
handle('open', (p) => (sinks.isOurs(p) ? shell.openPath(path.normalize(p)) : 'refused'));
handle('file:url', (p) => (sinks.isOurs(p) && fs.existsSync(path.normalize(p)) ? shareFile(path.normalize(p)) : null));
handle('file:picture', async (p, size) => {
  if (!sinks.isOurs(p)) return null;
  const side = Math.min(Math.max(Number(size) || 400, 64), 2400);
  try { return (await nativeImage.createThumbnailFromPath(path.normalize(p), { width: side, height: side })).toDataURL(); } catch { return null; }
});
handle('busy', (on) => {
  if (on && blocker === undefined) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && blocker !== undefined) { powerSaveBlocker.stop(blocker); blocker = undefined; }
});
handle('settings:get', publicSettings);
handle('settings:set', (s) => {
  if (typeof s?.startWithWindows === 'boolean') { saveSettings({ startWithWindows: s.startWithWindows }); integrate(); }
  return publicSettings();
});
handle('settings:folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Where should received files go?', defaultPath: settings.folder, properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled) saveSettings({ folder: r.filePaths[0] });
  return publicSettings();
});
handle('ready', () => { pageReady = true; handOver(); });
handle('offline:start', () => offline.start({
  onText: async (text) => { await writeClipboard(text); win.webContents.send('offline', { type: 'text', text }); notify('From your phone', 'Copied. Ready to paste.'); },
  onFile: (f) => { win.webContents.send('offline', { type: 'file', ...f }); notify('From your phone', f.name); },
}));
handle('offline:stop', () => offline.stop());
handle('offline:publish', (text) => offline.publish(String(text)));

ipcMain.on('about', (e) => { e.returnValue = { version: app.getVersion(), deviceName: os.hostname() }; });
