import '../app/app.css';
import './owner.css';
import { ago, bytes, type PublicConfig } from '@zaphop/core';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import AccountForm from '../app/AccountForm';
import Welcome from '../app/Welcome';
import { hasSession } from '../lib/account';
import { hop, useHop } from '../lib/hop';
import { kindLabel } from '../platform/detect';
import { Icon, Mark, type IconName } from '../ui/icons';
import { Columns, Bars, type Point } from '../ui/charts';
import { oops, toast, Toasts, useAction } from '../ui/bits';

interface Stats {
  totals: Record<'devices' | 'online' | 'activeDay' | 'activeWeek' | 'accounts' | 'personalSpaces' | 'multiDevice' | 'sharedSpaces' | 'shortcuts', number>;
  allTime: Record<string, number>;
  daily: { day: string; m: Record<string, number> }[];
  kinds: Record<string, number>;
  apps: Record<string, number>;
  health: { waitingItems: number; relayBytes: number; trash: number; dbBytes: number };
  accounts: { email: string; name: string | null; createdAt: string; lastSignIn: string | null; isOwner: boolean; devices: number }[];
  feedback: { id: number; body: string; contact: string | null; handled: boolean; createdAt: string }[];
  config: PublicConfig;
}

/** Only the owner gets past the door. The server checks again on every call. */
export default function Owner() {
  const { phase, server } = useHop();
  const [session, setSession] = useState<boolean | null>(null);
  const [code, setCode] = useState('');
  const claim = useAction();
  useEffect(() => { void hasSession().then(setSession); }, [server?.account]);

  if (phase === 'loading' || session === null) return <div className="splash"><Mark size={64} /></div>;
  if (phase === 'new') return <><Welcome /><Toasts /></>;
  if (server?.account?.isOwner && session) return <><Dashboard /><Toasts /></>;
  return (
    <div className="welcome"><div className="welcome-card">
      <Mark size={60} /><h1>Owner dashboard</h1>
      {!session ? <AccountForm start="in" onDone={() => setSession(true)} /> : (
        <form onSubmit={(e) => { e.preventDefault(); void claim.run(async () => {
          if (!(await hop.api.rpc<boolean>('claim_owner', { p_code: code.trim() }, false))) throw new Error('That owner code is wrong or already used.');
          await hop.refresh();
        }); }}>
          <label className="field"><span>Owner code</span><input className="input" value={code} autoComplete="off" onChange={(e) => setCode(e.target.value)} /><small>Works once, for one account.</small></label>
          {claim.error && <p className="error" role="alert">{claim.error}</p>}
          <button className="key volt wide" disabled={claim.busy || !code.trim()}>Unlock</button>
        </form>
      )}
      <Link className="textlink" to="/app">Back to ZapHop</Link>
    </div><Toasts /></div>
  );
}

const RANGES = [7, 30, 90] as const;
const APP = { web: 'Website', desktop: 'Windows app', android: 'Android app', extension: 'Extension' } as Record<string, string>;

function Dashboard() {
  const [days, setDays] = useState<number>(30);
  const [s, setS] = useState<Stats | null>(null);
  const { error, run } = useAction();
  const load = useCallback(() => run(async () => setS(await hop.api.rpc<Stats>('admin_stats', { p_days: days }, false))), [days]);
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 60_000); return () => clearInterval(t); }, [load]);
  if (!s) return <div className="splash"><Mark size={64} />{error && <p className="error">{error}</p>}</div>;

  const series = (...keys: string[]): Point[] => s.daily.map((d) => ({ day: d.day, value: keys.reduce((n, k) => n + (d.m[k] ?? 0), 0) }));
  const all = (k: string) => s.allTime[k] ?? 0;
  const files = all('files_direct') + all('files_relay');
  const open = s.feedback.filter((f) => !f.handled).length;
  return (
    <div className="owner">
      <header className="owner-top">
        <Link to="/app" className="brand" aria-label="Back to ZapHop"><Mark size={36} /></Link>
        <h1>Owner dashboard</h1>
        <div className="seg" role="radiogroup" aria-label="Time range">
          {RANGES.map((r) => <button key={r} role="radio" aria-checked={days === r} className={`key small ${days === r ? 'cobalt down' : ''}`} onClick={() => setDays(r)}>{r} days</button>)}
        </div>
      </header>

      <section className="now">
        <Figure icon="bolt" n={s.totals.online} label="devices online now" big />
        <Figure n={s.totals.activeDay} label="active in 24 hours" />
        <Figure n={s.totals.activeWeek} label="active in 7 days" />
        <Figure n={s.totals.devices} label="devices in total" />
        <Figure n={s.totals.multiDevice} label="people with 2 or more devices" />
        <Figure n={s.totals.accounts} label="accounts" />
        <Figure n={s.totals.sharedSpaces} label="workspaces" />
        <Figure n={s.totals.shortcuts} label="iPhones with Shortcuts" />
      </section>

      <div className="charts">
        <Columns title="Texts sent" data={series('text', 'text_auto')} />
        <Columns title="Files sent" data={series('files_direct', 'files_relay')} />
        <Columns title="Data moved" data={series('bytes_direct', 'bytes_relay')} format={bytes} />
        <Columns title="New devices" data={series('devices')} />
        <Columns title="Devices paired" data={series('pairings')} />
        <Columns title="New accounts" data={series('signups')} />
      </div>

      <div className="charts two">
        <Bars title="Devices by type" data={Object.entries(s.kinds).map(([k, n]) => [kindLabel[k as keyof typeof kindLabel] ?? k, n])} />
        <Bars title="Devices by app" data={Object.entries(s.apps).map(([k, n]) => [APP[k] ?? k, n])} />
        <section className="block">
          <h2>Since launch</h2>
          <dl>
            <Row k="Texts" v={(all('text') + all('text_auto')).toLocaleString()} />
            <Row k="Files" v={files.toLocaleString()} />
            <Row k="Files that went directly" v={files ? `${Math.round((all('files_direct') / files) * 100)}%` : 'None yet'} />
            <Row k="Data moved" v={bytes(all('bytes_direct') + all('bytes_relay'))} />
            <Row k="One-time links" v={all('drops').toLocaleString()} />
            <Row k="iPhone Shortcut gets" v={all('shortcut_get').toLocaleString()} />
          </dl>
        </section>
        <section className="block">
          <h2>Limits of the free plan</h2>
          <Limit label="Database" used={s.health.dbBytes} max={500e6} />
          <Limit label="Files waiting for delivery" used={s.health.relayBytes} max={1e9} />
          <dl><Row k="Items waiting for a device" v={s.health.waitingItems.toLocaleString()} /><Row k="Files queued for deletion" v={s.health.trash.toLocaleString()} /></dl>
        </section>
      </div>

      <section className="block">
        <h2>Feedback {open > 0 && <small>{open} new</small>}</h2>
        {!s.feedback.length && <p className="muted">Nobody has written yet.</p>}
        <ul className="people">
          {s.feedback.map((f) => (
            <li key={f.id} className={f.handled ? 'handled' : ''}>
              <span><p className="said">{f.body}</p><small>{ago(f.createdAt)}{f.contact && <>, <a href={`mailto:${f.contact}`}>{f.contact}</a></>}</small></span>
              <button className="key small" onClick={() => void hop.api.rpc('admin_feedback', { p_id: f.id, p_handled: !f.handled }, false).then(load, oops)}>{f.handled ? 'Reopen' : 'Done'}</button>
            </li>
          ))}
        </ul>
      </section>

      <Config config={s.config} onSaved={load} />

      <section className="block">
        <h2>Accounts <small>latest 100</small></h2>
        <div className="scroll"><table>
          <thead><tr><th>Email</th><th>Name</th><th>Devices</th><th>Joined</th><th>Last sign-in</th></tr></thead>
          <tbody>{s.accounts.map((a) => <tr key={a.email}><td>{a.email}{a.isOwner && ' (you)'}</td><td>{a.name}</td><td>{a.devices}</td><td>{ago(a.createdAt)}</td><td>{a.lastSignIn ? ago(a.lastSignIn) : ''}</td></tr>)}</tbody>
        </table></div>
      </section>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: ReactNode }) => <div><dt>{k}</dt><dd>{v}</dd></div>;
const Figure = ({ n, label, icon, big }: { n: number; label: string; icon?: IconName; big?: boolean }) => (
  <div className={big ? 'figure big' : 'figure'}>{icon && <Icon name={icon} size={30} fill />}<b>{n.toLocaleString()}</b><span>{label}</span></div>
);
function Limit({ label, used, max }: { label: string; used: number; max: number }) {
  const part = Math.min(1, used / max);
  return (
    <div className="limit">
      <p><b>{label}</b><span>{bytes(used)} of {bytes(max)}{part > 0.8 && ', nearly full'}</span></p>
      <div className="bar" role="meter" aria-label={label} aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${Math.max(part, 0.004)})`, background: part > 0.8 ? 'var(--red)' : undefined }} /></div>
    </div>
  );
}

const FIELDS: [keyof PublicConfig, string, string][] = [
  ['announcement', 'Announcement', 'Shown to everyone at the top of the app. Leave empty to hide it.'],
  ['shortcut_send_url', 'Zap Shortcut link', 'The iCloud link of your “Zap” Shortcut.'],
  ['shortcut_get_url', 'Hop Shortcut link', 'The iCloud link of your “Hop” Shortcut.'],
  ['windows_url', 'Windows download', ''], ['android_url', 'Android download', ''], ['extension_url', 'Extension link', ''],
];
function Config({ config, onSaved }: { config: PublicConfig; onSaved: () => unknown }) {
  const [v, setV] = useState(config);
  const { busy, error, run } = useAction();
  const changed = FIELDS.filter(([k]) => (v[k] ?? '') !== (config[k] ?? ''));
  return (
    <section className="block">
      <h2>What everyone sees</h2>
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => {
        for (const [k] of changed) await hop.api.rpc('admin_config', { p_key: k, p_value: v[k] ?? '' }, false);
        await onSaved();
      }).then((ok) => ok && toast('Live now')); }}>
        {FIELDS.map(([k, label, hint]) => <label key={k} className="field"><span>{label}</span><input className="input" type={k === 'announcement' ? 'text' : 'url'} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{hint && <small>{hint}</small>}</label>)}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="key cobalt" disabled={busy || !changed.length}>Save</button>
      </form>
    </section>
  );
}
