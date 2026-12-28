/** The only things the page can ask of Windows. Typed in apps/web/src/platform/native.ts. */
const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
const listen = (name) => (fn) => { ipcRenderer.on(name, (_e, data) => fn(data)); };
const about = ipcRenderer.sendSync('about');

contextBridge.exposeInMainWorld('zaphopDesktop', {
  ...about,
  writeClipboard: call('clipboard:write'),
  copyFiles: call('clipboard:files'),
  onClipboard: listen('clipboard'),
  sink: { open: call('sink:open'), write: call('sink:write'), finish: call('sink:finish'), abort: call('sink:abort') },
  notify: call('notify'),
  reveal: call('reveal'),
  openPath: call('open'),
  fileUrl: call('file:url'),
  picture: call('file:picture'),
  onOpenFiles: (fn) => { listen('open-files')(fn); void ipcRenderer.invoke('ready'); },
  busy: call('busy'),
  getSettings: call('settings:get'),
  setSettings: call('settings:set'),
  pickFolder: call('settings:folder'),
  offline: { start: call('offline:start'), stop: call('offline:stop'), publish: call('offline:publish'), onEvent: listen('offline') },
});
