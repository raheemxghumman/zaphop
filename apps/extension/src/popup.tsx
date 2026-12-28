import '@fontsource-variable/mona-sans/wdth.css';
import '../../web/src/styles/tokens.css';
import '../../web/src/styles/base.css';
import './popup.css';
import { ago, bytes, SITE, spaced, type Entry } from '@zaphop/core';
import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { renderSVG } from 'uqr';
import { store } from '../../web/src/platform/store';
import { Icon, Mark } from '../../web/src/ui/icons';
import { ask, type View } from './bridge';

if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';

function App() {
  const [s, setS] = useState<View | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const p = chrome.runtime.connect(); p.onMessage.addListener(setS); return () => p.disconnect(); }, []);
  if (!s || s.phase === 'loading') return null;
  const tell = (e: unknown) => setError((e as Error).message);
  if (s.phase === 'new') return <Welcome />;
  const home = s.server!.spaces.find((x) => x.kind === 'personal')!;
  const others = home.members.filter((m) => m.id !== s.deviceId);
  return (
    <main className="pop">
      <header><span className="brand"><Mark size={28} />ZapHop</span><button className="btn small" onClick={() => setAdding(!adding)}><Icon name={adding ? 'close' : 'plus'} size={16} />{adding ? 'Close' : 'Add device'}</button></header>
      {adding || !others.length ? <Add done={others.length} /> : <Send others={others} tell={tell} />}
      {error && <p className="error" role="alert">{error}</p>}
      {s.entries.length > 0 && !adding && <ul className="list" aria-label="Recent">{s.entries.slice(0, 20).map((e) => <Row key={e.id} e={e} />)}</ul>}
      <div className="line"><span id="auto">Send everything I copy here<small>Asks Chrome for access to web pages first</small></span>
        <button role="switch" aria-checked={s.auto} aria-labelledby="auto" className="switch" onClick={async () => {
          const origins = ['https://*/*', 'http://*/*'];
          if (s.auto) { await ask('autoSend', false); await chrome.permissions.remove({ origins }); setS({ ...s, auto: false }); }
          else if (await chrome.permissions.request({ origins })) { await ask('autoSend', true); setS({ ...s, auto: true }); }
        }}><i /></button></div>
    </main>
  );
}

function Welcome() {
  const [name, setName] = useState('My browser');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    await ask('create', name, code.replace(/[^a-z0-9]/gi, '').toUpperCase() || undefined).catch((x: Error) => setError(x.message));
    setBusy(false);
  };
  return (
    <form className="pop" onSubmit={go}>
      <Mark size={48} /><h1>Copy here. Paste there.</h1>
      <label className="field"><span>Name of this browser</span><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Code from your other device</span><input className="input code" value={code} placeholder="K7M2QX" maxLength={14} onChange={(e) => setCode(e.target.value)} /></label>
      <p className="hint">No code yet? Leave it empty and add your other device from here.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary wide" disabled={busy}>{busy ? 'Setting up…' : code ? 'Connect' : 'Start'}</button>
    </form>
  );
}

function Add({ done }: { done: number }) {
  const [start] = useState(done);
  const [code, setCode] = useState('');
  useEffect(() => { void ask('invite').then(setCode); }, []);
  if (done > start) return <p className="card">Connected. You can close this.</p>;
  const link = `${SITE}/join/${code}`;
  return (
    <section className="card">
      <h1>Connect your other device</h1>
      {code && <><div className="qr" role="img" aria-label="QR code to join" dangerouslySetInnerHTML={{ __html: renderSVG(link, { border: 1 }) }} /><p className="big" data-testid="code">{spaced(code)}</p></>}
      <p className="hint">Scan it with your phone, or type the code in ZapHop there.</p>
    </section>
  );
}

function Send({ others, tell }: { others: { id: string; name: string; kind: any }[]; tell: (e: unknown) => void }) {
  const [text, setText] = useState('');
  const [to, setTo] = useState<string>();
  const [sent, setSent] = useState(false);
  const send = (t: string) => ask('sendText', t, to).then(() => { setText(''); setSent(true); setTimeout(() => setSent(false), 1500); }, tell);
  return (
    <>
      {others.length > 1 && <div className="who-to" role="radiogroup" aria-label="Send to">
        <button role="radio" aria-checked={!to} onClick={() => setTo(undefined)}><Icon name="devices" size={16} />Everyone</button>
        {others.map((o) => <button key={o.id} role="radio" aria-checked={to === o.id} onClick={() => setTo(o.id)}><Icon name={o.kind} size={16} />{o.name}</button>)}
      </div>}
      <section className="card">
        <textarea aria-label="Text to send" autoFocus placeholder="Type or paste text" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && text.trim()) { e.preventDefault(); void send(text); } }} />
        <div className="act">
          <button className="btn primary small" onClick={async () => { try { await send(text.trim() ? text : await navigator.clipboard.readText()); } catch (e) { tell(e); } }}>
            <Icon name={sent ? 'check' : text.trim() ? 'send' : 'paste'} size={17} />{sent ? 'Sent' : text.trim() ? 'Send' : 'Paste and send'}</button>
          <label className="btn small"><Icon name="clip" size={17} />Files<input type="file" multiple hidden onChange={async (e) => { await store.set('outbox', [...e.target.files!]); e.target.value = ''; await ask('sendFiles', to).catch(tell); }} /></label>
        </div>
      </section>
    </>
  );
}

function Row({ e }: { e: Entry }) {
  const [copied, setCopied] = useState(false);
  const busy = e.status === 'moving' || e.status === 'connecting';
  const copy = async () => { await navigator.clipboard.writeText(e.text!); void ask('copied', e.text!); setCopied(true); setTimeout(() => setCopied(false), 1400); };
  return (
    <li>
      <span className="txt"><small>{e.dir === 'in' ? 'From' : 'To'} {e.peer.name}, {e.status === 'failed' ? 'not sent' : ago(e.at)}</small>
        <p>{e.text ?? `${e.files?.length === 1 ? e.files[0]!.name : `${e.files?.length} files`} (${bytes(e.size ?? 0)})`}</p></span>
      {e.text && <button className="btn small square" aria-label="Copy" onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={16} /></button>}
      {busy && e.kind === 'file' && <div className="bar"><i style={{ transform: `scaleX(${e.size ? (e.moved ?? 0) / e.size : 0})` }} /></div>}
    </li>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
