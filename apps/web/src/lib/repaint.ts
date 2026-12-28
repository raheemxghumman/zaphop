import { isApple } from '../platform/detect';

/**
 * iOS throws away what a Home Screen app has drawn while another app is open,
 * and does not always draw it again on return. Changing the page's opacity by
 * an invisible amount for a moment makes it.
 */
export function repaintOnReturn() {
  if (!isApple) return;
  const redraw = () => {
    if (document.hidden) return;
    const app = document.querySelector<HTMLElement>('.app');
    if (!app) return;
    app.style.opacity = '0.999';
    setTimeout(() => { app.style.opacity = ''; }, 120);
  };
  document.addEventListener('visibilitychange', redraw);
  addEventListener('pageshow', redraw);
  return () => { document.removeEventListener('visibilitychange', redraw); removeEventListener('pageshow', redraw); };
}
