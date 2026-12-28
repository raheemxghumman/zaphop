import { DOWNLOADS } from '@zaphop/core';
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useConfig } from '../lib/config';
import { kind as here } from '../platform/detect';
import { Icon, Mark, type IconName } from '../ui/icons';
import '../app/app.css';

/** ZapHop is not in any store, so each system asks once whether you trust it. */
export default function Install() {
  const c = useConfig();
  const { hash } = useLocation();
  useEffect(() => { document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); if (!hash) scrollTo(0, 0); }, [hash]);
  const guides: { id: string; mine: boolean; icon: IconName; name: string; file: ReactNode; steps: ReactNode[] }[] = [
    { id: 'windows', mine: here === 'windows', icon: 'winlogo', name: 'Windows', file: <a className="btn primary" href={c.windows_url || DOWNLOADS.windows}><Icon name="download" />Download for Windows</a>, steps: [
      <>Open the downloaded file.</>,
      <>If you see “Windows protected your PC”, click <b>More info</b>, then <b>Run anyway</b>. That appears because the app isn’t signed with a paid certificate.</>,
      <>If the firewall asks, allow <b>private networks</b>. Files then go straight across your Wi-Fi.</>] },
    { id: 'android', mine: here === 'android', icon: 'robot', name: 'Android', file: <a className="btn primary" href={c.android_url || DOWNLOADS.android}><Icon name="download" />Download the APK</a>, steps: [
      <>Open the downloaded file and tap <b>Settings</b> when Android asks about unknown apps.</>,
      <>Allow it for your browser, go back, and tap <b>Install</b>. If Play Protect steps in, choose <b>Install anyway</b>.</>,
      <>Allow notifications. Text then arrives with the app closed.</>] },
    { id: 'browser', mine: ['mac', 'linux', 'browser'].includes(here), icon: 'browser', name: 'Chrome, Edge, Brave, Arc', file: <a className="btn primary" href={c.extension_url || DOWNLOADS.extension}><Icon name="download" />Download the extension</a>, steps: [
      <>Unzip the file, and keep the folder somewhere it won’t be deleted.</>,
      <>Type <b>chrome://extensions</b> in the address bar and switch on <b>Developer mode</b>.</>,
      <>Click <b>Load unpacked</b> and pick the <b>ZapHop-Extension</b> folder.</>] },
    { id: 'iphone', mine: here === 'iphone' || here === 'ipad', icon: 'apple', name: 'iPhone and iPad', file: <Link className="btn primary" to="/app/iphone"><Icon name="iphone" />Open the iPhone guide</Link>, steps: [
      <>Open this website in Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>.</>,
      <>Open ZapHop from there and follow the guide to add two Shortcuts.</>,
      <>Put them on a double tap of the back and on the Action Button.</>] },
  ];
  return (
    <main className="page">
      <header className="row"><Link to="/" className="brand"><Mark size={34} />ZapHop</Link></header>
      <h1>Install ZapHop</h1>
      {guides.sort((a, b) => Number(b.mine) - Number(a.mine)).map((g) => (
        <section className="block" id={g.id} key={g.id}>
          <header><h2 className="row"><Icon name={g.icon} size={26} weight={g.icon === 'browser' ? 'duotone' : 'fill'} />{g.name}</h2></header>
          {g.file}
          <ol className="steps">{g.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </section>
      ))}
      <p className="muted">Don’t want to install anything? <Link to="/app">Use ZapHop in the browser</Link>.</p>
    </main>
  );
}
