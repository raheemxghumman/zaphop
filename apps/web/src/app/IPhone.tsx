import { useState, type ReactNode } from 'react';
import { hop, useHop, backend } from '../lib/hop';
import { origin } from '../lib/share';
import { isApple, isInstalled, kind } from '../platform/detect';
import { ConfirmButton, CopyButton, oops, Qr, useAction } from '../ui/bits';
import { Icon } from '../ui/icons';

/** Two Shortcuts give an iPhone what Apple does not offer to websites. */
export default function IPhone() {
  const { server } = useHop();
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();
  const { shortcut_send_url: sendUrl, shortcut_get_url: getUrl } = server!.config;
  const linked = server!.device.shortcut;

  if (!isApple) {
    return (
      <div className="page">
        <section className="block">
          <h2>Open this on your iPhone</h2>
          <p>Shortcuts belong to one phone, so set them up there. Point the iPhone’s camera at this.</p>
          <Qr value={`${origin}/app/iphone`} label="Opens iPhone setup" />
        </section>
      </div>
    );
  }
  const link = (what: 'send' | 'get') => `${backend.url}/functions/v1/hop/${what}?code=${code}${what === 'get' ? '&format=text' : ''}`;
  return (
    <div className="page">
      {!isInstalled && (
        <Step n={1} title="Put ZapHop on your Home Screen">
          <p>In Safari, tap Share <Icon name="share" size={18} />, then “Add to Home Screen”. Open it from there and carry on.</p>
          <p className="muted">It becomes a full-screen app and can notify you. The Home Screen copy starts fresh, so add it to your devices once more.</p>
        </Step>
      )}
      <Step n={isInstalled ? 1 : 2} title="Get this phone’s code">
        {code ? <><p className="linkbox">{code}</p><CopyButton text={code} label="Copy code" className="btn primary" /><p className="muted">Shown once. Treat it like a password: it can send and receive as this phone.</p></>
          : <><p>{linked ? 'A Shortcut is already linked. A new code replaces it, and the old one stops working.' : 'The Shortcuts use it to act as this phone.'}</p>
            <button className="btn primary" disabled={busy} onClick={() => void run(async () => { setCode(await hop.api.rpc<string>('shortcut_code')); await hop.refresh(); })}>{linked ? 'Make a new code' : 'Make a code'}</button></>}
        {linked && <ConfirmButton label="Turn Shortcuts off" ask="Stop them working?" onYes={() => hop.api.rpc('shortcut_code', { p_cancel: true }).then(async () => { setCode(''); await hop.refresh(); }, oops)} />}
        {error && <p className="error" role="alert">{error}</p>}
      </Step>
      <Step n={isInstalled ? 2 : 3} title="Add the two Shortcuts">
        {sendUrl && getUrl ? (
          <><p>Paste your code when each one asks.</p><div className="row"><a className="btn primary" href={sendUrl}>Add “Zap”</a><a className="btn primary" href={getUrl}>Add “Hop”</a></div></>
        ) : code ? (
          <>
            <Recipe name="Zap" what="sends what you copied" link={link('send')} steps={[
              <>Add <b>Get Contents of URL</b> and paste the link into it.</>,
              <>Tap the arrow on that step. Set Method to <b>POST</b> and Request Body to <b>JSON</b>.</>,
              <>Tap <b>Add new field</b>, then <b>Text</b>. For the key type <b>text</b>. For the value pick <b>Clipboard</b> above the keyboard.</>]} />
            <Recipe name="Hop" what="gets the latest thing sent to you" link={link('get')} steps={[
              <>Add <b>Get Contents of URL</b> and paste the link into it.</>,
              <>Add <b>Copy to Clipboard</b>. It should read “Copy <b>Contents of URL</b> to clipboard”.</>,
              <>Run it after copying something on another device. With nothing new waiting, it may empty this phone’s clipboard.</>]} />
          </>
        ) : <p className="muted">Make a code first.</p>}
      </Step>
      <Step n={isInstalled ? 3 : 4} title="Give them a gesture">
        <ul className="ways-list">
          <li><b>Zap on a double tap</b> Settings, Accessibility, Touch, Back Tap, Double Tap, Zap.</li>
          <li><b>Hop on the Action Button</b> Settings, Action Button, Shortcut, Hop.</li>
          <li><b>No Action Button?</b> Use Back Tap’s Triple Tap for Hop, or add both to your Home Screen.</li>
        </ul>
      </Step>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return <section className="block step"><kbd>{n}</kbd><div><h2>{title}</h2>{children}</div></section>;
}
function Recipe({ name, what, link, steps }: { name: string; what: string; link: string; steps: ReactNode[] }) {
  return (
    <div className="recipe">
      <h3>{name} <small>{what}</small></h3>
      <CopyButton text={link} label={`Copy ${name}’s link`} className="btn small" />
      <ol><li>Open the Shortcuts app, tap +, and name it <b>{name}</b>.</li>{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </div>
  );
}
