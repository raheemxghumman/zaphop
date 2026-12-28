import './landing.css';
import { DOWNLOADS, REPO, type DeviceKind, type PublicConfig } from '@zaphop/core';
import { motion, useScroll } from 'motion/react';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useConfig } from '../lib/config';
import { useHop } from '../lib/hop';
import { switchTheme, useDark } from '../lib/theme';
import { kind as here } from '../platform/detect';
import { Icon, Mark, type IconName } from '../ui/icons';
import { Segmented } from '../ui/Segmented';
import Demo from './landing/Demo';
import FileRoutes from './landing/Routes';
import Team from './landing/Team';

export default function Landing() {
  const config = useConfig();
  const { phase } = useHop();
  const { scrollYProgress } = useScroll();
  const main = primary(config);
  return (
    <div className="landing">
      <header className="nav"><div>
        <Link to="/" className="brand"><Mark size={34} />ZapHop</Link>
        <nav aria-label="Sections"><a href="#how">How to use it</a><a href="#files">Files</a><a href="#teams">Teams</a><a href="#privacy">Privacy</a><a href="#get">Download</a></nav>
        <div className="nav-end"><ThemeButton /><Link to="/app" className="btn small dark">{phase === 'ready' ? 'Open ZapHop' : 'Open in browser'}</Link></div>
        <motion.i className="read" style={{ scaleX: scrollYProgress }} />
      </div></header>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <h1>Copy here.<br />Paste there.</h1>
            <p>Copy on your phone and it’s ready to paste on your laptop. Send files of any size between them. Works across iPhone, Android, Windows, Mac and Linux.</p>
            <div className="row">{main}<Link to="/app" className="btn">Use it in the browser</Link></div>
            <ul className="facts"><li><Icon name="check" size={17} weight="bold" />Free and open source</li><li><Icon name="check" size={17} weight="bold" />No account needed</li><li><Icon name="check" size={17} weight="bold" />Works across different networks</li></ul>
          </div>
          <Demo />
        </section>
        <HowTo />
        <section id="files" className="files"><div>
          <header><h2>Files take the fastest road</h2><p>ZapHop picks it for you. If the connection drops halfway, the transfer carries on from where it stopped.</p></header>
          <FileRoutes />
        </div></section>
        <section id="teams" className="teams">
          <div><h2>Share with your team, only when you say so</h2>
            <p>Make a workspace, send a link, and everyone adds the devices they want. What you copy stays between your own devices. Other people only get what you send them.</p>
            <Link to="/app/people" className="btn">Make a workspace<Icon name="send" size={18} className="go" /></Link></div>
          <Team />
        </section>
        <Privacy />
        <GetIt config={config} />
      </main>
      <footer><div>
        <Link to="/" className="brand"><Mark size={30} />ZapHop</Link>
        <nav><a href={REPO}>Source code</a><Link to="/privacy">Privacy policy</Link><Link to="/app">Open the app</Link></nav>
        <p>MIT licensed.</p>
      </div></footer>
    </div>
  );
}

function ThemeButton() {
  const dark = useDark();
  return <button className="btn small square" aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={(e: MouseEvent) => switchTheme(dark ? 'light' : 'dark', e)}><Icon name={dark ? 'sun' : 'moon'} size={19} /></button>;
}

function primary(c: PublicConfig): ReactNode {
  if (here === 'windows') return <a className="btn primary" href={c.windows_url || DOWNLOADS.windows}><Icon name="winlogo" weight="fill" />Download for Windows</a>;
  if (here === 'android') return <a className="btn primary" href={c.android_url || DOWNLOADS.android}><Icon name="robot" weight="fill" />Download for Android</a>;
  if (here === 'iphone' || here === 'ipad') return <Link className="btn primary" to="/app/iphone"><Icon name="apple" weight="fill" />Set up this {here === 'ipad' ? 'iPad' : 'iPhone'}</Link>;
  return <Link className="btn primary" to="/app">Start now<Icon name="send" size={18} className="go" /></Link>;
}

/* How to use it: any pair of devices, both directions at once -------------- */

type Pick = 'iphone' | 'windows' | 'android' | 'mac';
const DEVICES: { id: Pick; name: string; logo: IconName }[] = [
  { id: 'iphone', name: 'iPhone', logo: 'apple' }, { id: 'windows', name: 'Windows', logo: 'winlogo' }, { id: 'android', name: 'Android', logo: 'robot' }, { id: 'mac', name: 'Mac', logo: 'apple' }];
interface Step { keys?: string[]; icon?: IconName; text: string }
const COPY: Record<Pick, Step[]> = {
  iphone: [{ icon: 'copy', text: 'Copy as usual' }, { icon: 'iphone', text: 'Double-tap the back of the phone' }],
  windows: [{ keys: ['Ctrl', 'C'], text: 'Copy as usual. Done' }],
  android: [{ icon: 'text', text: 'Select the text' }, { icon: 'hop', text: 'Tap ZapHop in the pop-up menu' }],
  mac: [{ keys: ['⌘', 'C'], text: 'Copy as usual' }, { icon: 'hop', text: 'Click ZapHop in the browser' }],
};
const PASTE: Record<Pick, Step[]> = {
  iphone: [{ icon: 'hop', text: 'Press the Action Button' }, { icon: 'paste', text: 'Paste' }],
  windows: [{ keys: ['Ctrl', 'V'], text: 'Paste. It’s already there' }],
  android: [{ icon: 'paste', text: 'Paste. It’s already there' }],
  mac: [{ keys: ['⌘', 'V'], text: 'Paste. It’s already there' }],
};
const NOTE: Partial<Record<Pick, string>> = {
  iphone: 'Apple doesn’t let any app read your clipboard in the background, so an iPhone needs one gesture. You set it up once.',
  mac: 'On a Mac, ZapHop runs in your browser, so keep the browser open.',
  android: 'Uses the ZapHop Android app. The website also works, with one more tap.',
};

function HowTo() {
  const [a, setA] = useState<Pick>('iphone');
  const [b, setB] = useState<Pick>('windows');
  const pick = (mine: 'a' | 'b') => (p: Pick) => { if (mine === 'a') { if (p === b) setB(a); setA(p); } else { if (p === a) setA(b); setB(p); } };
  const options = DEVICES.map((d) => ({ value: d.id, label: <><Icon name={d.logo} size={17} weight="fill" />{d.name}</> }));
  const notes = [...new Set([NOTE[a], NOTE[b]].filter(Boolean))];
  return (
    <section id="how" className="how">
      <header><h2>Pick your two devices</h2><p>Here’s exactly what you do on each one.</p></header>
      <div className="how-pick"><Segmented label="First device" value={a} options={options} onChange={pick('a')} /><Icon name="swap" size={22} /><Segmented label="Second device" value={b} options={options} onChange={pick('b')} /></div>
      <div className="lanes"><Lane from={a} to={b} /><Lane from={b} to={a} /></div>
      {notes.map((n) => <p key={n} className="muted note">{n}</p>)}
    </section>
  );
}
function Lane({ from, to }: { from: Pick; to: Pick }) {
  const name = (p: Pick) => DEVICES.find((d) => d.id === p)!.name;
  const steps = [...COPY[from].map((s) => ({ ...s, on: from })), ...PASTE[to].map((s) => ({ ...s, on: to }))];
  return (
    <article className="lane">
      <h3>{name(from)}<Icon name="send" size={18} />{name(to)}</h3>
      <ol key={from + to}>
        {steps.map((s, i) => (
          <motion.li key={i} className={s.on === to ? 'there' : ''} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
            <span className="caps">{s.keys ? s.keys.map((k) => <kbd key={k}>{k}</kbd>) : <kbd><Icon name={s.icon!} size={22} weight="duotone" /></kbd>}</span>
            <span><b>{s.text}</b><small>{name(s.on)}</small></span>
          </motion.li>
        ))}
      </ol>
    </article>
  );
}

/* Straight answers, all in view -------------------------------------------- */

const ANSWERS: { icon: IconName; q: string; a: string }[] = [
  { icon: 'text', q: 'Can you read my text?', a: 'Technically, yes. It’s encrypted on the way, but our server handles it in readable form, because iPhone Shortcuts can’t decrypt. It’s deleted once your devices have it, or after 24 hours. Copies that a password manager marks as secret are never sent.' },
  { icon: 'lock', q: 'Can you read my files?', a: 'Files sent directly never touch our server. Files that wait for a device are locked on yours first, and only the receiving device can open them. One exception: a file waiting for an iPhone that only uses the Shortcut.' },
  { icon: 'user', q: 'Why make an account?', a: 'If a phone is lost or stolen, you sign in on a new one and your devices, workspaces and settings are back. Everything else works without one.' },
  { icon: 'wifi', q: 'What if there’s no internet?', a: 'The Windows app can host a small page your phone opens over a shared Wi-Fi network or hotspot. It can also try to make its own network, which depends on the laptop.' },
];
function Privacy() {
  return (
    <section id="privacy" className="privacy">
      <header><h2>Straight answers</h2><p>No ads, no trackers, and the code is public. <Link to="/privacy">Read the full policy</Link></p></header>
      <dl>{ANSWERS.map((x) => <div key={x.q}><dt><Icon name={x.icon} size={24} weight="duotone" />{x.q}</dt><dd>{x.a}</dd></div>)}</dl>
    </section>
  );
}

/* Downloads ---------------------------------------------------------------- */

function GetIt({ config }: { config: PublicConfig }) {
  const cards: { kinds: DeviceKind[]; logo: IconName; name: string; lines: [string, string][]; action: ReactNode }[] = [
    { kinds: ['windows'], logo: 'winlogo', name: 'Windows', lines: [['Copying', 'Sends itself'], ['Pasting', 'Just paste'], ['Files', 'Right-click, Send to']], action: <a className="btn wide" href={config.windows_url || DOWNLOADS.windows}>Download<Icon name="download" size={18} className="down" /></a> },
    { kinds: ['iphone', 'ipad'], logo: 'apple', name: 'iPhone and iPad', lines: [['Copying', 'Double-tap the back'], ['Pasting', 'Action Button, then paste'], ['Files', 'Pick them in the app']], action: <Link className="btn wide" to="/app/iphone">Set it up<Icon name="send" size={18} className="go" /></Link> },
    { kinds: ['android'], logo: 'robot', name: 'Android', lines: [['Copying', 'In the text menu'], ['Pasting', 'Just paste'], ['Files', 'Share menu']], action: <a className="btn wide" href={config.android_url || DOWNLOADS.android}>Download APK<Icon name="download" size={18} className="down" /></a> },
    { kinds: ['mac', 'linux', 'browser'], logo: 'browser', name: 'Mac, Linux, any browser', lines: [['Copying', 'Click the extension'], ['Pasting', 'Just paste'], ['Files', 'Drag into the page']], action: <Link className="btn wide" to="/install#browser">Get the extension<Icon name="send" size={18} className="go" /></Link> },
  ];
  return (
    <section id="get" className="get">
      <header><h2>Get it on every device</h2><p>Set up the first one, then scan its code with the next. <Link to="/install">Help with installing</Link></p></header>
      <div className="cards">
        {cards.map((c) => {
          const me = c.kinds.includes(here);
          return (
            <article key={c.name} className={me ? 'me' : ''}>
              <Icon name={c.logo} size={34} weight={c.logo === 'browser' ? 'duotone' : 'fill'} />
              <h3>{c.name}</h3>{me && <em>You’re on this one</em>}
              <dl>{c.lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              {c.action}
            </article>
          );
        })}
      </div>
    </section>
  );
}
