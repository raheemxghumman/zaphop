/** Small display helpers shared by every interface. */

export function bytes(n: number): string {
  if (n < 1000) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do { n /= 1000; i++; } while (n >= 999.5 && i < units.length - 1);
  return `${n >= 100 ? Math.round(n) : n >= 10 ? n.toFixed(1).replace(/\.0$/, '') : n.toFixed(1)} ${units[i]}`;
}

export function ago(at: number | string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(at).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} d ago`;
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function timeLeft(total: number, moved: number, speed: number): string {
  if (!speed) return '';
  const s = (total - moved) / speed;
  if (s < 2) return 'almost done';
  if (s < 60) return `${Math.ceil(s)} s left`;
  if (s < 3600) return `${Math.ceil(s / 60)} min left`;
  return `${(s / 3600).toFixed(1)} h left`;
}

/** Shows pairing codes in readable halves: K7M 2QX. */
export const spaced = (code: string) => code.replace(new RegExp(`(.{${code.length === 6 ? 3 : 4}})(?=.)`, 'g'), '$1 ');
