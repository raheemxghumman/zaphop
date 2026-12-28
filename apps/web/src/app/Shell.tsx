import './app.css';
import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, type MouseEvent } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router';
import { takeShared } from '../lib/intake';
import { hop, takeOver, useHop, usePaused } from '../lib/hop';
import { sendHome } from '../lib/send';
import { repaintOnReturn } from '../lib/repaint';
import { switchTheme, useDark } from '../lib/theme';
import { useOnline } from '../lib/online';
import { android } from '../platform/android';
import { desktop, embedded } from '../platform/native';
import { oops, toast, Toasts } from '../ui/bits';
import { Icon, Mark, type IconName } from '../ui/icons';
import Home from './Home';
import IPhone from './IPhone';
import Offline from './Offline';
import People from './People';
import Settings from './Settings';
import Welcome from './Welcome';

const TABS: { to: string; icon: IconName; label: string }[] = [
  { to: '/app', icon: 'hop', label: 'Send' }, { to: '/app/people', icon: 'devices', label: 'Devices' }, { to: '/app/settings', icon: 'gear', label: 'Settings' }];

export default function Shell() {
  const { phase, live: linked, server } = useHop();
  const paused = usePaused();
  const go = useNavigate();
  const { pathname } = useLocation();
  const dark = useDark();
  const online = useOnline();
  const live = linked && online; // the link itself notices a lost connection late
  const ready = phase === 'ready';

  useEffect(() => hop.on((e) => {
    if (e.type === 'joined') toast(`${e.name} is connected`);
    else if (e.type === 'removed') { toast('This device was removed.', { tone: 'bad' }); go('/app'); }
    else if (e.type === 'text' && e.copied) { if (!e.entry.auto) toast(`Copied from ${e.entry.peer.name}. Ready to paste.`); }
    else if (e.type === 'text' && hop.space(e.entry.spaceId)?.kind === 'personal') {
      // Browsers only allow writing to the clipboard after a tap.
      toast(`Text from ${e.entry.peer.name}`, { action: { label: 'Copy', run: () => void hop.copy(e.entry.text!) } });
    }
  }), []);

  // Every tab starts at its top. The page scrolls on phones, `.screen` on wider windows.
  useLayoutEffect(() => {
    const top = () => { for (const el of [document.scrollingElement, document.querySelector('.screen')]) el?.scrollTo({ top: 0, behavior: 'instant' }); };
    top();
    const again = requestAnimationFrame(top); // a scroll that was still gliding may move it once more
    return () => cancelAnimationFrame(again);
  }, [pathname]);
  useEffect(repaintOnReturn, []);

  // Things handed over by the phone's share sheet or the Windows "Send to" menu.
  useEffect(() => {
    if (!ready) return;
    void takeShared().then((s) => (s.files.length || s.text) && sendHome(s.files, s.text));
    (desktop ?? android)?.onOpenFiles((list: { name: string; path: string; type?: string }[]) => void Promise.all(list.map(async (f) => new File([await (await fetch(f.path)).blob()], f.name, { type: f.type }))).then((f) => sendHome(f), oops));
  }, [ready]);

  if (phase === 'loading') return <div className="splash"><Mark size={56} /></div>;
  if (paused) {
    return (
      <div className="splash"><Mark size={56} /><h1>Open in another window</h1>
        <p>ZapHop runs in one window at a time, so nothing arrives twice.</p>
        <button className="btn primary" onClick={() => void takeOver()}>Use it here</button></div>
    );
  }
  if (!ready) return <><Welcome /><Toasts /></>;

  return (
    <div className="app">
      <aside className="side">
        <Link to={embedded ? '/app' : '/'} className="brand"><Mark size={34} />ZapHop</Link>
        <nav aria-label="Main">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/app'}>
              {({ isActive }) => <>{isActive && <motion.i layoutId="tab" className="tab-on" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}<Icon name={t.icon} size={22} weight={isActive ? 'fill' : 'regular'} /><span>{t.label}</span></>}
            </NavLink>
          ))}
        </nav>
        <div className="side-end">
          <p className="link-state" role="status"><i className={live ? 'dot on' : 'dot'} /><span><b>{server!.device.name}</b>{live ? 'Connected' : online ? 'Reconnecting…' : 'No internet'}</span></p>
          <button className="btn small square" aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={(e: MouseEvent) => switchTheme(dark ? 'light' : 'dark', e)}><Icon name={dark ? 'sun' : 'moon'} size={18} /></button>
        </div>
      </aside>
      <main className="screen">
        {server?.config.announcement && <p className="announce">{server.config.announcement}</p>}
        <div key={pathname} className="view">
          <Routes>
            <Route index element={<Home />} />
            <Route path="people" element={<People />} />
            <Route path="settings" element={<Settings />} />
            <Route path="iphone" element={<IPhone />} />
            {desktop && <Route path="offline" element={<Offline />} />}
          </Routes>
        </div>
      </main>
      <Toasts />
    </div>
  );
}
