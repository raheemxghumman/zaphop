import { bytes } from '@zaphop/core';
import { useEffect, useState } from 'react';
import { desktop, type OfflineEvent, type OfflineInfo } from '../platform/native';
import { CopyButton, Qr, useAction } from '../ui/bits';

/** No-internet mode, only in the Windows app. */
export default function Offline() {
  const [info, setInfo] = useState<OfflineInfo | null>(null);
  const [got, setGot] = useState<OfflineEvent[]>([]);
  const { busy, error, run } = useAction();
  const start = () => run(async () => setInfo(await desktop!.offline.start()));
  useEffect(() => {
    desktop!.offline.onEvent((e) => setGot((g) => [e, ...g].slice(0, 30)));
    return () => { void desktop!.offline.stop(); };
  }, []);

  if (!info) {
    return (
      <div className="page"><section className="block">
        <h2>No internet mode</h2>
        <p>Your phone talks to this laptop directly. No router, no internet, nothing to install on the phone.</p>
        <p className="muted">Leaving this screen turns it off. While it’s on, your laptop’s own Wi-Fi may pause for a moment.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy} onClick={() => void start()}>{busy ? 'Making a network…' : 'Turn it on'}</button>
      </section></div>
    );
  }
  return (
    <div className="page">
      <section className="block step"><kbd>1</kbd><div>
        <h2>Join the network</h2>
        {info.ssid ? (
          <><p>Point the phone’s camera at this to join <b>{info.ssid}</b>. Password: <b>{info.password}</b></p>
            <Qr value={`WIFI:T:WPA;S:${info.ssid};P:${info.password};;`} label="Joins the laptop’s Wi-Fi" />
            <p className="muted">The phone may warn that this Wi-Fi has no internet. Stay connected.</p></>
        ) : <p>This laptop can’t make its own network. Turn on the phone’s Personal Hotspot and connect the laptop to it, or put both on the same Wi-Fi. Then press “Check again”.</p>}
        <button className="btn small" disabled={busy} onClick={() => void start()}>Check again</button>
      </div></section>
      <section className="block step"><kbd>2</kbd><div>
        <h2>Open the page</h2>
        {info.url ? <><p>Then point the camera at this one.</p><Qr value={info.url} label="Opens the laptop’s page" /><p className="linkbox">{info.url}</p></> : <p>Connect to a network first.</p>}
      </div></section>
      {got.length > 0 && (
        <section className="block"><h2>From the phone</h2>
          <ul className="people">{got.map((e, i) => <li key={got.length - i}>
            {e.type === 'text' ? <><span className="said">{e.text}</span><CopyButton text={e.text} className="btn small" /></>
              : <><span><b>{e.name}</b><small>{bytes(e.size)}</small></span><button className="btn small" onClick={() => desktop!.openPath(e.path)}>Open</button></>}
          </li>)}</ul>
        </section>
      )}
    </div>
  );
}
