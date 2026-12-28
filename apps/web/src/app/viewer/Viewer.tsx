import './viewer.css';
import { bytes, type SavedFile } from '@zaphop/core';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { extension, iconOf, previewOf } from '../../lib/preview';
import { desktop } from '../../platform/native';
import { CopyButton, toast, Toasts } from '../../ui/bits';
import { Icon } from '../../ui/icons';

const Pdf = lazy(() => import('./Pdf'));
const Word = lazy(() => import('./Word'));

/** What the desktop app can say about a received file. */
type Source = { url: string } | 'loading' | 'missing';

function useSource(file: SavedFile): Source {
  const [source, set] = useState<Source>('loading');
  useEffect(() => {
    let on = true;
    set('loading');
    void desktop!.fileUrl(file.path!).then((url) => on && set(url ? { url } : 'missing'), () => on && set('missing'));
    return () => { on = false; };
  }, [file.path]);
  return source;
}

const copy = (files: SavedFile[]) => desktop!.copyFiles(files.map((f) => f.path!));
/** For terminals: they paste text, and only the first of several copied files. */
const paths = (files: SavedFile[]) => files.map((f) => `"${f.path}"`).join(' ');
const open = (f: SavedFile) => void desktop!.openPath(f.path!).then((problem) => problem && toast('Windows couldn’t open that file.', { tone: 'bad' }));

/** Received files, like a folder. Each one can be looked at, copied and opened. */
export default function Viewer({ files, from, onClose }: { files: SavedFile[]; from: string; onClose: () => void }) {
  const many = files.length > 1;
  const [at, setAt] = useState<number | null>(many ? null : 0);
  const ref = useRef<HTMLDialogElement>(null);
  const file = at === null ? null : files[at]!;
  const back = () => (many && at !== null ? setAt(null) : onClose());
  const step = (n: number) => setAt((i) => (i === null ? i : (i + n + files.length) % files.length));

  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);

  // The button that was pressed is gone after a change of view. Keep the keys working.
  useEffect(() => { if (!ref.current!.contains(document.activeElement) || document.activeElement === document.body) ref.current!.focus(); }, [at]);

  const keys = (e: React.KeyboardEvent) => {
    if (!file || (e.target as Element).closest('input, textarea, video, audio')) return;
    if (many && e.key === 'ArrowRight') step(1);
    else if (many && e.key === 'ArrowLeft') step(-1);
    else if (e.ctrlKey && e.key === 'c' && !String(getSelection())) void copy([file]).then((ok) => toast(ok ? 'Copied' : 'That couldn’t be copied.', ok ? {} : { tone: 'bad' }));
    else return;
    e.preventDefault();
  };

  return (
    <dialog ref={ref} tabIndex={-1} className="viewer" aria-label={file?.name ?? `${files.length} files`} onKeyDown={keys}
      onCancel={(e) => { e.preventDefault(); back(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <header>
        {many && file && <button className="btn small square" aria-label="Back to all files" onClick={() => setAt(null)}><Icon name="back" /></button>}
        <div className="viewer-title">
          <h2 title={file?.name}>{file ? file.name : `${files.length} files`}</h2>
          <p>{file ? `${bytes(file.size)}${many ? `, ${at! + 1} of ${files.length}` : ''}` : `${bytes(files.reduce((n, f) => n + f.size, 0))}, from ${from}`}</p>
        </div>
        <CopyButton key={at ?? 'all'} className="btn small" label={file ? 'Copy' : 'Copy all'} copy={() => copy(file ? [file] : files)} />
        {file ? <button className="btn small" onClick={() => open(file)}>Open</button>
          : <CopyButton key="paths" className="btn small" label="Copy paths" text={paths(files)} />}
        <button className="btn small" aria-label="Show in folder" title="Show in folder" onClick={() => desktop!.reveal((file ?? files[0]!).path!)}><Icon name="folder" size={18} />Folder</button>
        <button className="btn small square" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      {file ? (
        <div className="viewer-body">
          <Show key={file.path} file={file} />
          {many && <><button className="turn left" aria-label="Previous file" onClick={() => step(-1)}><Icon name="left" size={22} weight="bold" /></button>
            <button className="turn right" aria-label="Next file" onClick={() => step(1)}><Icon name="right" size={22} weight="bold" /></button></>}
        </div>
      ) : <ul className="files">{files.map((f, i) => <Item key={f.path} file={f} onView={() => setAt(i)} />)}</ul>}
      <Toasts />
    </dialog>
  );
}

function Item({ file, onView }: { file: SavedFile; onView: () => void }) {
  return (
    <li>
      <button className="file-face" onClick={onView} aria-label={`View ${file.name}`}><Thumb file={file} /></button>
      <b title={file.name}>{file.name}</b><small>{bytes(file.size)}</small>
      <div className="row"><CopyButton className="btn small" copy={() => copy([file])} /><button className="btn small" aria-label={`Open ${file.name}`} onClick={() => open(file)}>Open</button></div>
    </li>
  );
}

function Thumb({ file }: { file: SavedFile }) {
  const source = useSource(file);
  const [failed, setFailed] = useState(false);
  const how = previewOf(file);
  if (source === 'missing') return <span className="face-icon"><Icon name="file" size={44} weight="light" /><small>Moved or deleted</small></span>;
  if (source !== 'loading' && !failed) {
    if (how === 'image') return <img src={source.url} alt="" loading="lazy" onError={() => setFailed(true)} />;
    if (how === 'photo') return <Photo file={file} size={400} onFail={() => setFailed(true)} />;
    if (how === 'video') return <video src={`${source.url}#t=0.1`} muted preload="metadata" onError={() => setFailed(true)} />;
  }
  return <span className="face-icon"><Icon name={iconOf(file)} size={52} weight="duotone" /><small>{extension(file.name).toUpperCase()}</small></span>;
}

/** Formats that Windows can draw and a web page cannot, such as HEIC. */
function Photo({ file, size, onFail }: { file: SavedFile; size: number; onFail: () => void }) {
  const [src, set] = useState('');
  useEffect(() => {
    let on = true;
    void desktop!.picture(file.path!, size).then((s) => on && (s ? set(s) : onFail()), () => on && onFail());
    return () => { on = false; };
  }, [file.path]);
  return src ? <img src={src} alt={file.name} /> : null;
}

function Show({ file }: { file: SavedFile }) {
  const source = useSource(file);
  const [failed, setFailed] = useState(false);
  const how = previewOf(file);
  const fail = () => setFailed(true);
  if (source === 'loading') return <p className="viewer-note">Loading…</p>;
  if (source === 'missing') return <div className="viewer-note"><Icon name="file" size={52} weight="light" /><p>This file was moved or deleted.</p></div>;
  if (failed || !how) {
    return (
      <div className="viewer-note"><Icon name={iconOf(file)} size={64} weight="duotone" />
        <p>{failed ? 'This file can’t be shown here.' : `${extension(file.name).toUpperCase() || 'These'} files can’t be shown here.`} Open it in its own program.</p>
        <button className="btn primary" onClick={() => open(file)}>Open</button></div>
    );
  }
  const wait = <p className="viewer-note">Loading…</p>;
  if (how === 'image') return <div className="viewer-picture"><img src={source.url} alt={file.name} onError={fail} /></div>;
  if (how === 'photo') return <div className="viewer-picture"><Photo file={file} size={2000} onFail={fail} /></div>;
  if (how === 'video') return <div className="viewer-picture"><video src={source.url} controls autoPlay onError={fail} /></div>;
  if (how === 'audio') return <div className="viewer-note"><Icon name="audio" size={64} weight="duotone" /><audio src={source.url} controls onError={fail} /></div>;
  if (how === 'pdf') return <Suspense fallback={wait}><Pdf url={source.url} onFail={fail} /></Suspense>;
  if (how === 'word') return <Suspense fallback={wait}><Word url={source.url} onFail={fail} /></Suspense>;
  return <Text url={source.url} size={file.size} onFail={fail} />;
}

const TEXT_MAX = 1_000_000;
function Text({ url, size, onFail }: { url: string; size: number; onFail: () => void }) {
  const [text, set] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void (async () => {
      const raw = new Uint8Array(await (await fetch(url, { headers: { Range: `bytes=0-${TEXT_MAX - 1}` } })).arrayBuffer());
      const code = raw[0] === 0xff && raw[1] === 0xfe ? 'utf-16le' : raw[0] === 0xfe && raw[1] === 0xff ? 'utf-16be' : 'utf-8';
      if (on) set(new TextDecoder(code).decode(raw));
    })().catch(() => on && onFail());
    return () => { on = false; };
  }, [url]);
  if (text === null) return <p className="viewer-note">Loading…</p>;
  return <div className="viewer-text"><pre>{text}</pre>{size > TEXT_MAX && <p className="muted">Only the first 1 MB is shown. Open the file to see the rest.</p>}</div>;
}
