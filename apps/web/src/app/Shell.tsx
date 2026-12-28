import './app.css';
import { useEffect } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router';
import { takeOver, useHop, usePaused, hop } from '../lib/hop';
import { Icon, Mark } from '../ui/icons';
import { toast, Toasts } from '../ui/bits';
import Home from './Home';
import Welcome from './Welcome';
import People from './People';
import Settings from './Settings';
import IPhone from './IPhone';

export default function Shell() {
  const { phase, live, server } = useHop();
  const paused = usePaused();
  const go = useNavigate();

  useEffect(() => hop.on((e) => {
    if (e.type === 'joined') toast(`${e.name} is in`);
    else if (e.type === 'removed') { toast('This device was removed.', { tone: 'bad' }); go('/app'); }
    else if (e.type === 'text' && e.copied) { if (!e.entry.auto) toast(`Copied from ${e.entry.peer.name}. Ready to paste.`); }
    else if (e.type === 'text' && hop.space(e.entry.spaceId)?.kind === 'personal') {
      // Browsers only allow writing to the clipboard after a tap.
      toast(`Text from ${e.entry.peer.name}`, { action: { label: 'Copy', run: () => void hop.copy(e.entry.text!) } });
    }
  }), []);

  if (phase === 'loading') return <div className="splash"><Mark size={64} /></div>;
  if (paused) {
    return (
      <div className="splash">
        <Mark size={64} /><h1>Open in another window</h1>
        <p>ZapHop runs in one window at a time, so nothing arrives twice.</p>
        <button className="key volt" onClick={() => void takeOver()}>Use it here</button>
      </div>
    );
  }
  if (phase === 'new') return <><Welcome /><Toasts /></>;

  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <Link to="/app" className="rail-brand" aria-label="ZapHop"><Mark size={38} /></Link>
        <NavLink to="/app" end><Icon name="bolt" /><span>Hop</span></NavLink>
        <NavLink to="/app/people"><Icon name="devices" /><span>Devices</span></NavLink>
        <NavLink to="/app/settings"><Icon name="gear" /><span>Settings</span></NavLink>
      </nav>
      <main className="screen">
        {!live && <p className="offline" role="status">Reconnecting…</p>}
        {server?.config.announcement && <p className="announce">{server.config.announcement}</p>}
        <Routes>
          <Route index element={<Home />} />
          <Route path="people" element={<People />} />
          <Route path="settings" element={<Settings />} />
          <Route path="iphone" element={<IPhone />} />
        </Routes>
      </main>
      <Toasts />
    </div>
  );
}
