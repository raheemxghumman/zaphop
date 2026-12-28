// App and tray icons, derived from the web app's drawing.
import fs from 'node:fs';
import sharp from 'sharp';
const src = '../web/public/icon.svg';
const png = (n) => sharp(src, { density: 900 }).resize(n, n).png().toBuffer();
fs.writeFileSync('assets/icon.png', await png(256));
fs.writeFileSync('assets/tray.png', await png(32));
// An .ico is a small directory followed by PNG images.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = await Promise.all(sizes.map(png));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let at = head.length;
images.forEach((b, i) => {
  const o = 6 + 16 * i;
  head[o] = head[o + 1] = sizes[i] % 256;
  head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12);
  at += b.length;
});
fs.writeFileSync('build/icon.ico', Buffer.concat([head, ...images]));
