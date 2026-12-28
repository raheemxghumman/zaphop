import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { hop } from '../lib/hop';
import { codeFrom } from '../lib/share';
import { suggestedName, kind } from '../platform/detect';
import { android } from '../platform/android';
import { desktop } from '../platform/native';
import { Mark } from '../ui/icons';
import { useAction } from '../ui/bits';
import AccountForm from './AccountForm';
import { Scanner } from './Scanner';

/** First run. One field, already filled in. */
export default function Welcome({ then }: { then?: () => void }) {
  const [name, setName] = useState(desktop?.deviceName || suggestedName[kind]);
  useEffect(() => { void android?.info().then((i) => setName(i.name)); }, []);
  const [how, setHow] = useState<'fresh' | 'code' | 'account'>('fresh');
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();
  const go = useNavigate();

  const begin = (raw?: string) => run(async () => {
    const c = raw ? codeFrom(raw) : '';
    if (raw !== undefined) await hop.api.peekInvite(c); // refuse a bad code before creating anything
    if (!hop.deviceId) await hop.create(name);
    if (c) { await hop.api.join(c); await hop.refresh(); }
    if (android) await android.askNotices();
    then?.();
  });

  return (
    <div className="welcome">
      <div className="welcome-card">
        <Mark size={60} />
        <h1>{how === 'code' ? 'Join your other device' : how === 'account' ? 'Bring back your devices' : 'What’s this device called?'}</h1>
        {how !== 'account' && (
          <form onSubmit={(e) => { e.preventDefault(); void begin(how === 'code' ? code : undefined); }}>
            <label className="field"><span className={how === 'fresh' ? 'sr' : ''}>Name of this device</span>
              <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </label>
            {how === 'code' && (
              <>
                <label className="field"><span>Code from your other device</span>
                  <input className="input code" value={code} autoFocus autoComplete="off" autoCapitalize="characters" placeholder="K7M2QX"
                    maxLength={14} onChange={(e) => setCode(e.target.value)} />
                </label>
                <Scanner onCode={(c) => { setCode(codeFrom(c)); void begin(c); }} />
              </>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary wide" disabled={busy || (how === 'code' && codeFrom(code).length < 6)}>{busy ? 'Setting up…' : how === 'code' ? 'Join' : 'Start hopping'}</button>
          </form>
        )}
        {how === 'account' && <AccountForm start="in" before={async () => { if (!hop.deviceId) await hop.create(name); }} onDone={() => { then?.(); go('/app'); }} />}
        <div className="welcome-alt">
          {how !== 'fresh' && <button className="btn small" onClick={() => setHow('fresh')}>Start fresh</button>}
          {how !== 'code' && <button className="btn small" onClick={() => setHow('code')}>I have a code</button>}
          {how !== 'account' && <button className="btn small" onClick={() => setHow('account')}>Sign in</button>}
        </div>
      </div>
    </div>
  );
}
