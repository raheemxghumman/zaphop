import { hop } from './hop';

export const pushPossible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Lets a closed phone hear about new things. */
export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them for ZapHop in your device settings.');
  const key = hop.snapshot.server?.config.vapid_key;
  if (!key) throw new Error('Notifications are not available right now.');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await hop.api.rpc('update_device', { p_push: sub.toJSON() });
  await hop.refresh();
}
export async function disablePush(): Promise<void> {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  await sub?.unsubscribe();
  await hop.api.rpc('update_device', { p_push: false });
  await hop.refresh();
}
