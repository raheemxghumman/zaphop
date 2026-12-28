// Only runs if you turn on "Send everything I copy in this browser".
window.addEventListener('copy', (e) => {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement && field.type === 'password') return;
  const typed = field && 'selectionStart' in field && field.selectionStart !== null ? field.value.slice(field.selectionStart, field.selectionEnd) : '';
  const text = e.clipboardData?.getData('text/plain') || typed || String(getSelection());
  if (text.trim()) chrome.runtime.sendMessage({ copied: text }).catch(() => {});
});
