import { useState } from 'react';
import { signIn, signUp } from '../lib/account';
import { useAction } from '../ui/bits';

export default function AccountForm({ start = 'up', before, onDone }: { start?: 'up' | 'in'; before?: () => Promise<void>; onDone?: () => void }) {
  const [mode, setMode] = useState(start);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run, setError } = useAction();
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (mode === 'up' && password.length < 8) return setError('Use a password with at least 8 characters.');
      void run(async () => {
        await before?.();
        await (mode === 'up' ? signUp(email.trim(), password, name.trim()) : signIn(email.trim(), password));
      }).then((ok) => ok && onDone?.());
    }}>
      {mode === 'up' && <label className="field"><span>Your name</span><input className="input" value={name} autoComplete="name" maxLength={40} onChange={(e) => setName(e.target.value)} /></label>}
      <label className="field"><span>Email</span><input className="input" type="email" required value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="field"><span>Password</span><input className="input" type="password" required value={password} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
        {mode === 'up' && <small>At least 8 characters. Keep it somewhere safe.</small>}</label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="key cobalt wide" disabled={busy}>{busy ? 'One moment…' : mode === 'up' ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="textlink" onClick={() => { setMode(mode === 'up' ? 'in' : 'up'); setError(''); }}>
        {mode === 'up' ? 'I already have an account' : 'Create an account instead'}
      </button>
    </form>
  );
}
