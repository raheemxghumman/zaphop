import { useSyncExternalStore } from 'react';
import type { Prefs } from '@zaphop/core';
import { android } from '../platform/android';
import { hop } from './hop';

const system = matchMedia('(prefers-color-scheme: dark)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const isDark = (t: Prefs['theme']) => t === 'dark' || (t === 'system' && system.matches);
export function applyTheme(theme: Prefs['theme']) {
  try { localStorage.setItem('zaphop-theme', theme); } catch { /* private mode */ }
  document.documentElement.dataset.theme = isDark(theme) ? 'dark' : 'light';
  void android?.bars(isDark(theme)).catch(() => {});
}
export function watchTheme() {
  system.addEventListener('change', () => applyTheme(hop.snapshot.prefs.theme));
}

const media = (q: MediaQueryList) => (f: () => void) => { q.addEventListener('change', f); return () => q.removeEventListener('change', f); };
const watchAttr = (f: () => void) => {
  const m = new MutationObserver(f);
  m.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => m.disconnect();
};
/** Theme change that spreads from the button that was pressed, where supported. */
export function switchTheme(theme: Prefs['theme'], from?: { clientX: number; clientY: number }) {
  hop.setPrefs({ theme });
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || !from || reduced.matches) return applyTheme(theme);
  const { clientX: x, clientY: y } = from;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void doc.startViewTransition(() => applyTheme(theme)).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
export const useDark = () => useSyncExternalStore(watchAttr, () => document.documentElement.dataset.theme === 'dark');
export const useReducedMotion = () => useSyncExternalStore(media(reduced), () => reduced.matches);
export const useWide = (min = 860) => {
  const q = matchMedia(`(min-width: ${min}px)`);
  return useSyncExternalStore(media(q), () => q.matches);
};
