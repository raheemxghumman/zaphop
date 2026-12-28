import { ago, type Entry, type Member } from '@zaphop/core';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { fly } from '../lib/fly';
import { hop, useHop } from '../lib/hop';
import { useOnline } from '../lib/online';
import { kindLabel } from '../platform/detect';
import { oops } from '../ui/bits';
import { Icon } from '../ui/icons';
import { Segmented } from '../ui/Segmented';
import AddDevice from './AddDevice';
import Composer from './Composer';
import Feed from './Feed';

const remembered = () => { try { return localStorage.getItem('zaphop-space'); } catch { return null; } };
const title = (e: Entry) => e.text ?? (e.files?.length === 1 ? e.files[0]!.name : `${e.files?.length} files`);

export default function Home() {
  const { server, entries, prefs, live: linked } = useHop();
  const live = useOnline() && linked;
  const [spaceId, setSpaceId] = useState(remembered);
  const [to, setTo] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const space = server?.spaces.find((s) => s.id === spaceId) ?? hop.home;
  const others = space?.members.filter((m) => !m.self) ?? [];
  const target = others.some((m) => m.id === to) ? to : null;

  // Each new item visibly travels between the composer, a device and the list.
  const seen = useRef(new Set(entries.map((e) => e.id)));
  useEffect(() => {
    const fresh = entries.filter((e) => !seen.current.has(e.id));
    fresh.forEach((e) => seen.current.add(e.id));
    if (!prefs.motion) return;
    const q = (s: string) => box.current?.querySelector(s);
    for (const e of fresh.filter((x) => x.spaceId === space?.id).slice(0, 3)) {
      if (e.dir === 'in') void fly(q(`[data-device="${e.peer.id}"]`), q('.feed header'), title(e));
      else (e.peer.id ? [e.peer.id] : others.map((o) => o.id)).slice(0, 5).forEach((id, i) => setTimeout(() => void fly(q('.composer'), q(`[data-device="${id}"]`), title(e)), i * 90));
    }
  }, [entries]);

  if (!space) return null;
  const sendFiles = (files: File[]) => {
    if (!files.length) return;
    if (!others.length) return setAdding(true);
    void hop.sendFiles(files, { space: space.id, to: target ? [target] : undefined }).catch(oops);
  };
  const chooseSpace = (id: string) => { setSpaceId(id); setTo(null); try { localStorage.setItem('zaphop-space', id); } catch { /* private mode */ } };

  return (
    <div className="home" ref={box}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); sendFiles([...e.dataTransfer.files]); }}>
      <section className="deck">
        <header>
          <h1>Send to</h1>
          {server!.spaces.length > 1 && <Segmented role="tab" label="Group" value={space.id} onChange={chooseSpace} options={server!.spaces.map((s) => ({ value: s.id, label: s.kind === 'personal' ? 'My devices' : s.name }))} />}
          <button className="btn small" onClick={() => setAdding(true)}><Icon name="plus" size={17} weight="bold" />{space.kind === 'personal' ? 'Add device' : 'Invite'}</button>
        </header>
        {others.length ? (
          <div className="tiles" role="radiogroup" aria-label="Send to">
            {others.length > 1 && (
              <button role="radio" aria-checked={!target} className="tile all" onClick={() => setTo(null)}>
                <Icon name="devices" size={30} weight={target ? 'light' : 'duotone'} /><span><b>Everyone</b><small>{others.length} devices</small></span>
              </button>
            )}
            <AnimatePresence initial={false}>{others.map((m) => <Tile key={m.id} m={live ? m : { ...m, online: false }} on={target === m.id || (!target && others.length === 1)} soft={!target && others.length > 1} entries={entries} onPick={() => setTo(m.id === target ? null : m.id)} />)}</AnimatePresence>
          </div>
        ) : (
          <div className="first">
            <Icon name="devices" size={44} weight="duotone" />
            <div><h2>{space.kind === 'personal' ? 'Connect your other device' : `Nobody else is in ${space.name} yet`}</h2>
              <p>{space.kind === 'personal' ? 'Scan a code with your phone, or type six characters on another computer. You only do it once.' : 'Send them the invite link.'}</p></div>
            <button className="btn primary" onClick={() => setAdding(true)}><Icon name={space.kind === 'personal' ? 'qr' : 'link'} />{space.kind === 'personal' ? 'Add your other device' : 'Invite people'}</button>
          </div>
        )}
        <Composer space={space} to={target} onFiles={sendFiles} disabled={!others.length} over={over} />
      </section>
      <Feed space={space} />
      {adding && <AddDevice space={space} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** A device: who it is, whether it is there, and what is happening with it. */
function Tile({ m, on, soft, entries, onPick }: { m: Member; on: boolean; soft: boolean; entries: Entry[]; onPick: () => void }) {
  const mine = entries.filter((e) => e.peer.id === m.id);
  const busy = mine.find((e) => e.kind === 'file' && (e.status === 'moving' || e.status === 'connecting'));
  const part = busy?.size ? Math.min(1, (busy.moved ?? 0) / busy.size) : 0;
  const justDone = !busy && mine[0]?.status === 'done' && Date.now() - mine[0].at < 5000;
  const [, tick] = useState(0);
  useEffect(() => { if (!justDone) return; const t = setTimeout(() => tick((n) => n + 1), 5000); return () => clearTimeout(t); }, [justDone]);
  const state = busy ? (busy.status === 'connecting' ? 'Connecting…' : `${busy.dir === 'in' ? 'Receiving' : 'Sending'}, ${Math.round(part * 100)}%`)
    : justDone ? (mine[0]!.dir === 'in' ? 'Received' : 'Sent') : m.online ? 'Open now' : m.shortcut ? 'Shortcut ready' : `Seen ${ago(m.lastSeen)}`;
  return (
    <motion.button layout role="radio" aria-checked={on} data-device={m.id} className={`tile ${soft ? 'soft' : ''}`} onClick={onPick}
      title={m.online ? undefined : 'It gets this as soon as it opens.'} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }}>
      {busy && <i className="tile-fill" style={{ transform: `scaleX(${part})` }} />}
      <Icon name={m.kind} size={30} weight={on || soft ? 'duotone' : 'light'} />
      <span><b>{m.person ? `${m.person}’s ${m.name}` : m.name}</b><small><i className={m.online ? 'dot on' : 'dot'} />{state}<span className="sr">, {kindLabel[m.kind]}</span></small></span>
      <AnimatePresence>{justDone && <motion.i className="tile-tick" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }}><Icon name="check" size={13} weight="bold" /></motion.i>}</AnimatePresence>
    </motion.button>
  );
}
