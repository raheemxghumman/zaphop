/** Picks up what the phone's share sheet handed to the service worker. */
export async function takeShared(): Promise<{ text: string; files: File[] }> {
  const none = { text: '', files: [] as File[] };
  if (!('caches' in window) || !new URLSearchParams(location.search).has('shared')) return none;
  history.replaceState(null, '', location.pathname);
  const cache = await caches.open('zaphop-shared');
  const out = none;
  for (const req of await cache.keys()) {
    const res = (await cache.match(req))!;
    if (new URL(req.url).pathname.endsWith('/text')) out.text = await res.text();
    else out.files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'file'), { type: res.headers.get('content-type') ?? '' }));
    await cache.delete(req);
  }
  return out;
}
