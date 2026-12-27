import { useSyncExternalStore } from 'react';
import type { Prefs } from '@zaphop/core';
import { hop } from './hop';

const system = matchMedia('(prefers-color-scheme: dark)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const isDark = (t: Prefs['theme']) => t === 'dark' || (t === 'system' && system.matches);
export function applyTheme(theme: Prefs['theme']) {
  try { localStorage.setItem('zaphop-theme', theme); } catch { /* private mode */ }
  document.documentElement.dataset.theme = isDark(theme) ? 'dark' : 'light';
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
export const useDark = () => useSyncExternalStore(watchAttr, () => document.documentElement.dataset.theme === 'dark');
export const useReducedMotion = () => useSyncExternalStore(media(reduced), () => reduced.matches);
export const useWide = (min = 860) => {
  const q = matchMedia(`(min-width: ${min}px)`);
  return useSyncExternalStore(media(q), () => q.matches);
};
