import { app, clipboard } from 'electron';
import { execFile } from 'node:child_process';
import path from 'node:path';

let last = '';

const raw = (name) => `electron application/osclipboard;format="${name}"`;

/** Password managers mark secrets with these formats. Such copies stay here. */
const SECRET = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'].map(raw);
const HISTORY = raw('CanIncludeInClipboardHistory');
async function isSecret() {
  for (const f of SECRET) if (await clipboard.has(f)) return true;
  if (!(await clipboard.has(HISTORY))) return false;
  try {
    for (const item of await clipboard.read()) {
      const flag = Buffer.from(await (await item.getType(HISTORY)).arrayBuffer());
      if (flag.length && flag.readUInt8(0) === 0) return true;
    }
    return false;
  } catch { return true; } // marked but unreadable: stay on the safe side
}

/** Windows has no clipboard event for Electron, so look twice a second. */
export async function watchClipboard(onText) {
  last = await clipboard.readText(); // whatever was copied before starting stays private
  let looking = false;
  setInterval(async () => {
    if (looking) return;
    looking = true;
    try {
      const text = await clipboard.readText();
      if (!text || text === last) return;
      last = text;
      if (!(await isSecret())) onText(text);
    } catch { /* another program holds the clipboard; try again next time */ } finally { looking = false; }
  }, 500);
}

export async function writeClipboard(text) {
  last = text; // do not send it straight back
  try { await clipboard.writeText(text); return true; } catch { return false; }
}

const helper = () => path.join(app.isPackaged ? path.join(process.resourcesPath, 'native') : path.join(app.getAppPath(), 'native/bin'), 'zaphop-copy.exe');

/** Copies files like Explorer does. Electron cannot do this itself, so a small program does. */
export const copyFiles = (paths) => new Promise((done) => {
  execFile(helper(), paths, { windowsHide: true, timeout: 15_000 }, (error) => done(!error));
});
