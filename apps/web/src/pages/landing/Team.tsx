import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState } from 'react';
import { fly } from '../../lib/fly';
import { Icon, type IconName } from '../../ui/icons';

const PEOPLE: { id: string; name: string; on: string; icon: IconName }[] = [
  { id: 'noor', name: 'Noor', on: 'Laptop', icon: 'windows' }, { id: 'sam', name: 'Sam', on: 'iPhone', icon: 'iphone' },
  { id: 'ines', name: 'Inés', on: 'Desktop', icon: 'linux' }, { id: 'theo', name: 'Theo', on: 'Tablet', icon: 'ipad' }];

/** Choose who gets it, press send. */
export default function Team() {
  const box = useRef<HTMLDivElement>(null);
  const [to, setTo] = useState<string[]>(['noor', 'ines']);
  const [got, setGot] = useState<string[]>([]);
  const toggle = (id: string) => { setGot((g) => g.filter((x) => x !== id)); setTo((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id])); };
  const send = () => {
    setGot([]);
    to.forEach((id, i) => setTimeout(() => void fly(box.current?.querySelector('[data-file]'), box.current?.querySelector(`[data-p="${id}"]`), 'Brand-guide.pdf').then(() => setGot((g) => [...g, id])), i * 130));
  };
  return (
    <div className="team" ref={box}>
      <ul>
        {PEOPLE.map((p) => (
          <li key={p.id}><button data-p={p.id} role="checkbox" aria-checked={to.includes(p.id)} onClick={() => toggle(p.id)}>
            <Icon name={p.icon} size={26} weight={to.includes(p.id) ? 'duotone' : 'light'} />
            <span><b>{p.name}</b><small>{p.on}</small></span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.i key={got.includes(p.id) ? 'got' : to.includes(p.id) ? 'to' : 'no'} className={got.includes(p.id) ? 'tick got' : to.includes(p.id) ? 'tick to' : 'tick'}
                initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>{got.includes(p.id) ? 'Got it' : to.includes(p.id) && <Icon name="check" size={13} weight="bold" />}</motion.i>
            </AnimatePresence>
          </button></li>
        ))}
      </ul>
      <div className="team-send"><span data-file><Icon name="file" size={22} weight="duotone" />Brand-guide.pdf</span>
        <button className="btn primary" disabled={!to.length} onClick={send}>Send to {to.length === PEOPLE.length ? 'everyone' : to.length || 'nobody'}<Icon name="send" size={18} className="go" /></button></div>
    </div>
  );
}
