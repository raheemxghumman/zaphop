/**
 * Keeps this browser connected, even with every window's ZapHop closed.
 * Chrome keeps the worker alive while its connection is active; an alarm
 * brings it back if it was stopped anyway.
 */
import { DEFAULT_BACKEND, HopClient, toHopError, type Platform } from '@zaphop/core';
import { store } from '../../web/src/platform/store';
import type { Commands } from './bridge';

let opening: Promise<void> | undefined;
async function hidden<T>(message: object): Promise<T> {
  if (!(await chrome.offscreen.hasDocument())) {
    opening ??= chrome.offscreen.createDocument({
      url: 'offscreen.html', reasons: ['CLIPBOARD', 'BLOBS'] as chrome.offscreen.Reason[], justification: 'Reads and writes the clipboard, and saves received files.',
    }).finally(() => { opening = undefined; });
    await opening;
  }
  return chrome.runtime.sendMessage(message);
}
const say = (title: string, message: string) => chrome.notifications.create({ type: 'basic', iconUrl: 'icon-128.png', title, message });

const platform: Platform = {
  app: 'extension',
  kind: /Mac/.test(navigator.userAgent) ? 'mac' : /Windows/.test(navigator.userAgent) ? 'windows' : /Linux|CrOS/.test(navigator.userAgent) ? 'linux' : 'browser',
  store,
  writeClipboard: (text) => hidden<boolean>({ offscreen: 'copy', text }),
  notify: say,
  async openSink(id, files) {
    const parts = files.map((f) => new Uint8Array(f.size));
    return {
      write: async (i, at, data) => { parts[i]!.set(data, at); },
      abort: async () => {},
      async finish() {
        const cache = await caches.open('received');
        for (const [i, f] of files.entries()) {
          const key = `https://received/${id}/${i}`;
          await cache.put(key, new Response(new Blob([parts[i]!], { type: f.type })));
          const url = await hidden<string>({ offscreen: 'address', key });
          await chrome.downloads.download({ url, filename: `ZapHop/${f.name.replace(/[\\/:*?"<>|~\x00-\x1f]/g, '_').replace(/^\.+/, '') || 'file'}` });
        }
        return files;
      },
    };
  },
};

const hop = new HopClient(DEFAULT_BACKEND, platform);
const ready = hop.init();

// Popup -------------------------------------------------------------------------

const ports = new Set<chrome.runtime.Port>();
let auto = false;
const isAuto = async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['copy'] })).length > 0;
const view = () => ({ ...hop.snapshot, deviceId: hop.deviceId, auto });
hop.subscribe(() => ports.forEach((p) => p.postMessage(view())));
chrome.runtime.onConnect.addListener((p) => {
  ports.add(p);
  p.onDisconnect.addListener(() => ports.delete(p));
  void ready.then(async () => { auto = await isAuto(); p.postMessage(view()); void hop.refresh().catch(() => {}); });
});

const commands: { [K in keyof Commands]: (...a: Parameters<Commands[K]>) => Promise<unknown> | unknown } = {
  async create(name, code) {
    if (code) await hop.api.peekInvite(code);
    if (!hop.deviceId) await hop.create(name);
    if (code) { await hop.api.join(code); await hop.refresh(); }
  },
  sendText: (text, to) => hop.sendText(text, { to: to ? [to] : undefined }),
  async sendFiles(to) {
    const files = (await store.get<File[]>('outbox')) ?? [];
    await store.set('outbox', []);
    void hop.sendFiles(files, { to: to ? [to] : undefined }).catch(() => {});
  },
  invite: async () => (await hop.api.invite()).code,
  removeEntry: (id) => hop.removeEntry(id),
  copied: (text) => { hop.lastClipboard = text; },
  async autoSend(on) {
    if (on !== await isAuto()) {
      if (on) await chrome.scripting.registerContentScripts([{ id: 'copy', js: ['copy.js'], matches: ['https://*/*', 'http://*/*'], allFrames: true, runAt: 'document_start' }]).catch(() => {}); // already there
      else await chrome.scripting.unregisterContentScripts({ ids: ['copy'] });
    }
    auto = on;
    hop.setPrefs({ autoSend: true });
  },
  async reset() {
    await hop.api.rpc('remove', { p_space: hop.home!.id, p_device: hop.deviceId }).catch(() => {});
    await hop.wipe();
  },
};

chrome.runtime.onMessage.addListener((m, _from, reply) => {
  if (m.copied) return void ready.then(() => hop.clipboardChanged(m.copied));
  const run = commands[m.ask as keyof Commands] as ((...a: unknown[]) => unknown) | undefined;
  if (!run) return;
  void ready.then(() => run(...m.args)).then((value) => reply({ value: typeof value === 'string' ? value : undefined }), (e) => reply({ error: toHopError(e).message }));
  return true;
});

// Chrome's permission prompt closes the popup, so the answer is handled here.
chrome.permissions.onAdded.addListener((p) => { if (p.origins?.length) void ready.then(() => commands.autoSend(true)); });

// Menus and shortcuts ---------------------------------------------------------------

async function send(text: string | undefined) {
  await ready;
  if (hop.snapshot.phase !== 'ready' || (hop.home?.members.length ?? 0) < 2) return say('Add another device first', 'Click the ZapHop icon to connect one.');
  if (!text?.trim()) return say('Nothing copied', 'Copy some text and try again.');
  await hop.sendText(text).then((r) => {
    if (r === 'waiting') return say('No internet', 'It sends by itself when you’re back online.');
    void chrome.action.setBadgeText({ text: '✓' });
    setTimeout(() => void chrome.action.setBadgeText({ text: '' }), 1800);
  }, (e) => say('Not sent', toHopError(e).message));
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.action.setBadgeBackgroundColor({ color: '#ff5a1f' });
  chrome.contextMenus.removeAll(() => {
    const add = (id: string, title: string, contexts: string[]) => chrome.contextMenus.create({ id, title, contexts: contexts as any });
    add('text', 'Send “%s” to my devices', ['selection']);
    add('link', 'Send this link to my devices', ['link']);
    add('image', 'Send this picture to my devices', ['image']);
    add('page', 'Send this page to my devices', ['page']);
  });
});
chrome.contextMenus.onClicked.addListener(async (i) => {
  if (i.menuItemId === 'text') return send(i.selectionText);
  if (i.menuItemId === 'link') return send(i.linkUrl);
  if (i.menuItemId === 'page') return send(i.pageUrl);
  await ready;
  try {
    const blob = await (await fetch(i.srcUrl!)).blob();
    const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') ?? 'png';
    await hop.sendFiles([new File([blob], `picture.${ext}`, { type: blob.type })]);
  } catch { await send(i.srcUrl); /* The site does not share its pictures, so send the address. */ }
});
chrome.commands.onCommand.addListener(async (c) => {
  if (c === 'send-clipboard') void send(await hidden<string>({ offscreen: 'paste' }));
});

void chrome.alarms.create('wake', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => void ready);
chrome.runtime.onStartup.addListener(() => void ready);
