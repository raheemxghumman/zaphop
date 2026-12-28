import '../app/app.css';
import { bytes } from '@zaphop/core';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { hop } from '../lib/hop';
import { takeDrop } from '../lib/share';
import { download } from '../platform/files';
import { CopyButton, Toasts, useAction } from '../ui/bits';
import { Mark } from '../ui/icons';
import { Notice } from './Join';

/** Opens a one-time link. Waits for a tap, so link previews cannot use it up. */
export default function Drop() {
  const code = useParams().code!;
  const [secret] = useState(() => location.hash.slice(1));
  const [got, setGot] = useState<{ text: string } | File | null>(null);
  const [part, setPart] = useState(0);
  const [size, setSize] = useState(0);
  const look = useAction();
  const open = useAction();
  useEffect(() => { void look.run(async () => setSize((await hop.api.rpc<{ size: number }>('drop_peek', { p_code: code }, false)).size)); }, [code]);

  if (look.error || !secret) return <Notice title="This link is used up" text={secret ? 'It was opened already, or it expired. Ask for a new one.' : 'Part of the link is missing. Ask for it again and copy all of it.'} />;
  return (
    <div className="welcome"><div className="welcome-card">
      <Mark size={60} />
      {!got ? (
        <>
          <h1>Something for you</h1>
          <p>{size ? `A file, ${bytes(size)}. ` : ''}It opens once, then it’s gone. Open it when you’re ready to keep it.</p>
          {open.error && <p className="error" role="alert">{open.error}</p>}
          <button className="btn primary wide" disabled={open.busy || look.busy} onClick={() => void open.run(async () => setGot(await takeDrop(code, secret, setPart)))}>
            {open.busy ? (size ? `Getting it, ${Math.round((part / size) * 100)}%` : 'Opening…') : 'Open it'}
          </button>
        </>
      ) : got instanceof File ? (
        <><h1>Here it is</h1><p className="linkbox">{got.name} ({bytes(got.size)})</p><button className="btn primary wide" onClick={() => download(got, got.name)}>Save file</button></>
      ) : (
        <><h1>Here it is</h1><p className="linkbox said">{got.text}</p><CopyButton text={got.text} className="btn primary wide" /></>
      )}
      <Link className="textlink" to="/">What is ZapHop?</Link>
    </div><Toasts /></div>
  );
}
