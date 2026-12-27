import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion, useWide } from '../lib/theme';
import { isMacKeys } from '../platform/detect';
import { KeyField, type FieldHop, type Pad } from './KeyField';
import Stage from './Stage';

/** The whole product in one gesture: copy on C, paste on V. */
export default function HeroScene({ onHop }: { onHop?: (landed: 'c' | 'v') => void }) {
  const wide = useWide();
  const still = useReducedMotion();
  const [at, setAt] = useState<'c' | 'v'>('c');
  const [hop, setHop] = useState<FieldHop | null>(null);
  const [ready, setReady] = useState(false);
  const touched = useRef(0);
  const moving = useRef(false);

  // Key legends are painted once, so wait for the typeface.
  useEffect(() => { void document.fonts.load('800 40px "Gabarito Variable"').finally(() => setReady(true)); }, []);

  const go = useCallback((to: 'c' | 'v') => {
    if (moving.current) return;
    moving.current = true;
    const from = to === 'c' ? 'v' : 'c';
    setAt(to);
    setHop({ from, to, key: Date.now(), carrying: to === 'v' });
  }, []);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea/i.test((e.target as HTMLElement).tagName)) return;
      const k = e.key.toLowerCase();
      if (k !== 'c' && k !== 'v') return;
      touched.current = Date.now();
      if ((k === 'c' && at === 'c') || (k === 'v' && at === 'c')) go('v'); else go('c');
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [at, go]);

  // Plays by itself until somebody takes over.
  useEffect(() => {
    if (still || !ready) return;
    const t = setTimeout(() => { if (Date.now() - touched.current > 6000) go(at === 'c' ? 'v' : 'c'); }, at === 'c' ? 2300 : 1500);
    return () => clearTimeout(t);
  }, [at, hop, go, still, ready]);

  const [cols, rows] = wide ? [19, 11] : [9, 13];
  const pads = useMemo<Pad[]>(() => {
    // On wide screens the action sits right of the headline.
    const mid = (cols - 1) / 2, row = wide ? 5 : 6;
    const [c, v] = wide ? [mid + 1, mid + 4] : [mid - 1, mid + 1];
    const volt = { color: '#FFD91A', ink: '#0A0D2C' };
    return [
      { id: 'c', col: c, row, ...volt, legend: { text: 'C' } },
      { id: 'v', col: v, row, ...volt, legend: { text: 'V' } },
      ...(wide ? [{ id: 'mod', col: c - 1, row: row + 1, color: '#ffffff', ink: '#0A0D2C', legend: { text: isMacKeys ? '⌘' : 'Ctrl' } }] : []),
    ];
  }, [cols, wide]);

  if (!ready) return null;
  return (
    <Stage still={still} label="A yellow rabbit with lightning-bolt ears carries a note from the C key to the V key on a giant blue keyboard">
      <KeyField cols={cols} rows={rows} pads={pads} hop={hop} home={at} base="#3646ff" shade="#1f2de0" fit={wide ? 11.5 : 3.7} pitch={wide ? 50 : 54} look={wide ? [0, 0.7] : [0, 0]} fog="#2b3bff" still={still}
        onPick={(id) => { touched.current = Date.now(); if (id !== 'mod') go(at === 'c' ? 'v' : 'c'); }}
        onLand={(id) => { moving.current = false; onHop?.(id as 'c' | 'v'); }} />
    </Stage>
  );
}
