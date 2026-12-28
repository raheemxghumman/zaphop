/**
 * Lets the laptop create its own Wi-Fi network, with no router or internet.
 * Uses Wi-Fi Direct in legacy mode, so phones see an ordinary network.
 * A small helper program owns it; ending the helper ends the network.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

let helper;
const exe = () => (app.isPackaged ? path.join(process.resourcesPath, 'native/zaphop-wifi.exe') : path.join(app.getAppPath(), 'native/bin/zaphop-wifi.exe'));

/** Resolves null when this laptop's Wi-Fi cannot do it. */
export function startNetwork() {
  if (!fs.existsSync(exe())) return Promise.resolve(null);
  const ssid = 'ZapHop', password = crypto.randomInt(10_000_000, 99_999_999).toString();
  return new Promise((done) => {
    helper = spawn(exe(), [ssid, password], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const timer = setTimeout(() => { stopNetwork(); done(null); }, 9000);
    const end = (r) => { clearTimeout(timer); done(r); };
    helper.on('error', () => end(null));
    helper.on('exit', () => { helper = undefined; end(null); });
    helper.stdout.on('data', (d) => {
      const line = d.toString();
      if (line.includes('started')) setTimeout(() => end({ ssid, password, address: '192.168.137.1' }), 1200);
      if (line.includes('failed')) { stopNetwork(); end(null); }
    });
  });
}
export function stopNetwork() { helper?.kill(); helper = undefined; }
