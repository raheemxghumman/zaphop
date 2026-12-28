import { bytes, RELAY_MAX } from '@zaphop/core';
import { useRef, useState } from 'react';
import { makeDrop } from '../lib/share';
import { CopyButton, Qr, Sheet, useAction } from '../ui/bits';

/** For somebody who has no ZapHop: a link that opens once. */
export default function OneTimeLink({ text, onClose }: { text: string; onClose: () => void }) {
  const [value, setValue] = useState(text);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const { busy, error, run, setError } = useAction();
  return (
    <Sheet title="One-time link" onClose={onClose}>
      {link ? (
        <>
          <p>Whoever opens it first gets it. Then it stops working. Unopened, it lasts 24 hours.</p>
          <Qr value={link} label="QR code for the link" />
          <p className="linkbox">{link}</p>
          <CopyButton text={link} label="Copy link" className="btn primary wide" />
        </>
      ) : (
        <>
          <p>Send something to a person who doesn’t have ZapHop. It’s encrypted before it leaves this device.</p>
          {file
            ? <p className="linkbox">{file.name} ({bytes(file.size)}) <button className="textlink" onClick={() => setFile(null)}>Remove</button></p>
            : <textarea className="input" rows={4} aria-label="Text for the link" placeholder="Type or paste text" value={value} onChange={(e) => setValue(e.target.value)} />}
          <input ref={picker} type="file" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && f.size > RELAY_MAX) setError('One-time links hold files up to 50 MB.'); else if (f) { setError(''); setFile(f); }
          }} />
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button className="btn" onClick={() => picker.current!.click()}>Choose a file</button>
            <button className="btn primary" disabled={busy || (!file && !value.trim())} onClick={() => void run(async () => setLink(await makeDrop(file ?? { text: value })))}>
              {busy ? 'Locking it…' : 'Make the link'}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
