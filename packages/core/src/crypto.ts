/**
 * End-to-end encryption for anything that has to rest on the server.
 *
 * Relayed files: a random AES-256-GCM key encrypts the file. That key is then
 * wrapped once per recipient, using ECDH (P-256) between a throwaway key and
 * the recipient device's public key.
 *
 * One-time links: the AES key travels in the link's #fragment, which browsers
 * never send to a server.
 */
import type { FileInfo, RelayMeta, Sealed } from './types';

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;
type Bytes = Uint8Array<ArrayBuffer>;

export const toB64 = (b: ArrayBuffer | Uint8Array): string => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64 = (s: string): Bytes =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The private half never leaves the device: it cannot be exported. */
export const newDeviceKeys = () => crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
export const exportPublic = (k: CryptoKey) => crypto.subtle.exportKey('jwk', k);

const newAesKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
const importAes = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);

async function lock(key: CryptoKey, data: Bytes): Promise<{ iv: Bytes; ct: ArrayBuffer }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data) };
}
const unlock = (key: CryptoKey, iv: Bytes, ct: BufferSource) => crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);

async function sealSmall(key: CryptoKey, data: Bytes): Promise<Sealed> {
  const { iv, ct } = await lock(key, data);
  return { iv: toB64(iv), ct: toB64(ct) };
}
const openSmall = async (key: CryptoKey, s: Sealed) => new Uint8Array(await unlock(key, fromB64(s.iv), fromB64(s.ct)));

async function sharedKey(priv: CryptoKey, pub: JsonWebKey) {
  const peer = await crypto.subtle.importKey('jwk', { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }, ECDH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, priv, 256);
  const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('zaphop relay v1') },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function sealFile(file: File, recipients: { id: string; pubkey: JsonWebKey }[]): Promise<{ blob: Blob; meta: RelayMeta }> {
  const key = await newAesKey();
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  const throwaway = await crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
  const keys: Record<string, Sealed> = {};
  for (const r of recipients) keys[r.id] = await sealSmall(await sharedKey(throwaway.privateKey, r.pubkey), raw);
  const { iv, ct } = await lock(key, new Uint8Array(await file.arrayBuffer()));
  const info: FileInfo = { name: file.name, type: file.type, size: file.size };
  return {
    blob: new Blob([ct]),
    meta: {
      sealed: true, iv: toB64(iv), keys, epk: await exportPublic(throwaway.publicKey),
      info: await sealSmall(key, new TextEncoder().encode(JSON.stringify(info))),
    },
  };
}

async function fileKey(meta: RelayMeta, deviceId: string, priv: CryptoKey) {
  const wrapped = meta.keys?.[deviceId];
  if (!wrapped || !meta.epk) throw new Error('not sealed for this device');
  return importAes(await openSmall(await sharedKey(priv, meta.epk), wrapped));
}

/** Reads the name and size without downloading the file. */
export async function openInfo(meta: RelayMeta, size: number, deviceId: string, priv: CryptoKey): Promise<FileInfo> {
  if (!meta.sealed) return { name: meta.name ?? 'File', type: meta.type ?? '', size };
  return JSON.parse(new TextDecoder().decode(await openSmall(await fileKey(meta, deviceId, priv), meta.info!)));
}

export async function openFile(bytes: Bytes, meta: RelayMeta, deviceId: string, priv: CryptoKey): Promise<ArrayBuffer> {
  if (!meta.sealed) return bytes.buffer;
  return unlock(await fileKey(meta, deviceId, priv), fromB64(meta.iv!), bytes);
}

// One-time links ------------------------------------------------------------

export type DropContent = { text: string } | FileInfo;

export async function sealDrop(content: { text: string } | File): Promise<{ sealed: string; blob: Blob | null; secret: string }> {
  const key = await newAesKey();
  const secret = toB64(await crypto.subtle.exportKey('raw', key));
  if (!(content instanceof File)) {
    return { sealed: JSON.stringify(await sealSmall(key, new TextEncoder().encode(JSON.stringify(content)))), blob: null, secret };
  }
  const { iv, ct } = await lock(key, new Uint8Array(await content.arrayBuffer()));
  const info = { name: content.name, type: content.type, size: content.size, iv: toB64(iv) };
  return {
    sealed: JSON.stringify(await sealSmall(key, new TextEncoder().encode(JSON.stringify(info)))),
    blob: new Blob([ct]), secret,
  };
}

export async function openDrop(sealed: string, secret: string): Promise<DropContent & { iv?: string }> {
  return JSON.parse(new TextDecoder().decode(await openSmall(await importAes(fromB64(secret)), JSON.parse(sealed))));
}
export async function openDropFile(bytes: Bytes, iv: string, secret: string): Promise<ArrayBuffer> {
  return unlock(await importAes(fromB64(secret)), fromB64(iv), bytes);
}
