import '../app/app.css';
import { REPO } from '@zaphop/core';
import { Link } from 'react-router';
import { Mark } from '../ui/icons';

const PARTS: [string, string[]][] = [
  ['Text', ['Travels encrypted to our server and on to your devices. The server handles it in readable form, because iPhone Shortcuts can’t decrypt.', 'It’s deleted as soon as every device it was meant for has it, and after 24 hours at the latest.']],
  ['Files', ['Sent straight from device to device when possible. Those never touch our server.', 'Otherwise your device encrypts the file first, and only the receiving device can open it. It’s deleted after delivery, or after 24 hours.', 'Exception: a file sent to an iPhone that is only reachable through its Shortcut waits without that extra encryption.']],
  ['One-time links', ['Encrypted on your device. The key is part of the link, after the #, and browsers don’t send that part to servers.']],
  ['What we store', ['For each device: the name you gave it, its type, when it was last online, and which groups it’s in.', 'With an account: your email address, your settings and a scrambled password.', 'Daily totals, such as how many texts were sent. Never what was in them.']],
  ['What we don’t do', ['No ads, no trackers, no analytics scripts, no selling data.', 'Your recent list stays on your device.']],
  ['Who runs the servers', ['Supabase holds the database and waiting files, in Sydney, Australia. Netlify serves this website. To connect two devices directly, ZapHop asks Cloudflare’s or Google’s servers for your public address.']],
  ['Deleting', ['Settings, Reset this device removes the device. Settings, Delete account removes the account.', 'A device nobody opens for a long time is removed on its own.']],
];

export default function Privacy() {
  return (
    <div className="page prose">
      <Link to="/" className="rail-brand" aria-label="ZapHop home"><Mark size={48} /></Link>
      <h1>Privacy</h1>
      {PARTS.map(([h, list]) => <section key={h}><h2>{h}</h2>{list.map((t) => <p key={t}>{t}</p>)}</section>)}
      <p>Don’t take our word for it. <a href={REPO}>Read the code</a>.</p>
    </div>
  );
}
