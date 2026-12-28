import { lazy, Suspense, useEffect, useState } from 'react';
import { hop, useHop } from '../lib/hop';
import { takeShared } from '../lib/intake';
import { desktop } from '../platform/native';
import { Icon } from '../ui/icons';
import { oops, toast } from '../ui/bits';
import AddDevice from './AddDevice';
import Composer from './Composer';
import Feed from './Feed';

const Field = lazy(() => import('./Field'));
const remembered = () => { try { return localStorage.getItem('zaphop-space'); } catch { return null; } };

export default function Home() {
  const { server } = useHop();
  const [spaceId, setSpaceId] = useState(remembered);
  const [to, setTo] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const space = server?.spaces.find((s) => s.id === spaceId) ?? hop.home;
  const others = space?.members.filter((m) => !m.self) ?? [];
  const target = others.some((m) => m.id === to) ? to : null;

  const sendFiles = (files: File[]) => {
    if (!files.length || !space) return;
    if (!others.length) { setAdding(true); return; }
    void hop.sendFiles(files, { space: space.id, to: target ? [target] : undefined }).catch(oops);
  };

  // Things handed over by the share sheet or the Windows "Send to" menu.
  useEffect(() => {
    void takeShared().then((s) => {
      if (s.files.length) sendFiles(s.files);
      if (s.text) void hop.sendText(s.text).then(() => toast('Sent'), oops);
    });
    desktop?.onOpenFiles((list) => void Promise.all(list.map((f) => desktop!.readFile(f.path))).then(sendFiles, oops));
  }, []);

  if (!space) return null;
  const pick = (id: string | null) => setTo(id === target ? null : id);
  return (
    <div className={`home ${over ? 'over' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); sendFiles([...e.dataTransfer.files]); }}>
      <section className="deck">
        <header className="deck-top">
          {server!.spaces.length > 1 ? (
            <div className="tabs" role="tablist" aria-label="Where to send">
              {server!.spaces.map((s) => (
                <button key={s.id} role="tab" aria-selected={s.id === space.id} onClick={() => {
                  setSpaceId(s.id); setTo(null);
                  try { localStorage.setItem('zaphop-space', s.id); } catch { /* private mode */ }
                }}>{s.kind === 'personal' ? 'My devices' : s.name}</button>
              ))}
            </div>
          ) : <h1>My devices</h1>}
          <button className="key small" onClick={() => setAdding(true)}><Icon name="plus" /><span>Add</span></button>
        </header>
        <div className="field-3d"><Suspense fallback={null}><Field space={space} to={target} onPick={pick} /></Suspense></div>
        {others.length ? (
          <div className="targets" role="radiogroup" aria-label="Send to">
            {others.length > 1 && <button role="radio" aria-checked={!target} className={`key small ${target ? '' : 'volt down'}`} onClick={() => setTo(null)}>Everyone</button>}
            {others.map((m) => (
              <button key={m.id} role="radio" aria-checked={target === m.id || others.length === 1} title={m.online ? 'Open now' : 'Not open. It gets this when it opens.'}
                className={`key small ${target === m.id || others.length === 1 ? 'volt down' : ''}`} onClick={() => pick(m.id)}>
                <Icon name={m.kind} size={18} />{m.person ? `${m.person}’s ${m.name}` : m.name}<i className={m.online ? 'dot on' : 'dot'} />
              </button>
            ))}
          </div>
        ) : (
          <div className="alone">
            <p>{space.kind === 'personal' ? 'Only this device so far.' : 'Nobody else is here yet.'}</p>
            <button className="key volt" onClick={() => setAdding(true)}><Icon name="plus" />{space.kind === 'personal' ? 'Add your other device' : 'Invite people'}</button>
          </div>
        )}
        <Composer space={space} to={target} onFiles={sendFiles} disabled={!others.length} />
      </section>
      <Feed space={space} />
      {over && <div className="drop-hint"><Icon name="download" size={44} /><b>Drop to send</b></div>}
      {adding && <AddDevice space={space} onClose={() => setAdding(false)} />}
    </div>
  );
}
