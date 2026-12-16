/*
 * Shared Pillar — Download links
 * What it does: Makes download buttons that work online and from the offline pack.
 * Branch: main
 * Connects to: ./media-url.js, ../learn/*, ./offline.js
 */
import { t } from './i18n.js';
import { localMediaURL } from './media-url.js';

export function downloadLink(url, label, filename = url.split('/').at(-1)) {
  const link = document.createElement('a');
  link.className = 'tool-button';
  const href = localMediaURL(url);
  link.href = href;
  link.download = filename;
  link.textContent = label;
  let busy = false;
  let status;

  // Fetch the cached file in-page when offline. Native downloads may bypass the service worker.
  link.addEventListener('click', async event => {
    if (navigator.onLine || href.startsWith('blob:')) return;
    event.preventDefault();
    if (busy) return;
    busy = true;
    status?.remove();
    try {
      const response = await fetch(href);
      if (!response.ok) throw new Error('Download unavailable');
      const objectURL = URL.createObjectURL(await response.blob());
      const file = document.createElement('a');
      file.href = objectURL;
      file.download = filename;
      file.hidden = true;
      document.body.append(file);
      file.click();
      file.remove();
      setTimeout(() => URL.revokeObjectURL(objectURL), 60000);
    } catch {
      status = document.createElement('span');
      status.setAttribute('role', 'status');
      status.textContent = t('This file is unavailable offline.');
      link.after(status);
    } finally {
      busy = false;
    }
  });
  return link;
}
