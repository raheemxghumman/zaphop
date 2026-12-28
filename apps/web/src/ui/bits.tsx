import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import { hop } from '../lib/hop';
import { Icon, type IconName } from './icons';

/* Toasts ------------------------------------------------------------------- */

interface Toast { id: number; text: string; tone?: 'bad'; action?: { label: string; run: () => void } }
let toasts: Toast[] = [];
let nextId = 1;
const watchers = new Set<() => void>();
const publish = (t: Toast[]) => { toasts = t; watchers.forEach((f) => f()); };

export function toast(text: string, extra: Partial<Omit<Toast, 'id' | 'text'>> = {}) {
  const id = nextId++;
  publish([...toasts.slice(-2), { id, text, ...extra }]);
  setTimeout(() => publish(toasts.filter((t) => t.id !== id)), extra.action ? 9000 : 3600);
}
export const oops = (e: unknown) => toast(e instanceof Error ? e.message : 'Something went wrong. Try again.', { tone: 'bad' });

export function Toasts() {
  const list = useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, () => toasts);
  return (
    <div className="toasts" role="status">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div key={t.id} layout className={`toast ${t.tone ?? ''}`} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 480, damping: 30 }}>
            <span>{t.text}</span>
            {t.action && <button className="btn primary small" onClick={() => { t.action!.run(); publish(toasts.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* Sheet: a bottom sheet on phones, a centred panel elsewhere ---------------- */

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-body">
        <header><h2>{title}</h2><button className="btn small square" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

/* Small controls ------------------------------------------------------------ */

export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="line">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </label>
  );
}

export function CopyButton({ text, copy, label = 'Copy', className = 'btn' }: { text?: string; copy?: () => Promise<boolean>; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={className} onClick={async () => {
      if (!(await (copy ? copy() : hop.copy(text!)))) return toast(copy ? 'That couldn’t be copied. The file may have been moved or deleted.' : 'Copying was blocked. Select the text and copy it yourself.', { tone: 'bad' });
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    }}><Icon name={done ? 'check' : 'copy'} />{done ? 'Copied' : label}</button>
  );
}

/** Destructive actions ask once, in place, instead of using a browser dialog. */
export function ConfirmButton({ label, ask, icon, onYes, className = 'btn small danger' }: {
  label: string; ask: string; icon?: IconName; onYes: () => unknown; className?: string;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(t);
  }, [asking]);
  return (
    <button className={className} onClick={() => { if (asking) { setAsking(false); void onYes(); } else setAsking(true); }}>
      {icon && !asking && <Icon name={icon} />}{asking ? ask : label}
    </button>
  );
}

export function Qr({ value, label }: { value: string; label: string }) {
  return <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: renderSVG(value, { border: 2, blackColor: '#14161a', whiteColor: '#fff' }) }} />;
}

/** Runs an async action with a busy flag and readable errors. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try { await work(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'); return false; }
    finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}
