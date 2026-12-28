// Renders every app icon from one drawing. Run: npm run icons -w @zaphop/web
import fs from 'node:fs';
import sharp from 'sharp';

const rabbit = `
<path fill="#ffd91a" d="m25 34-9.5-14 6.3-.4L18 5l12 14.5-5.5.6L31 33zM39 34l9.5-14-6.3-.4L46 5 34 19.500l5.5.6L33 33z"/>
<path fill="#fff" d="M32 28c10.5 0 16 6 16 13.500S42.5 54 32 54s-16-5-16-12.500S21.5 28 32 28Z"/>
<circle cx="25.5" cy="40.5" r="2.7" fill="#0A0D2C"/><circle cx="38.5" cy="40.5" r="2.7" fill="#0A0D2C"/>
<path d="M29.8 45.500h4.400L32 48z" fill="#0A0D2C"/>`;
const svg = (inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`);
const key = svg(`<rect width="64" height="64" rx="17" fill="#1b27c4"/><rect width="64" height="59" rx="17" fill="#2b3bff"/>${rabbit}`);
const full = (k) => svg(`<rect width="64" height="64" fill="#2b3bff"/><g transform="translate(${32 - 32 * k} ${32 - 30 * k}) scale(${k})">${rabbit}</g>`);
const badge = svg(rabbit.replace(/#ffd91a/g, '#fff').replace(/#0A0D2C/g, 'none'));
const png = (src, size, file) => sharp(src, { density: 900 }).resize(size, size).png().toFile(`public/${file}`);

fs.writeFileSync('public/icon.svg', key);
await Promise.all([png(key, 192, 'icon-192.png'), png(key, 512, 'icon-512.png'), png(full(0.72), 512, 'icon-maskable.png'),
  png(full(0.9), 180, 'apple-touch-icon.png'), png(badge, 96, 'badge.png')]);
