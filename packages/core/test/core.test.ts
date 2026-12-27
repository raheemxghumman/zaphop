import { describe, expect, it } from 'vitest';
import { cleanCode } from '../src/api';
import { exportPublic, newDeviceKeys, openDrop, openDropFile, openFile, openInfo, sealDrop, sealFile } from '../src/crypto';
import { toHopError } from '../src/errors';
import { bytes, spaced, timeLeft } from '../src/format';
import { Meter, planSegments, SEGMENT } from '../src/transfer';

const content = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
const file = new File([content], 'trip photo.jpg', { type: 'image/jpeg' });

describe('sealed relay files', () => {
  it('opens for each recipient and nobody else', async () => {
    const [a, b, stranger] = await Promise.all([newDeviceKeys(), newDeviceKeys(), newDeviceKeys()]);
    const { blob, meta } = await sealFile(file, [
      { id: 'a', pubkey: await exportPublic(a.publicKey) }, { id: 'b', pubkey: await exportPublic(b.publicKey) }]);
    const raw = new Uint8Array(await blob.arrayBuffer());
    expect(JSON.stringify(meta)).not.toContain('trip');
    for (const [id, k] of [['a', a], ['b', b]] as const) {
      expect((await openInfo(meta, 0, id, k.privateKey)).name).toBe('trip photo.jpg');
      expect(new Uint8Array(await openFile(raw, meta, id, k.privateKey))).toEqual(content);
    }
    await expect(openFile(raw, meta, 'a', stranger.privateKey)).rejects.toThrow();
    raw[10]! ^= 1;
    await expect(openFile(raw, meta, 'a', a.privateKey)).rejects.toThrow();
  });
  it('keeps the private key on the device', async () => {
    const k = await newDeviceKeys();
    await expect(crypto.subtle.exportKey('jwk', k.privateKey)).rejects.toThrow();
  });
});

describe('one-time links', () => {
  it('round-trips text and files with the secret from the link', async () => {
    const t = await sealDrop({ text: 'héllo 🐇' });
    expect(await openDrop(t.sealed, t.secret)).toEqual({ text: 'héllo 🐇' });
    const f = await sealDrop(file);
    const info = (await openDrop(f.sealed, f.secret)) as { name: string; iv: string };
    expect(info.name).toBe('trip photo.jpg');
    const raw = new Uint8Array(await f.blob!.arrayBuffer());
    expect(new Uint8Array(await openDropFile(raw, info.iv, f.secret))).toEqual(content);
    await expect(openDrop(t.sealed, f.secret)).rejects.toThrow();
  });
});

describe('segments', () => {
  it('covers every byte once and skips empty files', () => {
    const files = [{ size: 0 }, { size: SEGMENT }, { size: SEGMENT * 2 + 5 }];
    const plan = planSegments(files);
    expect(plan.map((s) => s.size)).toEqual([SEGMENT, SEGMENT, SEGMENT, 5]);
    expect(plan.every((s) => s.file > 0)).toBe(true);
  });
  it('measures speed over a moving window', () => {
    const m = new Meter();
    m.rate(0, 0);
    expect(m.rate(2_000_000, 1000)).toBe(2_000_000);
  });
});

describe('words on screen', () => {
  it('formats sizes, codes and time', () => {
    expect([bytes(12), bytes(1500), bytes(48_000_000), bytes(999_999)]).toEqual(['12 B', '1.5 KB', '48 MB', '1.0 MB']);
    expect([spaced('K7M2QX'), spaced('ABCDEFGHJK')]).toEqual(['K7M 2QX', 'ABCD EFGH JK']);
    expect(cleanCode(' k7m-2qx ')).toBe('K7M2QX');
    expect(timeLeft(100, 0, 10)).toBe('10 s left');
  });
  it('explains server errors', () => {
    expect(toHopError({ message: 'P0001: bad_token' }).code).toBe('bad_token');
    expect(toHopError(new TypeError('Failed to fetch')).code).toBe('offline');
  });
});
