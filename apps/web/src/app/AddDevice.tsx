import { spaced, type Space } from '@zaphop/core';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { hop } from '../lib/hop';
import { codeFrom, joinLink, origin } from '../lib/share';
import { CopyButton, Qr, Sheet, useAction } from '../ui/bits';
import { Scanner } from './Scanner';

export default function AddDevice({ space, onClose }: { space: Space; onClose: () => void }) {
  const mine = space.kind === 'personal';
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [enter, setEnter] = useState(false);
  const { busy, error, run } = useAction();
  const before = useRef(space.members.length);

  // Codes are single use and short lived, so replace them as they run out.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, gone = false;
    const make = () => void run(async () => {
      const i = await hop.api.invite(space.id);
      if (gone) return;
      setInvite(i);
      t = setTimeout(make, Math.min(2 ** 31 - 1, Date.parse(i.expiresAt) - Date.now() - 5000));
    });
    make();
    return () => { gone = true; clearTimeout(t); };
  }, [space.id]);
  useEffect(() => { if (space.members.length > before.current) onClose(); }, [space.members.length]);

  const join = (raw: string) => run(async () => { await hop.api.join(codeFrom(raw)); await hop.refresh(); onClose(); });
  if (enter) {
    return (
      <Sheet title="Enter a code" onClose={onClose}>
        <form onSubmit={(e) => { e.preventDefault(); void join(typed); }}>
          <input className="input code" autoFocus aria-label="Code" value={typed} maxLength={14} placeholder="K7M2QX" onChange={(e) => setTyped(e.target.value)} />
          <Scanner onCode={(c) => void join(c)} />
          {mine && space.members.length > 1 && <p className="muted">This device leaves its current group of devices and joins the other one.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary wide" disabled={busy || codeFrom(typed).length < 6}>Join</button>
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet title={mine ? 'Add your device' : `Invite to ${space.name}`} onClose={onClose}>
      <p>{mine ? 'Point your other device’s camera at this.' : 'Send this link. It works for a week, for up to 50 devices.'}</p>
      {invite ? <Qr value={joinLink(invite.code)} label="Pairing code" /> : <div className="qr wait" />}
      {mine
        ? <p className="bigcode"><small>or open {origin.replace(/^https?:\/\//, '')} there and type</small><b data-testid="code">{invite ? spaced(invite.code) : '··· ···'}</b></p>
        : invite && <CopyButton text={joinLink(invite.code)} label="Copy link" className="btn primary wide" />}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {mine && <button className="btn small" onClick={() => setEnter(true)}>I have a code from the other device</button>}
        {mine && <Link to="/app/iphone" className="btn small">iPhone Shortcuts</Link>}
      </div>
    </Sheet>
  );
}
