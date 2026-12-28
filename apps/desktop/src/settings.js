import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const file = () => path.join(app.getPath('userData'), 'settings.json');

export const settings = { startWithWindows: true, folder: '', paused: false, toldAboutTray: false };

export function loadSettings() {
  settings.folder = path.join(app.getPath('downloads'), 'ZapHop');
  try { Object.assign(settings, JSON.parse(fs.readFileSync(file(), 'utf8'))); } catch { /* first run */ }
}
export function saveSettings(part) {
  Object.assign(settings, part);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(settings, null, 2));
}
