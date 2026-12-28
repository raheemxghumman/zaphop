/** A hidden page. Service workers have no clipboard and cannot make file addresses. */
const box = document.getElementById('t') as HTMLTextAreaElement;

chrome.runtime.onMessage.addListener((m, _from, reply) => {
  if (m.offscreen === 'copy') {
    box.value = m.text;
    box.select();
    reply(document.execCommand('copy'));
  } else if (m.offscreen === 'paste') {
    box.value = '';
    box.focus();
    document.execCommand('paste');
    reply(box.value);
  } else if (m.offscreen === 'address') {
    void caches.open('received').then(async (c) => {
      const res = await c.match(m.key);
      await c.delete(m.key);
      const url = URL.createObjectURL(await res!.blob());
      setTimeout(() => URL.revokeObjectURL(url), 600_000);
      reply(url);
    });
    return true;
  }
});
