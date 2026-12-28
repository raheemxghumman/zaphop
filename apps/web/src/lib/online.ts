import { useSyncExternalStore } from 'react';

const watch = (f: () => void) => {
  addEventListener('online', f); addEventListener('offline', f);
  return () => { removeEventListener('online', f); removeEventListener('offline', f); };
};
export const useOnline = () => useSyncExternalStore(watch, () => navigator.onLine);
