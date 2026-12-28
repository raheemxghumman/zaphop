import { renderAsync } from 'docx-preview';
import { useEffect, useRef, useState } from 'react';

/** Draws a .docx in its own shadow tree, so its styles stay out of the app. */
export default function Word({ url, onFail }: { url: string; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    const root = box.current!.shadowRoot ?? box.current!.attachShadow({ mode: 'open' });
    const styles = document.createElement('div'), body = document.createElement('div');
    void (async () => {
      const blob = await (await fetch(url)).blob();
      // Embedded web pages inside a document stay switched off.
      await renderAsync(blob, body, styles, { className: 'word', useBase64URL: true, renderAltChunks: false, ignoreLastRenderedPageBreak: false });
      if (!on) return;
      const own = document.createElement('style');
      own.textContent = '.word-wrapper { background: none !important; padding: 24px !important; } .word-wrapper > section.word { max-width: 100%; box-sizing: border-box; box-shadow: 0 2px 14px rgb(0 0 0 / 0.18) !important; border-radius: 3px; color: #000; } a { color: #1a56c4; }';
      // Links open in the browser. Anything else a document links to is ignored.
      body.querySelectorAll('a[href]').forEach((a) => { const h = a.getAttribute('href')!; if (/^(https?|mailto):/i.test(h)) a.setAttribute('target', '_blank'); else if (!h.startsWith('#')) a.removeAttribute('href'); });
      root.replaceChildren(styles, own, body);
      setReady(true);
    })().catch(() => on && onFail());
    return () => { on = false; };
  }, [url]);
  return <div className="viewer-word">{!ready && <p className="viewer-note">Loading…</p>}<div ref={box} className="word-page" /></div>;
}
