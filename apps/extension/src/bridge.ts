import type { Snapshot } from '@zaphop/core';

/** What the popup may ask the background worker to do. */
export interface Commands {
  create(name: string, code?: string): void;
  sendText(text: string, to?: string): void;
  /** The files wait in shared storage under "outbox". */
  sendFiles(to?: string): void;
  invite(): string;
  removeEntry(id: string): void;
  copied(text: string): void;
  autoSend(on: boolean): void;
  reset(): void;
}
export type View = Snapshot & { deviceId: string; auto: boolean };

export async function ask<K extends keyof Commands>(what: K, ...args: Parameters<Commands[K]>): Promise<Awaited<ReturnType<Commands[K]>>> {
  const r = await chrome.runtime.sendMessage({ ask: what, args });
  if (r?.error) throw new Error(r.error);
  return r?.value;
}
