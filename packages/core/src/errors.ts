/** Turns the server's short error codes into sentences a person can act on. */

const MESSAGES: Record<string, string> = {
  offline: 'No connection. Check your internet and try again.',
  bad_token: 'This device was removed. Set it up again to keep using ZapHop.',
  bad_code: 'That code is wrong or has expired. Make a new one on your other device.',
  slow_down: 'Too many tries. Wait a few minutes, then try again.',
  not_allowed: 'You need to be the owner to do that.',
  no_recipient: 'Nobody to send to yet. Add another device first.',
  too_big: 'That is too large to send this way.',
  relay_full: 'Too many files are waiting for devices that are offline. Try again once they arrive.',
  needs_direct: 'Files over 50 MB need both devices open and able to connect directly. Put them on the same Wi-Fi and try again.',
  declined: 'The other device declined.',
  no_answer: 'The other device did not answer. Open ZapHop there and try again.',
  lost: 'The connection dropped and could not be restored. Send it again.',
  sign_in: 'Sign in first.',
  not_found: 'This is no longer available. It may have expired or been used.',
  too_many: 'You have reached the limit of 30 workspaces.',
  empty: 'There is nothing to send.',
  storage: 'The file could not be stored. Try again.',
};

export class HopError extends Error {
  constructor(public code: string) {
    super(MESSAGES[code] ?? 'Something went wrong. Try again.');
    this.name = 'HopError';
  }
}

/** Postgres and the edge function both report codes inside a longer message. */
export function toHopError(raw: unknown): HopError {
  if (raw instanceof HopError) return raw;
  const text = String((raw as Error)?.message ?? raw);
  if (raw instanceof TypeError || /fetch|network|load failed/i.test(text)) return new HopError('offline');
  const known = Object.keys(MESSAGES).find((code) => text.includes(code));
  return new HopError(known ?? 'server');
}
