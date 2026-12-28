import type { Space } from '@zaphop/core';
import { useRef, useState } from 'react';
import { hop } from '../lib/hop';
import { isPhone } from '../platform/detect';
import { Icon } from '../ui/icons';
import { oops, toast } from '../ui/bits';
import OneTimeLink from './OneTimeLink';

export default function Composer({ space, to, onFiles, disabled, over }: { space: Space; to: string | null; onFiles: (f: File[]) => void; disabled: boolean; over: boolean }) {
  const [text, setText] = useState('');
  const [link, setLink] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const send = (value: string) => {
    if (!value.trim()) return;
    void hop.sendText(value, { space: space.id, to: to ? [to] : undefined }).catch(oops);
    setText('');
  };
  // One tap: read the clipboard and send it on.
  const pasteAndSend = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const image = item.types.find((t) => t.startsWith('image/'));
        if (image) return onFiles([new File([await item.getType(image)], `Pasted image.${image.split('/')[1]}`, { type: image })]);
        if (item.types.includes('text/plain')) return send(await (await item.getType('text/plain')).text());
      }
      toast('Nothing to paste. Copy something first.');
    } catch {
      toast('The clipboard is blocked here. Paste into the box instead.', { tone: 'bad' });
    }
  };

  return (
    <div className={`composer ${over ? 'over' : ''}`}>
      <textarea aria-label="Text to send" placeholder={isPhone ? 'Type or paste text' : 'Type or paste text, or drop files anywhere'} value={text} rows={3}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); onFiles([...e.clipboardData.files]); } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !isPhone && !e.nativeEvent.isComposing) { e.preventDefault(); if (!disabled) send(text); } }} />
      <div className="composer-row">
        <button className="btn small" onClick={() => picker.current!.click()}><Icon name="clip" size={18} />Files</button>
        <button className="btn small" title="For someone who doesn’t have ZapHop" onClick={() => setLink(true)}><Icon name="link" size={18} />One-time link</button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => { onFiles([...e.target.files!]); e.target.value = ''; }} />
        {text.trim()
          ? <button className="btn primary small end" disabled={disabled} onClick={() => send(text)}>Send<Icon name="send" size={17} weight="bold" className="go" /></button>
          : <button className="btn primary small end" disabled={disabled} onClick={() => void pasteAndSend()}><Icon name="paste" size={18} />Paste and send</button>}
      </div>
      <div className="drop-hint" aria-hidden={!over}><Icon name="download" size={34} weight="duotone" /><b>Drop to send</b></div>
      {link && <OneTimeLink text={text} onClose={() => setLink(false)} />}
    </div>
  );
}
