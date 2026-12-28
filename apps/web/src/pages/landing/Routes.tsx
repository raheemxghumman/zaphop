import { motion, useInView } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../lib/theme';
import { Icon, type IconName } from '../../ui/icons';

type Way = 'wifi' | 'internet' | 'later';
const WAYS: { id: Way; icon: IconName; name: string; text: string; size: string; y: number }[] = [
  { id: 'wifi', icon: 'wifi', name: 'On the same Wi-Fi', text: 'Straight across your network. Nothing touches the internet.', size: 'Any size', y: 150 },
  { id: 'internet', icon: 'globe', name: 'In different places', text: 'Straight from device to device over the internet, encrypted.', size: 'Any size', y: 62 },
  { id: 'later', icon: 'lock', name: 'The other device is off', text: 'Locked on your device, held for up to 24 hours, deleted once it’s delivered.', size: 'Up to 50 MB', y: 104 },
];

/** Picks a situation and shows the road a file takes. */
export default function FileRoutes() {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { amount: 0.4 });
  const still = useReducedMotion();
  const [way, setWay] = useState<Way>('wifi');
  const [held, setHeld] = useState(false);
  const now = WAYS.find((w) => w.id === way)!;
  const later = way === 'later';
  const d = `M118 150 Q320 ${2 * now.y - 150} 522 150`;
  useEffect(() => {
    if (!seen || held || still) return;
    const t = setTimeout(() => setWay(WAYS[(WAYS.findIndex((w) => w.id === way) + 1) % 3]!.id), 4200);
    return () => clearTimeout(t);
  }, [seen, held, still, way]);

  return (
    <div className="ways" ref={box}>
      <ul role="radiogroup" aria-label="Where are the two devices?">
        {WAYS.map((w) => (
          <li key={w.id}>
            <button role="radio" aria-checked={w.id === way} onClick={() => { setHeld(true); setWay(w.id); }} onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setHeld(true); setWay(w.id); } }}>
              {w.id === way && <motion.i layoutId="way" className="way-on" transition={{ type: 'spring', stiffness: 380, damping: 36 }} />}
              <Icon name={w.icon} size={26} weight="duotone" />
              <span><b>{w.name}</b>{w.text}</span>
              <em>{w.size}</em>
            </button>
          </li>
        ))}
      </ul>
      <svg viewBox="0 0 640 250" role="img" aria-label={`${now.name}: ${now.text}`}>
        <motion.path className="road" animate={{ d }} initial={false} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
        {seen && !still && [0, 1, 2, 3].map((i) => (
          <rect key={`${way}${i}`} className="packet" x="-9" y="-6" width="18" height="12" rx="4">
            <animateMotion dur={later ? '2.6s' : way === 'wifi' ? '1.3s' : '2s'} begin={`${i * (later ? 0.65 : way === 'wifi' ? 0.32 : 0.5)}s`} repeatCount="indefinite" path={d} rotate="auto"
              keyPoints={later ? '0;0.5;0.5' : '0;1'} keyTimes={later ? '0;0.8;1' : '0;1'} calcMode="linear" />
          </rect>
        ))}
        <motion.g animate={{ y: now.y }} initial={false} transition={{ type: 'spring', stiffness: 120, damping: 20 }}>
          <circle cx="320" r="33" className="node" /><foreignObject x="304" y="-16" width="32" height="32"><Icon name={now.icon} size={32} weight="duotone" /></foreignObject>
        </motion.g>
        <foreignObject x="24" y="104" width="92" height="92"><Icon name="iphone" size={92} weight="light" /></foreignObject>
        <motion.g animate={{ opacity: later ? 0.32 : 1 }}><foreignObject x="522" y="98" width="104" height="104"><Icon name="windows" size={104} weight="light" /></foreignObject></motion.g>
        <text x="70" y="226">Your phone</text><text x="574" y="226">{later ? 'Laptop, off' : 'Your laptop'}</text>
      </svg>
    </div>
  );
}
