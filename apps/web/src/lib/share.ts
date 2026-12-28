import { cleanCode, SITE, get, openDrop, openDropFile, put, sealDrop, type FileInfo } from '@zaphop/core';
import { embedded } from '../platform/native';
import { hop } from './hop';

/** Links must open for other people, so installed apps point at the website. */
export const origin = embedded ? SITE : location.origin;
export const joinLink = (code: string) => `${origin}/join/${code}`;

/** Accepts a bare code or a whole scanned link. */
export const codeFrom = (raw: string) => cleanCode(/\/join\/([^/?#]+)/.exec(raw)?.[1] ?? raw);

/** One-time link. The key stays behind the #, which never reaches a server. */
export async function makeDrop(content: { text: string } | File, onProgress?: (sent: number) => void): Promise<string> {
  const { sealed, blob, secret } = await sealDrop(content);
  const { code, url } = await hop.api.hop<{ code: string; url: string | null }>('/drop/begin', { sealed, size: blob?.size ?? 0 });
  if (blob && url) await put(url, blob, onProgress);
  await hop.api.rpc('drop_commit', { p_code: code });
  return `${origin}/d/${code}#${secret}`;
}

export async function takeDrop(code: string, secret: string, onProgress?: (got: number) => void) {
  const d = await hop.api.hop<{ sealed: string; size: number; url: string | null }>('/drop/take', { code });
  const content = await openDrop(d.sealed, secret);
  if ('text' in content) return content;
  const info = content as FileInfo & { iv: string };
  const raw = await get(d.url!, onProgress);
  return new File([await openDropFile(raw, info.iv, secret)], info.name, { type: info.type });
}
