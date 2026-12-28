/**
 * Where the backend lives.
 *
 * Both values are public by design: the key only allows calling the zh_*
 * functions, and each of those checks a device token. Forks should point these
 * at their own Supabase project, either here or with VITE_SUPABASE_URL and
 * VITE_SUPABASE_KEY at build time.
 */
export const DEFAULT_BACKEND = {
  url: 'https://gunmrscpdbydjmbifvad.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd1bm1yc2NwZGJ5ZGptYmlmdmFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzOTE5MzMsImV4cCI6MjExMzk2NzkzM30.OAuZZS6aKOkg2JCvNmgSanEkPa2pjHn200LZWOl1nqI',
};

export const SITE = 'https://zaphop.netlify.app';
export const REPO = 'https://github.com/raheemxghumman/zaphop';

/** Always the newest release. The owner dashboard can point elsewhere. */
const latest = `${REPO}/releases/latest/download`;
export const DOWNLOADS = {
  windows: `${latest}/ZapHop-Setup.exe`,
  android: `${latest}/ZapHop.apk`,
  extension: `${latest}/ZapHop-Extension.zip`,
};
