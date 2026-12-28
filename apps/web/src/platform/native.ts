import type { FileInfo, SavedFile } from '@zaphop/core';

/** What the Electron preload script exposes. See apps/desktop/src/preload.ts. */
export interface DesktopBridge {
  version: string;
  deviceName: string;
  writeClipboard(text: string): Promise<boolean>;
  /** Copies received files, so they paste into folders, chats and documents. */
  copyFiles(paths: string[]): Promise<boolean>;
  onClipboard(fn: (text: string) => void): void;
  sink: {
    open(id: string, files: FileInfo[]): Promise<void>;
    write(id: string, file: number, offset: number, data: Uint8Array): Promise<void>;
    finish(id: string): Promise<SavedFile[]>;
    abort(id: string): Promise<void>;
  };
  notify(title: string, body: string): void;
  reveal(path: string): void;
  /** An empty string when it worked. */
  openPath(path: string): Promise<string>;
  /** An address the page can load a received file from. Null when it is gone. */
  fileUrl(path: string): Promise<string | null>;
  /** A picture drawn by Windows, for formats browsers cannot show. */
  picture(path: string, size: number): Promise<string | null>;
  /** `path` is a one-off address the page can fetch. */
  onOpenFiles(fn: (files: { name: string; path: string; size: number }[]) => void): void;
  busy(on: boolean): void;
  getSettings(): Promise<DesktopSettings>;
  setSettings(s: Partial<DesktopSettings>): Promise<DesktopSettings>;
  pickFolder(): Promise<DesktopSettings>;
  offline: { start(): Promise<OfflineInfo>; stop(): Promise<void>; onEvent(fn: (e: OfflineEvent) => void): void; publish(text: string): void };
}
export interface DesktopSettings { startWithWindows: boolean; folder: string; paused: boolean }
export interface OfflineInfo { ssid: string | null; password: string | null; url: string; error?: string }
export type OfflineEvent = { type: 'text'; text: string } | { type: 'file'; name: string; path: string; size: number };

declare global {
  interface Window { zaphopDesktop?: DesktopBridge }
}
export const desktop = window.zaphopDesktop;
export const embedded = !!desktop || !!(window as any).Capacitor?.isNativePlatform?.();
