/** Shared vocabulary for every ZapHop app. */

export type DeviceKind = 'iphone' | 'ipad' | 'android' | 'windows' | 'mac' | 'linux' | 'browser';
export type AppKind = 'web' | 'desktop' | 'extension' | 'android';

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  app: AppKind;
  pubkey: JsonWebKey | null;
  self: boolean;
  online: boolean;
  lastSeen: string;
  /** An iPhone Shortcut is linked to this device. */
  shortcut: boolean;
}

export interface Member extends Device {
  role: 'owner' | 'member';
  /** Whose device this is, inside a shared workspace. */
  person: string | null;
}

/** "personal" is your own ecosystem; "shared" is a workspace with other people. */
export interface Space {
  id: string;
  name: string;
  kind: 'personal' | 'shared';
  role: 'owner' | 'member';
  members: Member[];
}

export interface Account {
  email: string;
  name: string | null;
  prefs: Partial<Prefs>;
  isOwner: boolean;
}

export interface PublicConfig {
  announcement?: string;
  shortcut_send_url?: string;
  shortcut_get_url?: string;
  windows_url?: string;
  android_url?: string;
  extension_url?: string;
  vapid_key?: string;
}

export interface ServerState {
  device: Device & { inbox: string; push: boolean };
  spaces: Space[];
  account: Account | null;
  config: PublicConfig;
  waiting: number;
}

export interface FileInfo {
  name: string;
  type: string;
  size: number;
}

/** An item as it arrives from the server. */
export interface InboxItem {
  id: string;
  spaceId: string;
  kind: 'text' | 'link' | 'file';
  body: string | null;
  meta: RelayMeta;
  size: number;
  auto: boolean;
  createdAt: string;
  from: { id: string; name: string; kind: DeviceKind };
}

/** Metadata stored next to a relayed file. Sealed files reveal nothing. */
export interface RelayMeta {
  sealed?: boolean;
  name?: string;
  type?: string;
  iv?: string;
  info?: Sealed;
  epk?: JsonWebKey;
  keys?: Record<string, Sealed>;
}

export interface Sealed {
  iv: string;
  ct: string;
}

export type Route = 'wifi' | 'internet' | 'relay';
export type EntryStatus = 'asking' | 'waiting' | 'connecting' | 'moving' | 'done' | 'failed' | 'canceled';

/** One row in the activity feed. Kept on this device only. */
export interface Entry {
  id: string;
  dir: 'in' | 'out';
  kind: 'text' | 'link' | 'file';
  spaceId: string;
  /** The other device or group, ready to display. */
  peer: { id: string | null; name: string; kind: DeviceKind };
  at: number;
  status: EntryStatus;
  text?: string;
  auto?: boolean;
  /** Chosen devices, kept while text waits for the internet. */
  to?: string[];
  files?: SavedFile[];
  size?: number;
  moved?: number;
  /** Bytes per second. */
  speed?: number;
  route?: Route;
  error?: string;
}

/** A file that finished arriving. Where it lives depends on the platform. */
export interface SavedFile extends FileInfo {
  /** Real path, on desktop. */
  path?: string;
  /** Key in the browser's private storage, on the web. */
  key?: string;
  /** Content URI, on Android. */
  uri?: string;
}

export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  /** Send what I copy to my own devices (desktop only). */
  autoSend: boolean;
  /** Put incoming text straight into this device's clipboard. */
  autoCopy: boolean;
  /** Accept files from my own devices without asking. */
  autoAccept: boolean;
  keepHistory: boolean;
  motion: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  autoSend: true,
  autoCopy: true,
  autoAccept: true,
  keepHistory: true,
  motion: true,
};
