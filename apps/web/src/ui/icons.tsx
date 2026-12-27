/**
 * One icon set for the whole product, drawn on a 24 px grid.
 * Kept as raw path data so the same shapes can be painted onto the 3D keys.
 */
export const ICONS = {
  iphone: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM10.5 5h3',
  ipad: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM10.5 18h3',
  android: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM12 5h.01M9.5 18.5h5',
  windows: 'M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1ZM2.5 18.5h19M12 5v10M4 10h16',
  mac: 'M5 5h14a1 1 0 0 1 1 1v10H4V6a1 1 0 0 1 1-1ZM2 19h20M10.5 5.8h3',
  linux: 'M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1ZM2.5 18.5h19M8 8.5l2 1.8-2 1.8M12.5 12H16',
  browser: 'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4ZM3 9h18M6 6.5h.01M8.5 6.5h.01',
  bolt: 'M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6l1-8Z',
  copy: 'M9 9h9.5A1.5 1.5 0 0 1 20 10.5V20a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 20v-9.5A1.5 1.5 0 0 1 9 9ZM4.5 15.5A1.5 1.5 0 0 1 3 14V4.5A1.5 1.5 0 0 1 4.5 3H14a1.5 1.5 0 0 1 1.5 1.5',
  paste: 'M9 3.5h6v3H9zM15 5h2.5A1.5 1.5 0 0 1 19 6.5v13a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.500v-13A1.5 1.5 0 0 1 6.5 5H9M9 12h6M9 16h4',
  clip: 'm20 11-8.3 8.300a5 5 0 0 1-7.1-7.100L13 3.800a3.4 3.4 0 0 1 4.8 4.800l-8.3 8.300a1.7 1.7 0 0 1-2.4-2.400L14.5 7',
  send: 'M4 12h14M12.5 5.5 19 12l-6.5 6.5',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.200a4.5 4.5 0 0 0-6.4-6.400L12 5.600M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.200a4.5 4.5 0 0 0 6.4 6.400l1.2-1.2',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.500L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  file: 'M6.5 3H14l5 5v11.500a1.5 1.5 0 0 1-1.5 1.500h-11A1.5 1.5 0 0 1 5 19.500v-15A1.5 1.5 0 0 1 6.5 3ZM14 3v5h5',
  download: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  share: 'M12 15V4M8 7.5 12 3.500l4 4M6 12H5v8.500h14V12h-1',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  devices: 'M4 5h12v4M4 5v10h8M2.5 18H12M16 9h4a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.300a3.5 3.5 0 0 1 0 6.400M18 14.200a6.5 6.5 0 0 1 3.5 5.8',
  retry: 'M4.5 12a7.5 7.5 0 1 0 2.3-5.400M4.5 4v4h4',
  swap: 'M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4',
  trash: 'M4.5 6.500h15M9.5 6.500V4h5v2.500M6.5 6.500l1 14h9l1-14M10 10.500v6M14 10.500v6',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M18 18h2v2M14 18v2h2',
  lock: 'M6.5 10.500h11A1.5 1.5 0 0 1 19 12v7.500a1.5 1.5 0 0 1-1.5 1.500h-11A1.5 1.5 0 0 1 5 19.500V12a1.5 1.5 0 0 1 1.5-1.500ZM8 10.500V7.500a4 4 0 0 1 8 0v3',
  wifi: 'M3 9.500a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.500a4.2 4.2 0 0 1 6 0M12 20h.01',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.5 1.500h-15zM10 21h4',
  chart: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  chevron: 'm9 5.5 6.5 6.500L9 18.5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.500v2M12 19.500v2M2.5 12h2M19.5 12h2M5.3 5.300l1.4 1.400M17.3 17.300l1.4 1.400M5.3 18.700l1.4-1.400M17.3 6.700l1.4-1.4',
  user: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.500a7.5 7.5 0 0 1 15 0',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, fill }: { name: IconName; size?: number; fill?: boolean }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : 1.9} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The rabbit with lightning ears, sitting on its key. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#1b27c4" /><rect width="64" height="59" rx="17" fill="#2b3bff" />
      <path fill="#ffd91a" d="m25 34-9.5-14 6.3-.400L18 5l12 14.5-5.5.600L31 33zM39 34l9.5-14-6.3-.400L46 5 34 19.500l5.5.600L33 33z" />
      <path fill="#fff" d="M32 28c10.5 0 16 6 16 13.500S42.5 54 32 54s-16-5-16-12.500S21.5 28 32 28Z" />
      <circle cx="25.5" cy="40.5" r="2.7" fill="#0A0D2C" /><circle cx="38.5" cy="40.5" r="2.7" fill="#0A0D2C" />
      <path d="M29.8 45.500h4.400L32 48z" fill="#0A0D2C" />
    </svg>
  );
}
