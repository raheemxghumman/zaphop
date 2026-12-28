import { ago, bytes, HopError, timeLeft, type Entry, type Space } from '@zaphop/core';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { hop, useHop } from '../lib/hop';
import { iconOf, previewOf } from '../lib/preview';
import { saveFiles } from '../platform/files';
import { desktop } from '../platform/native';
import { Icon } from '../ui/icons';
import { android } from '../platform/android';
import { CopyButton, toast } from '../ui/bits';
import { Segmented } from '../ui/Segmented';

const ROUTE = { wifi: 'over Wi-Fi', internet: 'over the internet', relay: 'encrypted, by relay' } as const;

// Only the desktop app shows files itself, so the website does not carry this.
const Viewer = import.meta.env.MODE === 'production' ? null : lazy(() => import('./viewer/Viewer'));

type Filter = 'all' | 'text' | 'file';

export default function Feed({ space }: { space: Space }) {
  const { entries } = useHop();
  const [filter, setFilter] = useState<Filter>('all');
  const [find, setFind] = useState('');
  const all = entries.filter((e) => e.spaceId === space.id || (space.kind === 'personal' && !hop.space(e.spaceId)));
  const words = find.trim().toLowerCase();
  const list = all.filter((e) => (filter === 'all' || (filter === 'file') === (e.kind === 'file'))
    && (!words || `${e.text ?? ''} ${e.files?.map((f) => f.name).join(' ') ?? ''} ${e.peer.name}`.toLowerCase().includes(words)));
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  return (
    <section className="feed" aria-label="Recent">
      <header><h2>Recent</h2>{all.length > 0 && <button className="textlink" onClick={() => hop.clearHistory()}>Clear</button>}</header>
      {all.length > 0 && (
        <div className="feed-tools">
          <label className="find"><Icon name="search" size={17} /><input aria-label="Search recent items" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          <Segmented label="Show" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'text', label: 'Text' }, { value: 'file', label: 'Files' }]} />
        </div>
      )}
      {!all.length && <div className="empty"><Icon name="paste" size={34} weight="light" /><p>Everything you send and receive is listed here, ready to copy again. It stays on this device.</p></div>}
      {all.length > 0 && !list.length && <p className="muted none">Nothing matches.</p>}
      <ul>
        <AnimatePresence initial={false}>
          {list.map((e) => (
            <motion.li key={e.id} layout="position" className={e.dir} initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 24 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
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
      {e.status === 'waiting' && <p className="held"><Icon name="retry" size={16} />No internet. Sends by itself when you’re back online.</p>}
      <div className="row">
        {e.status === 'failed' && hop.canRetry(e.id) ? <button className="btn small" onClick={() => hop.retry(e.id)}><Icon name="retry" />Try again</button>
          : <CopyButton text={e.text!} className="btn small" />}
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
  const [viewing, setViewing] = useState(false);
  const state = e.status === 'asking' ? (e.dir === 'in' ? '' : 'Waiting for them to accept')
    : e.status === 'connecting' ? 'Finding the fastest way'
    : e.status === 'moving' ? [`${bytes(e.moved ?? 0)} of ${bytes(e.size ?? 0)}`, e.speed ? `${bytes(e.speed)}/s` : '', timeLeft(e.size ?? 0, e.moved ?? 0, e.speed ?? 0)].filter(Boolean).join(', ')
    : e.status === 'done' ? `${bytes(e.size ?? 0)}${e.route ? `, ${ROUTE[e.route]}` : ''}`
    : e.status === 'canceled' ? 'Cancelled' : '';
  return (
    <>
      <Who e={e} />
      <p className="filename"><Icon name={n === 1 ? iconOf(first!) : 'files'} size={28} weight="duotone" /><span><b>{n === 1 ? first!.name : `${n} files`}</b><small>{state || bytes(e.size ?? 0)}</small></span></p>
      {busy && <div className="bar" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${part})` }} /></div>}
      {e.status === 'failed' && <p className="error">{new HopError(e.error ?? '').message}</p>}
      {viewing && Viewer && <Suspense fallback={null}><Viewer files={e.files!.filter((f) => f.path)} from={e.peer.name} onClose={() => setViewing(false)} /></Suspense>}
      <div className={first?.path ? 'row three' : 'row'}>
        {e.status === 'asking' && e.dir === 'in' && <>
          <button className="btn primary small" onClick={() => hop.accept(e.id)}>Accept</button>
          <button className="btn small" onClick={() => hop.decline(e.id)}>Decline</button></>}
        {(busy || (e.status === 'asking' && e.dir === 'out')) && <button className="btn small" onClick={() => hop.cancel(e.id)}>Cancel</button>}
        {e.status === 'done' && e.dir === 'in' && (first?.path
          ? <>{Viewer && (n > 1 || previewOf(first))
            ? <button className="btn primary small" onClick={() => setViewing(true)}>View</button>
            : <button className="btn primary small" onClick={() => void desktop?.openPath(first.path!)}>Open</button>}<CopyButton className="btn small" copy={() => desktop!.copyFiles(e.files!.map((f) => f.path!))} /><button className="btn small" title="Show in folder" aria-label="Show in folder" onClick={() => desktop?.reveal(first.path!)}>Folder</button></>
          : first?.uri
          ? <><button className="btn primary small" onClick={() => void android!.open(first).catch(() => toast('No app on this phone opens that. It’s in Download, ZapHop.'))}>Open</button><button className="btn small" onClick={() => void android!.share(e.files!)}><Icon name="share" />Share</button></>
          : <button className="btn primary small" onClick={async () => { if (!(await saveFiles(e.files!))) toast('That file is no longer on this device. Ask for it again.', { tone: 'bad' }); }}><Icon name="download" />Save</button>)}
        {['failed', 'canceled'].includes(e.status) && hop.canRetry(e.id) && <button className="btn small" onClick={() => hop.retry(e.id)}><Icon name="retry" />Try again</button>}
        {!busy && e.status !== 'asking' && <button className="textlink quiet" aria-label="Remove from the list" onClick={() => hop.removeEntry(e.id)}><Icon name="close" size={17} /></button>}
      </div>
    </>
  );
}
