import type { Space } from '@zaphop/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hop, useHop } from '../lib/hop';
import { useDark, useReducedMotion, useWide } from '../lib/theme';
import { KeyField, type FieldHop, type Pad } from '../three/KeyField';
import Stage from '../three/Stage';
import { ICONS } from '../ui/icons';

/** Seats for other devices, nearest the middle first. Yours sits in front. */
const SEATS: [number, number][] = [[5, 4], [3, 5], [7, 5], [4, 3], [6, 3], [3, 3], [7, 3], [5, 2]];

/** Your devices as keys. The rabbit carries each thing you send or receive. */
export default function Field({ space, to, onPick }: { space: Space; to: string | null; onPick: (id: string) => void }) {
  const { entries, prefs } = useHop();
  const dark = useDark();
  const wide = useWide();
  const still = useReducedMotion() || !prefs.motion;
  const [move, setMove] = useState<FieldHop | null>(null);
  const [at, setAt] = useState(hop.deviceId);
  const queue = useRef<Omit<FieldHop, 'key'>[]>([]);
  const busy = useRef(false);
  const seen = useRef(new Set(entries.map((e) => e.id)));
  const count = useRef(0);

  const others = space.members.filter((m) => !m.self).slice(0, SEATS.length);
  const pads = useMemo<Pad[]>(() => {
    const plain = dark ? { color: '#3d4bff', ink: '#ffffff' } : { color: '#ffffff', ink: '#0a0d2c' };
    const self = space.members.find((m) => m.self);
    return [
      ...(self ? [{ id: self.id, col: 5, row: 6, color: '#2b3bff', ink: '#ffffff', legend: { path: ICONS[self.kind] } }] : []),
      ...others.map((m, i) => ({
        id: m.id, col: SEATS[i]![0], row: SEATS[i]![1], legend: { path: ICONS[m.kind] }, faded: !m.online,
        ...(!to || to === m.id ? { color: '#ffd91a', ink: '#0a0d2c' } : plain), up: to === m.id,
      })),
    ];
  }, [space.members, to, dark]);

  const next = () => {
    const step = queue.current.shift();
    if (!step) { busy.current = false; return; }
    busy.current = true;
    setMove({ ...step, key: ++count.current });
  };

  useEffect(() => { setAt(hop.deviceId); }, [space.id]);

  // Every new feed entry becomes one trip.
  useEffect(() => {
    const fresh = entries.filter((e) => !seen.current.has(e.id));
    fresh.forEach((e) => seen.current.add(e.id));
    const me = hop.deviceId;
    for (const e of fresh.filter((x) => x.spaceId === space.id).slice(0, 2)) {
      const stops = (e.peer.id ? [e.peer.id] : others.map((o) => o.id)).filter((id) => pads.some((p) => p.id === id)).slice(0, 4);
      if (!stops.length) continue;
      if (e.dir === 'in') queue.current.push({ from: me, to: stops[0]! }, { from: stops[0]!, to: me, carrying: true });
      else {
        stops.forEach((id, i) => queue.current.push({ from: i ? stops[i - 1]! : me, to: id, carrying: true }));
        queue.current.push({ from: stops.at(-1)!, to: me });
      }
    }
    if (!busy.current && queue.current.length) next();
  }, [entries]);

  return (
    <Stage still={still} label={`Your devices: ${space.members.map((m) => m.name).join(', ')}`}>
      <KeyField cols={11} rows={10} pads={pads} hop={move} home={at} still={still}
        base={dark ? '#1c2260' : '#dde3ff'} shade={dark ? '#141a4c' : '#c3ccfb'} fog={dark ? '#0a0d2c' : '#eef1ff'}
        fit={wide ? 6.2 : 5.4} pitch={50} look={[0, 0.35]}
        onPick={(id) => id !== hop.deviceId && onPick(id)} onLand={(id) => { setAt(id); setTimeout(next, 160); }} />
    </Stage>
  );
}
