import { DEFAULT_BACKEND, HopClient } from '@zaphop/core';
import { useSyncExternalStore } from 'react';
import { choosePlatform } from '../platform';
import { tidyFiles } from '../platform/files';
import { desktop } from '../platform/native';
import { currentJwt } from './account';

export const backend = {
  url: import.meta.env.VITE_SUPABASE_URL || DEFAULT_BACKEND.url,
  key: import.meta.env.VITE_SUPABASE_KEY || DEFAULT_BACKEND.key,
};

/** The single client for this window. Created once, before React renders. */
export let hop: HopClient;

export async function startHop() {
  hop = new HopClient(backend, await choosePlatform());
  hop.api.getJwt = currentJwt;
  desktop?.onClipboard((text) => { hop.clipboardChanged(text); desktop!.offline.publish(text); });

  document.addEventListener('visibilitychange', () => (document.hidden ? hop.sleep() : hop.wake()));
  window.addEventListener('online', () => hop.wake());

  await onlyOneWindow();
  void hop.init().then(() => tidyFiles(new Set(
    hop.snapshot.entries.filter((e) => e.files && Date.now() - e.at < 3 * 86_400_000).map((e) => e.id))));
}

/**
 * Two tabs sharing one identity would race for the same items, so the newest
 * window takes over and older ones pause.
 */
let paused = false;
const pausedListeners = new Set<() => void>();
async function onlyOneWindow() {
  if (!navigator.locks) return;
  const take = () => new Promise<void>((ready) => {
    navigator.locks.request('zaphop', { steal: true }, () => { ready(); return new Promise(() => {}); })
      .catch(() => { paused = true; hop.pause(); pausedListeners.forEach((f) => f()); });
  });
  takeOver = async () => { await take(); paused = false; pausedListeners.forEach((f) => f()); hop.resume(); };
  await take();
}
export let takeOver = async () => {};
export const usePaused = () =>
  useSyncExternalStore((f) => { pausedListeners.add(f); return () => pausedListeners.delete(f); }, () => paused);

export const useHop = () => useSyncExternalStore(hop.subscribe, () => hop.snapshot);
