import { AnimatePresence, motion, useInView, useSpring } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fly } from '../../lib/fly';
import { useReducedMotion } from '../../lib/theme';
import { Icon, type IconName } from '../../ui/icons';

const PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" fill="#f4b183"/><circle cx="84" cy="30" r="11" fill="#fff1dc"/><path d="M0 52l26-20 22 16 20-13 52 27v18H0z" fill="#8a4a34"/><path d="M0 63l38-15 34 14 48-10v28H0z" fill="#3d2a2b"/></svg>')}`;

interface Thing { id: string; icon: IconName; label: string; value: string; photo?: boolean }
const THINGS: Thing[] = [
  { id: 'place', icon: 'pin', label: 'Address', value: '14 Harbour St' },
  { id: 'link', icon: 'link', label: 'Booking', value: 'tables.example' },
  { id: 'code', icon: 'key', label: 'Door code', value: '2846#' },
  { id: 'photo', icon: 'image', label: 'Photo', value: 'Sunset.jpg', photo: true },
];

/** A working miniature of the product. Tap on one device, watch the other. */
export default function Demo() {
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { amount: 0.35 });
  const [landed, setLanded] = useState<string[]>([]);
  const [copied, setCopied] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [mine, setMine] = useState(false); // somebody took over from autoplay
  const busy = useRef(false);
  const at = (name: string) => box.current?.querySelector(`[data-at="${name}"]`);

  const send = useCallback(async (t: Thing) => {
    if (busy.current) return;
    busy.current = true;
    setCopied(t.id);
    await new Promise((r) => setTimeout(r, 260));
    await fly(at(`from-${t.id}`), at(`to-${t.id}`), t.value, t.photo ? PHOTO : undefined);
    setLanded((l) => (l.includes(t.id) ? l : [...l, t.id]));
    setCopied('');
    busy.current = false;
  }, []);

  const reply = async () => {
    const text = typed.trim();
    if (!text) return;
    setMine(true);
    setTyped('');
    await fly(at('reply'), at('island'), text);
    setNote(text);
  };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 4500); return () => clearTimeout(t); }, [note]);

  useEffect(() => {
    if (!seen || mine || still) return;
    const next = THINGS.find((t) => !landed.includes(t.id));
    const t = setTimeout(() => (next ? void send(next) : setLanded([])), next ? (landed.length ? 1500 : 900) : 3200);
    return () => clearTimeout(t);
  }, [seen, mine, still, landed, send]);

  // The pair leans gently towards the pointer.
  const rx = useSpring(0, { stiffness: 90, damping: 18 });
  const ry = useSpring(0, { stiffness: 90, damping: 18 });

  return (
    <div className="demo" ref={box}
      onPointerMove={(e) => { if (still || e.pointerType !== 'mouse') return; /* Never move a control under the pointer. */ if ((e.target as Element).closest('button, input')) { rx.jump(rx.get()); ry.jump(ry.get()); return; } const r = e.currentTarget.getBoundingClientRect(); ry.set(((e.clientX - r.left) / r.width - 0.5) * 14); rx.set((0.5 - (e.clientY - r.top) / r.height) * 8); }}
      onPointerLeave={() => { rx.set(0); ry.set(0); }}>
      <motion.div className="pair" style={{ rotateX: rx, rotateY: ry }}>
        <div className="laptop">
          <div className="lid"><div className="screen">
            <div className="bar-top"><i /><i /><i /><span>Saturday</span></div>
            <dl className="doc">
              {THINGS.map((t) => {
                const here = landed.includes(t.id);
                return (
                  <div key={t.id}>
                    <dt>{t.label}</dt>
                    <dd data-at={`to-${t.id}`} className={here ? 'full' : ''}>
                      <AnimatePresence>
                        {here && <motion.span key="v" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 28 }}>
                          {t.photo && <img src={PHOTO} alt="" />}{t.value}<Icon name="check" size={14} weight="bold" />
                        </motion.span>}
                      </AnimatePresence>
                    </dd>
                  </div>
                );
              })}
            </dl>
            <form data-at="reply" onSubmit={(e) => { e.preventDefault(); void reply(); }}>
              <input aria-label="Type something for the phone" placeholder="Type here to send it to the phone" value={typed} maxLength={60} onFocus={() => setMine(true)} onChange={(e) => setTyped(e.target.value)} />
              <button aria-label="Send to the phone" disabled={!typed.trim()}><Icon name="send" size={15} weight="bold" /></button>
            </form>
          </div></div>
          <div className="base" />
        </div>
        <div className="phone"><div className="glass">
          <motion.div className="island" data-at="island" layout transition={{ type: 'spring', stiffness: 420, damping: 32 }} style={{ borderRadius: 20 }} data-open={!!note}>
            {note && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }}><small>From your laptop</small>{note}</motion.p>}
          </motion.div>
          <h3>Saturday plan</h3>
          <ul>
            {THINGS.map((t) => (
              <li key={t.id}><button data-at={`from-${t.id}`} className={copied === t.id ? 'on' : ''} onClick={() => { setMine(true); setLanded((l) => l.filter((x) => x !== t.id)); void send(t); }}>
                {t.photo ? <img src={PHOTO} alt="" /> : <Icon name={t.icon} size={17} />}
                <span><small>{t.label}</small>{t.value}</span>
                <Icon name={copied === t.id ? 'check' : 'copy'} size={15} />
              </button></li>
            ))}
          </ul>
        </div></div>
      </motion.div>
      <p className="demo-hint">{mine ? 'That’s the whole idea.' : 'Try it: tap anything on the phone.'}</p>
    </div>
  );
}
