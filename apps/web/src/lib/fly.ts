/**
 * The product's signature motion: a card leaves one device and lands on
 * another along a shallow arc. Runs on the compositor, outside React.
 */
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function fly(from: Element | null | undefined, to: Element | null | undefined, label: string, picture?: string): Promise<void> {
  if (!from || !to || still.matches || document.hidden) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const outer = document.createElement('div'), inner = document.createElement('div'), card = document.createElement('div');
  outer.className = 'flight';
  card.className = 'flight-card';
  const text = document.createElement('span');
  text.textContent = label.slice(0, 60);
  if (picture) { const i = new Image(28, 28); i.src = picture; i.style.borderRadius = '6px'; card.append(i); }
  card.append(text);
  inner.append(card); outer.append(inner); document.body.append(outer);
  const w = card.offsetWidth / 2, h = card.offsetHeight / 2;
  const x0 = a.left + a.width / 2 - w, y0 = a.top + a.height / 2 - h, x1 = b.left + b.width / 2 - w, y1 = b.top + b.height / 2 - h;
  const far = Math.hypot(x1 - x0, y1 - y0), lift = Math.min(120, 30 + far * 0.18), duration = Math.min(900, 480 + far * 0.45);
  const top = Math.min(y0, y1) - lift;
  // Sideways and vertical motion have their own easing, which draws the arc.
  outer.animate([{ transform: `translateX(${x0}px)` }, { transform: `translateX(${x1}px)` }], { duration, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'both' });
  inner.animate([
    { transform: `translateY(${y0}px)`, easing: 'cubic-bezier(.2,.7,.4,1)' },
    { transform: `translateY(${top}px)`, offset: 0.45, easing: 'cubic-bezier(.6,0,.6,1)' },
    { transform: `translateY(${y1}px)` }], { duration, fill: 'both' });
  const dir = x1 > x0 ? 1 : -1;
  return card.animate([
    { transform: 'scale(.7)', opacity: 0 }, { transform: `scale(1) rotate(${-3 * dir}deg)`, opacity: 1, offset: 0.18 },
    { transform: `scale(1) rotate(${3 * dir}deg)`, opacity: 1, offset: 0.8 }, { transform: 'scale(.82)', opacity: 0 }], { duration, fill: 'both' })
    .finished.then(() => outer.remove(), () => outer.remove());
}
