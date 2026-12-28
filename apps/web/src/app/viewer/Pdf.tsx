import { GlobalWorkerOptions, getDocument, TextLayer, type PDFDocumentProxy } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { useEffect, useRef, useState } from 'react';

// Fonts and decoders that some PDFs need. The desktop app serves them.
const parts = new URL('/__pdf/', location.href).href;

/** Pages are drawn when they come into view. Their text can be selected. */
export default function Pdf({ url, onFail }: { url: string; onFail: () => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  useEffect(() => {
    let on = true;
    const worker = new PdfWorker();
    GlobalWorkerOptions.workerPort = worker;
    const task = getDocument({
      url, enableXfa: false, useSystemFonts: true,
      cMapUrl: `${parts}cmaps/`, standardFontDataUrl: `${parts}standard_fonts/`, wasmUrl: `${parts}wasm/`,
    });
    task.onPassword = () => { if (on) onFail(); };
    task.promise.then(async (d) => {
      const v = (await d.getPage(1)).getViewport({ scale: 1 });
      if (on) { setRatio(v.height / v.width); setDoc(d); }
    }).catch(() => on && onFail());
    return () => { on = false; void task.destroy().catch(() => {}).finally(() => worker.terminate()); };
  }, [url]);
  if (!doc) return <p className="viewer-note">Loading…</p>;
  return <div className="viewer-pages">{Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} ratio={ratio} />)}</div>;
}

function Page({ doc, n, ratio }: { doc: PDFDocumentProxy; n: number; ratio: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    let cancel = () => {};
    let drawn = 0;
    const draw = async () => {
      const width = el.clientWidth;
      if (!width || width === drawn) return;
      drawn = width;
      cancel();
      let on = true;
      cancel = () => { on = false; };
      const page = await doc.getPage(n);
      const scale = width / page.getViewport({ scale: 1 }).width;
      const view = page.getViewport({ scale }), sharp = Math.min(devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas'), text = document.createElement('div');
      canvas.width = Math.floor(view.width * sharp); canvas.height = Math.floor(view.height * sharp);
      text.className = 'textLayer';
      const task = page.render({ canvas, viewport: view, transform: sharp === 1 ? undefined : [sharp, 0, 0, sharp, 0, 0] });
      cancel = () => { on = false; task.cancel(); };
      await task.promise;
      if (!on) return;
      el.style.aspectRatio = `${view.width} / ${view.height}`;
      el.style.setProperty('--total-scale-factor', String(scale));
      el.replaceChildren(canvas, text);
      await new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: view }).render();
    };
    let seen = false;
    const eye = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { seen = true; void draw().catch(() => {}); } }, { rootMargin: '600px' });
    let timer: ReturnType<typeof setTimeout>;
    const size = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => { if (seen) void draw().catch(() => {}); }, 150); });
    eye.observe(el); size.observe(el);
    return () => { eye.disconnect(); size.disconnect(); clearTimeout(timer); cancel(); };
  }, [doc, n]);
  return <div ref={box} className="pdf-page" aria-label={`Page ${n}`} style={{ aspectRatio: `1 / ${ratio}` }} />;
}
