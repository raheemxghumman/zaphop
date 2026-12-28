// Renders every app icon from one drawing. Run: npm run icons -w @zaphop/web
import fs from 'node:fs';
import sharp from 'sharp';

// One Z, two identical halves. Keep in step with Mark in src/ui/icons.tsx.
const halves = (top = '#fff', bottom = '#ff5a1f') => `<path fill="${top}" d="M20.5 11H53L38.4 30.3H20.8L28.6 20.5H20.5Z"/><path fill="${bottom}" d="M43.5 53H11L25.6 33.7H43.2L35.4 43.5H43.5Z"/>`;
const svg = (inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`);
const key = svg(`<rect width="64" height="64" rx="15" fill="#14161a"/>${halves()}`);
const full = (k) => svg(`<rect width="64" height="64" fill="#14161a"/><g transform="translate(${32 - 32 * k} ${32 - 32 * k}) scale(${k})">${halves()}</g>`);
const badge = svg(halves('#fff', '#fff'));
const png = (src, size, file) => sharp(src, { density: 900 }).resize(size, size).png().toFile(`public/${file}`);

fs.writeFileSync('public/icon.svg', key);
await Promise.all([png(key, 192, 'icon-192.png'), png(key, 512, 'icon-512.png'), png(full(0.72), 512, 'icon-maskable.png'),
  png(full(0.9), 180, 'apple-touch-icon.png'), png(badge, 96, 'badge.png')]);
