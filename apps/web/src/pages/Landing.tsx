import './landing.css';
import { REPO, type DeviceKind } from '@zaphop/core';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { kind as here } from '../platform/detect';
import { useHop } from '../lib/hop';
import { useConfig } from '../lib/config';
import { Icon, Mark, type IconName } from '../ui/icons';

const HeroScene = lazy(() => import('../three/HeroScene'));

export default function Landing() {
  const { phase } = useHop();
  const open = phase === 'ready' ? 'Open ZapHop' : 'Start hopping';
  return (
    <div className="landing">
      <header className="hero">
        <nav className="top">
          <Link to="/" className="brand"><Mark size={34} /> ZapHop</Link>
          <div className="top-links">
            <a href="#pairs">How it works</a><a href="#files">Files</a><a href="#get">Get it</a>
            <Link to="/app" className="key volt small">{open}</Link>
          </div>
        </nav>
        <div className="hero-scene"><Suspense fallback={null}><HeroScene /></Suspense></div>
        <div className="hero-copy">
          <h1>Copy here.<br />Hop there.</h1>
          <p>Text and files between your phone, your laptop and anyone you work with. Free, and you don't need an account.</p>
          <div className="row">
            <Link to="/app" className="key volt">{open}<Icon name="send" /></Link>
            <a href="#get" className="key ghost">Get the apps</a>
          </div>
        </div>
      </header>
      <main>
        <Pairs />
        <Files />
        <Spaces />
        <GetIt />
        <Honest />
      </main>
      <footer>
        <div className="brand"><Mark size={30} /> ZapHop</div>
        <p>Open source under the MIT license.</p>
        <nav><a href={REPO}>GitHub</a><Link to="/privacy">Privacy</Link><Link to="/app">Open the app</Link></nav>
      </footer>
    </div>
  );
}

/* Pick two devices, see exactly what your hands do. ----------------------- */

type Pick = 'iphone' | 'windows' | 'android' | 'mac';
const DEVICES: { id: Pick; name: string }[] = [
  { id: 'iphone', name: 'iPhone' }, { id: 'windows', name: 'Windows' }, { id: 'android', name: 'Android' }, { id: 'mac', name: 'Mac' }];

interface Step { keys?: string[]; icon?: IconName; text: string }
const COPY: Record<Pick, Step[]> = {
  iphone: [{ icon: 'copy', text: 'Copy the text' }, { icon: 'iphone', text: 'Double-tap the back of the phone' }],
  windows: [{ keys: ['Ctrl', 'C'], text: 'Copy. That’s all' }],
  android: [{ icon: 'copy', text: 'Select the text' }, { icon: 'bolt', text: 'Tap ZapHop in the menu that pops up' }],
  mac: [{ keys: ['⌘', 'C'], text: 'Copy the text' }, { icon: 'bolt', text: 'Click ZapHop in the browser' }],
};
const PASTE: Record<Pick, Step[]> = {
  iphone: [{ icon: 'bolt', text: 'Press the Action Button' }, { icon: 'paste', text: 'Paste' }],
  windows: [{ keys: ['Ctrl', 'V'], text: 'Paste. It’s already there' }],
  android: [{ icon: 'paste', text: 'Paste. It’s already there' }],
  mac: [{ keys: ['⌘', 'V'], text: 'Paste. It’s already there' }],
};
const NOTE: Partial<Record<Pick, string>> = {
  iphone: 'Apple lets no app read what you copy in the background, so the iPhone needs one gesture. You set it up once.',
  mac: 'On a Mac, ZapHop lives in your browser, so the browser needs to be open.',
  android: 'Uses the ZapHop Android app. The website works too, with one extra tap to paste.',
};

function Pairs() {
  const [from, setFrom] = useState<Pick>('iphone');
  const [to, setTo] = useState<Pick>('windows');
  const steps = [...COPY[from].map((s) => ({ ...s, side: from })), ...PASTE[to].map((s) => ({ ...s, side: to }))];
  const pick = (set: (p: Pick) => void, other: Pick, swap: (p: Pick) => void, mine: Pick) => (p: Pick) => { if (p === other) swap(mine); set(p); };
  const note = NOTE[from] ?? NOTE[to];
  return (
    <section id="pairs" className="pairs">
      <h2>What your hands do</h2>
      <div className="pickers">
        <Picker label="From" value={from} onPick={pick(setFrom, to, setTo, from)} />
        <button className="key square swap" aria-label="Swap directions" onClick={() => { setFrom(to); setTo(from); }}><Icon name="swap" /></button>
        <Picker label="To" value={to} onPick={pick(setTo, from, setFrom, to)} />
      </div>
      <ol className="steps" key={from + to}>
        {steps.map((s, i) => (
          <motion.li key={i} className={s.side === to ? 'there' : ''} initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.13, type: 'spring', stiffness: 420, damping: 22 }}>
            <span className="caps">{s.keys ? s.keys.map((k) => <kbd key={k}>{k}</kbd>) : <kbd><Icon name={s.icon!} size={28} /></kbd>}</span>
            <strong>{s.text}</strong>
            <small>on {DEVICES.find((d) => d.id === s.side)!.name}</small>
          </motion.li>
        ))}
      </ol>
      <AnimatePresence mode="wait">
        <motion.p key={note} className="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{note}</motion.p>
      </AnimatePresence>
    </section>
  );
}

function Picker({ label, value, onPick }: { label: string; value: Pick; onPick: (p: Pick) => void }) {
  return (
    <div className="picker" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div>
        {DEVICES.map((d) => (
          <button key={d.id} role="radio" aria-checked={value === d.id} className={`key small ${value === d.id ? 'cobalt down' : ''}`} onClick={() => onPick(d.id)}>
            <Icon name={d.id} size={18} />{d.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/* Files -------------------------------------------------------------------- */

const ROUTES: { icon: IconName; when: string; how: string; limit: string }[] = [
  { icon: 'wifi', when: 'Same Wi-Fi', how: 'Straight across your Wi-Fi. Nothing goes over the internet.', limit: 'Any size' },
  { icon: 'globe', when: 'Different places', how: 'Straight from one device to the other over the internet.', limit: 'Any size' },
  { icon: 'lock', when: 'Can’t connect, or it’s off', how: 'Encrypted on your device, held up to 24 hours, then deleted.', limit: 'Up to 50 MB' },
];

function Files() {
  return (
    <section id="files" className="files">
      <div>
        <h2>Files find their own way</h2>
        <p>Drop a file, pick a device. ZapHop tries the fastest route first and moves on if it's blocked. If the connection drops halfway, it carries on from where it stopped.</p>
      </div>
      <ul>
        {ROUTES.map((r) => (
          <li key={r.when}>
            <Icon name={r.icon} size={30} />
            <div><h3>{r.when}</h3><p>{r.how}</p></div>
            <b>{r.limit}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Spaces ------------------------------------------------------------------- */

function Spaces() {
  return (
    <section className="spaces">
      <article className="mine">
        <h2>Your devices</h2>
        <p>Scan a code once and a device stays in. What you copy is ready on all of them.</p>
        <div className="minikeys">{(['iphone', 'windows', 'ipad', 'mac'] as const).map((k) => <kbd key={k}><Icon name={k} size={26} /></kbd>)}</div>
      </article>
      <article className="theirs">
        <h2>Your people</h2>
        <p>Make a workspace and send a link. Everyone picks which of their devices to add.</p>
        <p className="rule"><Icon name="lock" /> What you copy never goes to other people by itself. You choose each thing you send.</p>
      </article>
    </section>
  );
}

/* Downloads ---------------------------------------------------------------- */

function GetIt() {
  const config = useConfig();
  const releases = `${REPO}/releases/latest`;
  const rows: { kind: DeviceKind; name: string; text: string; action: ReactNode }[] = [
    { kind: 'windows', name: 'Windows', text: 'Copies and pastes by itself. Sits in the tray, and in the right-click “Send to” menu.', action: <a className="key volt" href={config.windows_url || releases}><Icon name="download" />Download</a> },
    { kind: 'iphone', name: 'iPhone and iPad', text: 'Add it to your Home Screen, then two Shortcuts for the back tap and Action Button.', action: <Link className="key" to="/app/iphone">Show me how</Link> },
    { kind: 'android', name: 'Android', text: 'In the text menu and share sheet, and it can fill your clipboard in the background.', action: <a className="key" href={config.android_url || releases}><Icon name="download" />Download APK</a> },
    { kind: 'mac', name: 'Mac, Linux, anything else', text: 'Use this website, and add the extension to Chrome or Edge.', action: <a className="key" href={config.extension_url || releases}>Get the extension</a> },
  ];
  const mine = rows.findIndex((r) => r.kind === here || (here === 'ipad' && r.kind === 'iphone'));
  if (mine > 0) rows.unshift(...rows.splice(mine, 1));
  return (
    <section id="get" className="get">
      <h2>Put it on everything</h2>
      <ul>
        {rows.map((r, i) => (
          <li key={r.name}>
            <Icon name={r.kind} size={36} />
            <div><h3>{r.name}{i === 0 && mine >= 0 && <em>this device</em>}</h3><p>{r.text}</p></div>
            {r.action}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* Straight answers --------------------------------------------------------- */

const ANSWERS: [string, string][] = [
  ['Can you read my text?', 'Technically, yes. Text is encrypted on its way to our server and back, but the server handles it in readable form because iPhone Shortcuts can’t decrypt. It’s deleted once your devices have it, or after 24 hours. Password managers that mark a copy as secret are skipped.'],
  ['Can you read my files?', 'Files sent directly never touch our server. Files held for later are locked on your device first and only the receiving device can open them. The one exception is a file waiting for an iPhone that only uses the Shortcut.'],
  ['Why would I make an account?', 'So a lost or stolen phone doesn’t take your setup with it. Sign in anywhere and your devices, workspaces and settings come back. Everything else works without one.'],
  ['Does it work with no internet?', 'Partly. The Windows app can make its own Wi-Fi network for your phone to join. That mode is new and depends on your laptop’s Wi-Fi.'],
];

function Honest() {
  return (
    <section className="honest">
      <h2>Straight answers</h2>
      <div>{ANSWERS.map(([q, a]) => <details key={q}><summary>{q}<Icon name="plus" /></summary><p>{a}</p></details>)}</div>
    </section>
  );
}
