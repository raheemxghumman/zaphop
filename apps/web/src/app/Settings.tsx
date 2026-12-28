import { REPO, type Prefs } from '@zaphop/core';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { changePassword, deleteAccount, hasSession, signOut } from '../lib/account';
import { hop, useHop } from '../lib/hop';
import { disablePush, enablePush, pushPossible } from '../lib/push';
import { switchTheme } from '../lib/theme';
import { Segmented } from '../ui/Segmented';
import { isApple, isInstalled } from '../platform/detect';
import { android, type AndroidInfo } from '../platform/android';
import { desktop, embedded, type DesktopSettings } from '../platform/native';
import { Icon } from '../ui/icons';
import { ConfirmButton, oops, toast, Toggle, useAction } from '../ui/bits';
import AccountForm from './AccountForm';

export default function Settings() {
  const { server, prefs } = useHop();
  const [name, setName] = useState(server!.device.name);
  const set = (p: Partial<Prefs>) => hop.setPrefs(p);
  const rename = () => {
    if (name.trim() && name !== server!.device.name) void hop.api.rpc('update_device', { p_name: name }).then(() => hop.refresh()).then(() => toast('Renamed'), oops);
  };
  return (
    <div className="page">
      <section className="block">
        <h2>This device</h2>
        <label className="field"><span>Name</span><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
        {desktop && <Toggle label="Send what I copy" hint="Every copy goes to your own devices. Copies marked secret by a password manager are skipped." on={prefs.autoSend} onChange={(autoSend) => set({ autoSend })} />}
        <Toggle label="Ready to paste" hint={embedded ? 'Text from your devices goes straight to the clipboard.' : 'Text from your devices goes straight to the clipboard while ZapHop is in front.'} on={prefs.autoCopy} onChange={(autoCopy) => set({ autoCopy })} />
        <Toggle label="Accept files from my devices" hint="Other people always need your OK." on={prefs.autoAccept} onChange={(autoAccept) => set({ autoAccept })} />
        <Toggle label="Keep a list of recent items" hint="Stored on this device only." on={prefs.keepHistory} onChange={(keepHistory) => set({ keepHistory })} />
        {!embedded && <PushToggle on={server!.device.push} />}
      </section>
      {desktop && <DesktopBlock />}
      {android && <AndroidBlock />}
      <section className="block">
        <h2>Look</h2>
        <Segmented label="Theme" value={prefs.theme} onChange={(t) => switchTheme(t, { clientX: innerWidth / 2, clientY: innerHeight / 2 })}
          options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <Toggle label="Show items moving between devices" on={prefs.motion} onChange={(motion) => set({ motion })} />
      </section>
      <AccountBlock />
      {isApple && <section className="block call"><div><h2>iPhone Shortcuts</h2><p>Send with a double tap on the back of the phone.</p></div><Link className="btn dark" to="/app/iphone">Set up</Link></section>}
      <Feedback />
      <section className="block">
        <h2>Start over</h2>
        <p className="muted">Signs this device out and clears everything ZapHop stored on it.</p>
        <ConfirmButton label="Reset this device" ask="Erase and sign out?" onYes={() => hop.api.rpc('remove', { p_space: hop.home!.id, p_device: hop.deviceId }).catch(() => {}).then(() => hop.wipe())} />
      </section>
      <p className="muted fine"><a href={REPO}>Source code</a> <Link to="/privacy">Privacy</Link> {server!.account?.isOwner && <Link to="/owner">Owner dashboard</Link>}</p>
    </div>
  );
}

function PushToggle({ on }: { on: boolean }) {
  const { busy, error, run } = useAction();
  if (!pushPossible()) return isApple && !isInstalled ? <p className="muted">To get notifications on this device, add ZapHop to your Home Screen first.</p> : null;
  return <><Toggle label="Notify me when ZapHop is closed" on={on || busy} onChange={(want) => void run(want ? enablePush : disablePush)} />{error && <p className="error" role="alert">{error}</p>}</>;
}

function DesktopBlock() {
  const [s, setS] = useState<DesktopSettings | null>(null);
  useEffect(() => { void desktop!.getSettings().then(setS); }, []);
  if (!s) return null;
  const change = (p: Partial<DesktopSettings>) => void desktop!.setSettings(p).then(setS, oops);
  return (
    <section className="block">
      <h2>Windows</h2>
      <Toggle label="Open when Windows starts" hint="Waits quietly in the tray." on={s.startWithWindows} onChange={(startWithWindows) => change({ startWithWindows })} />
      <div className="line"><span><b>Received files</b><small>{s.folder}</small></span><button className="btn small" onClick={() => void desktop!.pickFolder().then(setS, oops)}>Change</button></div>
      <Link className="btn small" to="/app/offline"><Icon name="wifi" />No internet mode</Link>
    </section>
  );
}

function AndroidBlock() {
  const [s, setS] = useState<AndroidInfo | null>(null);
  useEffect(() => { void android!.info().then(setS); }, []);
  if (!s) return null;
  return (
    <section className="block">
      <h2>Android</h2>
      <Toggle label="Receive when ZapHop is closed" hint="Text is ready to paste without opening the app. Android shows a quiet notification for it." on={s.background}
        onChange={(background) => { setS({ ...s, background }); void android!.background(background); if (background) void android!.askNotices(); }} />
      {s.tile && <div className="line"><span><b>Send button in Quick Settings</b><small>Swipe down and tap it to send what you copied.</small></span><button className="btn small" onClick={() => void android!.addTile().catch(oops)}>Add</button></div>}
      <p className="muted">You can also select text in any app and pick ZapHop from the menu, or share to ZapHop.</p>
    </section>
  );
}

function AccountBlock() {
  const { server } = useHop();
  const account = server!.account;
  const [session, setSession] = useState(true);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => { void hasSession().then(setSession); }, [account]);
  if (!account) {
    return (
      <section className="block">
        <h2>Account <small>optional</small></h2>
        <p className="muted">Everything works without one. With an account, your devices, workspaces and settings survive a lost or stolen phone: sign in on a new one and they’re back.</p>
        <AccountForm onDone={() => toast('Your devices are saved to your account')} />
      </section>
    );
  }
  return (
    <section className="block">
      <h2>Account</h2>
      <p>{account.name ? `${account.name}, ` : ''}{account.email}</p>
      {!session ? <><p className="muted">This device joined through another one. Sign in here to manage the account.</p><AccountForm start="in" onDone={() => setSession(true)} /></> : (
        <>
          <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(() => changePassword(password)).then((ok) => { if (ok) { setPassword(''); toast('Password changed'); } }); }}>
            <label className="field"><span>New password</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <button className="btn" disabled={busy || password.length < 8}>Change</button>
          </form>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <ConfirmButton label="Sign out everywhere else" ask="Sign out all others?" onYes={() => hop.api.rpc<number>('lock_others').then(async (n) => { await hop.refresh(); toast(`${n} signed out`); }, oops)} />
            <ConfirmButton label="Sign out" ask="Sign out here?" onYes={() => signOut().catch(oops)} />
            <ConfirmButton label="Delete account" ask="Delete it for good?" onYes={() => deleteAccount().then(() => toast('Account deleted'), oops)} />
          </div>
        </>
      )}
    </section>
  );
}

function Feedback() {
  const [body, setBody] = useState('');
  const [contact, setContact] = useState('');
  const { busy, error, run } = useAction();
  return (
    <section className="block">
      <h2>Tell us what’s wrong</h2>
      <form onSubmit={(e) => { e.preventDefault(); void run(() => hop.api.rpc('feedback', { p_body: body, p_contact: contact || null })).then((ok) => { if (ok) { setBody(''); toast('Thanks. We read every one.'); } }); }}>
        <label className="field"><span>Message</span><textarea className="input" rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <label className="field"><span>Email, if you want a reply</span><input className="input" type="email" value={contact} onChange={(e) => setContact(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={busy || !body.trim()}>Send</button>
      </form>
    </section>
  );
}
