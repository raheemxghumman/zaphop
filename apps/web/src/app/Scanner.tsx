import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons';

/** Reads a QR code with the camera. The decoder loads only when opened. */
export function Scanner({ onCode }: { onCode: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | undefined, stop = false;
    void (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([
          import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })]);
        stream = s;
        if (stop) return s.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        const c = document.createElement('canvas');
        const x = c.getContext('2d', { willReadFrequently: true })!;
        const look = () => {
          if (stop) return;
          if (v.videoWidth) {
            const k = Math.min(1, 640 / v.videoWidth);
            c.width = v.videoWidth * k; c.height = v.videoHeight * k;
            x.drawImage(v, 0, 0, c.width, c.height);
            const hit = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
            if (hit?.data) { setOpen(false); return onCode(hit.data); }
          }
          setTimeout(look, 120);
        };
        look();
      } catch { setProblem('The camera is blocked. Type the code instead.'); setOpen(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [open]);
  return open
    ? <div className="scanner"><video ref={video} playsInline muted /><button type="button" className="key small" onClick={() => setOpen(false)}>Stop</button></div>
    : <><button type="button" className="key wide" onClick={() => setOpen(true)}><Icon name="qr" />Scan the code</button>{problem && <p className="error">{problem}</p>}</>;
}
