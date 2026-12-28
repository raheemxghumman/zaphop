import { oops, toast } from '../ui/bits';
import { hop } from './hop';

/**
 * Sends things that arrive from outside the page: the share sheet, or "Send to"
 * on Windows. Reads live state, so it is safe to call from long-lived listeners.
 */
export function sendHome(files: File[], text = '') {
  if ((hop.home?.members.length ?? 0) < 2) return toast('Add another device first, then share again.', { tone: 'bad' });
  if (files.length) void hop.sendFiles(files).catch(oops);
  if (text) void hop.sendText(text).then((r) => toast(r === 'sent' ? 'Sent' : 'No internet. It sends by itself when you’re back online.'), oops);
}
