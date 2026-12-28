import '../app/app.css';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import Welcome from '../app/Welcome';
import { hop, useHop } from '../lib/hop';
import { Toasts, useAction } from '../ui/bits';
import { Icon, Mark } from '../ui/icons';

type Invite = Awaited<ReturnType<typeof hop.api.peekInvite>>;

/** Where a scanned code or an invite link lands. */
export default function Join() {
  const code = useParams().code!;
  const { phase, server } = useHop();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [person, setPerson] = useState('');
  const look = useAction();
  const join = useAction();
  const go = useNavigate();
  useEffect(() => { void look.run(async () => setInvite(await hop.api.peekInvite(code))); }, [code]);
  useEffect(() => { if (server?.account?.name) setPerson(server.account.name); }, [server?.account?.name]);

  if (look.error) return <Notice title="That code didn’t work" text={look.error} />;
  if (!invite || phase === 'loading') return <div className="splash"><Mark size={64} /></div>;
  // A brand new device names itself first, then comes back here.
  if (phase === 'new') return <><Welcome /><Toasts /></>;

  const mine = invite.kind === 'personal';
  const leaving = mine && (hop.home?.members.length ?? 0) > 1;
  return (
    <div className="welcome"><div className="welcome-card">
      <Mark size={60} />
      <h1>{mine ? `Join ${invite.from}?` : `Join ${invite.space}?`}</h1>
      <p>{mine ? 'Whatever you copy or send on one is ready on the other. Only do this for your own devices.' : `${invite.from} invited you. People there can send you things, and see this device’s name.`}</p>
      {leaving && <p className="error">This device will leave the {hop.home!.members.length - 1} it’s with now.</p>}
      <form onSubmit={(e) => { e.preventDefault(); void join.run(async () => { await hop.api.join(code, person); await hop.refresh(); go('/app', { replace: true }); }); }}>
        {!mine && <label className="field"><span>Your name</span><input className="input" required maxLength={40} value={person} onChange={(e) => setPerson(e.target.value)} /></label>}
        {join.error && <p className="error" role="alert">{join.error}</p>}
        <button className="btn primary wide" disabled={join.busy}>{mine ? 'Yes, it’s mine' : 'Join'}</button>
        <Link className="btn wide" to="/app">Not now</Link>
      </form>
    </div></div>
  );
}

export function Notice({ title, text }: { title: string; text: string }) {
  return <div className="splash"><Mark size={64} /><h1>{title}</h1><p>{text}</p><Link className="btn primary" to="/app">Open ZapHop<Icon name="send" /></Link></div>;
}
