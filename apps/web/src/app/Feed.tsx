import { ago, bytes, HopError, timeLeft, type Entry, type Space } from '@zaphop/core';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { hop, useHop } from '../lib/hop';
import { saveFiles } from '../platform/files';
import { desktop } from '../platform/native';
import { Icon } from '../ui/icons';
import { CopyButton, toast } from '../ui/bits';

const ROUTE = { wifi: 'over Wi-Fi', internet: 'over the internet', relay: 'encrypted, by relay' } as const;

export default function Feed({ space }: { space: Space }) {
  const { entries } = useHop();
  const list = entries.filter((e) => e.spaceId === space.id || (space.kind === 'personal' && !hop.space(e.spaceId)));
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  return (
    <section className="feed" aria-label="Recent">
      <header><h2>Recent</h2>{list.length > 0 && <button className="textlink" onClick={() => hop.clearHistory()}>Clear</button>}</header>
      {!list.length && <p className="muted empty">What you send and receive shows up here. It’s kept on this device only.</p>}
      <ul>
        <AnimatePresence initial={false}>
          {list.map((e) => (
            <motion.li key={e.id} layout="position" className={e.dir} initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
              {e.kind === 'file' ? <FileRow e={e} /> : <TextRow e={e} />}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function Who({ e, extra }: { e: Entry; extra?: string }) {
  return <p className="who"><Icon name={e.peer.id ? e.peer.kind : 'devices'} size={16} />{e.dir === 'in' ? 'From' : 'To'} {e.peer.name}<span>{extra ?? ago(e.at)}</span></p>;
}

function TextRow({ e }: { e: Entry }) {
  const [all, setAll] = useState(false);
  const long = (e.text?.length ?? 0) > 280 || (e.text?.split('\n').length ?? 0) > 5;
  return (
    <>
      <Who e={e} />
      <p className={`said ${long && !all ? 'clip' : ''}`}>{e.kind === 'link' ? <a href={e.text!.trim()} target="_blank" rel="noopener noreferrer">{e.text}</a> : e.text}</p>
      {e.status === 'failed' && <p className="error">{new HopError(e.error ?? '').message}</p>}
      <div className="row">
        {e.status === 'failed' && hop.canRetry(e.id) ? <button className="key small" onClick={() => hop.retry(e.id)}><Icon name="retry" />Try again</button>
          : <CopyButton text={e.text!} className="key small" />}
        {long && <button className="textlink" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show all'}</button>}
        <button className="textlink quiet" aria-label="Remove from the list" onClick={() => hop.removeEntry(e.id)}><Icon name="close" size={17} /></button>
      </div>
    </>
  );
}

function FileRow({ e }: { e: Entry }) {
  const n = e.files?.length ?? 0;
  const busy = e.status === 'moving' || e.status === 'connecting';
  const part = e.size ? Math.min(1, (e.moved ?? 0) / e.size) : 0;
  const first = e.files?.[0];
  const state = e.status === 'asking' ? (e.dir === 'in' ? '' : 'Waiting for them to accept')
    : e.status === 'connecting' ? 'Finding the fastest way'
    : e.status === 'moving' ? [`${bytes(e.moved ?? 0)} of ${bytes(e.size ?? 0)}`, e.speed ? `${bytes(e.speed)}/s` : '', timeLeft(e.size ?? 0, e.moved ?? 0, e.speed ?? 0)].filter(Boolean).join(', ')
    : e.status === 'done' ? `${bytes(e.size ?? 0)}${e.route ? `, ${ROUTE[e.route]}` : ''}`
    : e.status === 'canceled' ? 'Cancelled' : '';
  return (
    <>
      <Who e={e} />
      <p className="filename"><Icon name="file" size={26} /><span><b>{n === 1 ? first!.name : `${n} files`}</b><small>{state || bytes(e.size ?? 0)}</small></span></p>
      {busy && <div className="bar" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${part})` }} /></div>}
      {e.status === 'failed' && <p className="error">{new HopError(e.error ?? '').message}</p>}
      <div className="row">
        {e.status === 'asking' && e.dir === 'in' && <>
          <button className="key volt small" onClick={() => hop.accept(e.id)}>Accept</button>
          <button className="key small" onClick={() => hop.decline(e.id)}>Decline</button></>}
        {(busy || (e.status === 'asking' && e.dir === 'out')) && <button className="key small" onClick={() => hop.cancel(e.id)}>Cancel</button>}
        {e.status === 'done' && e.dir === 'in' && (first?.path
          ? <><button className="key volt small" onClick={() => desktop?.openPath(first.path!)}>Open</button><button className="key small" onClick={() => desktop?.reveal(first.path!)}>Show in folder</button></>
          : <button className="key volt small" onClick={async () => { if (!(await saveFiles(e.files!))) toast('That file is no longer on this device. Ask for it again.', { tone: 'bad' }); }}><Icon name="download" />Save</button>)}
        {['failed', 'canceled'].includes(e.status) && hop.canRetry(e.id) && <button className="key small" onClick={() => hop.retry(e.id)}><Icon name="retry" />Try again</button>}
        {!busy && e.status !== 'asking' && <button className="textlink quiet" aria-label="Remove from the list" onClick={() => hop.removeEntry(e.id)}><Icon name="close" size={17} /></button>}
      </div>
    </>
  );
}
