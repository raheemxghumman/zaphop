import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';

/** Choice between a few options, with a gliding highlight. */
export function Segmented<T extends string | number>({ label, value, options, onChange, role = 'radio' }: {
  label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; role?: 'radio' | 'tab';
}) {
  const id = useId();
  return (
    <div className="seg" role={role === 'tab' ? 'tablist' : 'radiogroup'} aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role={role} {...(role === 'tab' ? { 'aria-selected': on } : { 'aria-checked': on })} onClick={() => onChange(o.value)}>
            {on && <motion.i layoutId={id} className="thumb" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="seg-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
