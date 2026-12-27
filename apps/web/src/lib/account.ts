/**
 * Optional accounts. The auth library is only downloaded once somebody signs
 * in, so people without an account never pay for it.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { HopError } from '@zaphop/core';
import { backend, hop } from './hop';

const FLAG = 'zaphop-auth';
let client: Promise<SupabaseClient> | undefined;
const load = () => (client ??= import('@supabase/supabase-js').then(({ createClient }) =>
  createClient(backend.url, backend.key, { auth: { storageKey: FLAG, flowType: 'pkce' } })));

const signedInBefore = () => { try { return !!localStorage.getItem(FLAG); } catch { return false; } };

export async function currentJwt(): Promise<string | null> {
  if (!signedInBefore()) return null;
  return (await (await load()).auth.getSession()).data.session?.access_token ?? null;
}

const friendly = (m: string) =>
  /already registered/i.test(m) ? 'That email already has an account. Sign in instead.'
  : /invalid login/i.test(m) ? 'Wrong email or password.'
  : /valid email|invalid format|email address/i.test(m) ? 'Check the email address.'
  : /password/i.test(m) ? 'Use a password with at least 8 characters.'
  : /rate|too many/i.test(m) ? 'Too many tries. Wait a minute, then try again.' : m;

export async function signUp(email: string, password: string, name: string) {
  const { error } = await (await load()).auth.signUp({ email, password, options: { data: { name } } });
  if (error) throw new Error(friendly(error.message));
  await link();
  hop.setPrefs({});
}
export async function signIn(email: string, password: string) {
  const { error } = await (await load()).auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendly(error.message));
  await link();
}
async function link() {
  await hop.api.rpc('link_account');
  await hop.refresh();
}
export async function signOut() {
  await hop.api.rpc('unlink_account');
  await (await load()).auth.signOut({ scope: 'local' });
  await hop.refresh();
}
export async function changePassword(password: string) {
  const { error } = await (await load()).auth.updateUser({ password });
  if (error) throw new Error(friendly(error.message));
}
export async function deleteAccount() {
  await hop.api.rpc('delete_account', {}, false);
  await (await load()).auth.signOut({ scope: 'local' }).catch(() => {});
  await hop.refresh();
}
/** True when this browser holds a live session, which account actions require. */
export const hasSession = async () => !!(await currentJwt());
export const needSession = async () => { if (!(await hasSession())) throw new HopError('sign_in'); };
