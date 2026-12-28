import type { Platform } from '@zaphop/core';
import { makeAndroid } from './android';
import { kind, isPhone } from './detect';
import { openWebSink } from './files';
import { desktop } from './native';
import { store } from './store';

let lock: any;

const web: Platform = {
  app: 'web',
  kind,
  store,
  sleepsInBackground: isPhone,
  openSink: openWebSink,
  async writeClipboard(text) {
    if (!document.hasFocus()) return false;
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  },
  notify(title, body) {
    if (document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return;
    void navigator.serviceWorker?.ready.then((r) => r.showNotification(title, { body, icon: '/icon-192.png', tag: 'zaphop' }));
  },
  keepAwake(on) {
    if (on && !lock) (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }, () => {});
    if (!on && lock) { void lock.release(); lock = null; }
  },
};

/** The same interface runs everywhere; only this object changes. */
export async function choosePlatform(): Promise<Platform> {
  if (desktop) return (await import('./desktop')).makeDesktop(web, desktop);
  if ((window as any).Capacitor?.isNativePlatform?.()) return makeAndroid(web);
  return web;
}
