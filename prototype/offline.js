import { t } from './i18n.js';

if ('serviceWorker' in navigator && document.querySelector('.site-header nav')) {
  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'tool-button';
  launch.textContent = t('Offline');
  launch.setAttribute('aria-haspopup', 'dialog');
  document.querySelector('.site-header nav').append(launch);

  const dialog = document.createElement('dialog');
  dialog.className = 'site-theme-dialog';
  dialog.setAttribute('aria-labelledby', 'offline-options-title');
  dialog.innerHTML = `
    <h2 id="offline-options-title">${t('Use the site offline')}</h2>
    <p>${t('Save built-in lessons and media, language practice, games, scripture, and the virtual computer to this browser.')}</p>
    <p>${t('Live rooms, hosted tools, and shared libraries require a connection. Use Download on individual files to keep them on your device.')}</p>
    <div class="site-theme-actions">
      <button type="button" data-install>${t('Download for offline use')}</button>
      <form method="dialog"><button>${t('Close')}</button></form>
    </div>
    <p role="status"></p>`;
  document.body.append(dialog);

  const install = dialog.querySelector('[data-install]');
  const status = dialog.querySelector('[role="status"]');
  const root = new URL('/', location.origin);
  let downloaded = false;
  let busy = false;

  function render() {
    install.hidden = downloaded;
    install.disabled = busy || !navigator.onLine;
    status.textContent = t(downloaded ? 'The offline copy is ready on this browser.' :
      busy ? 'Downloading the offline copy…' : !navigator.onLine ? 'Connect to download the offline copy.' : '');
  }

  launch.addEventListener('click', async () => {
    render();
    dialog.showModal();
    try {
      const registration = await navigator.serviceWorker.getRegistration(root.href);
      downloaded = registration?.active?.scriptURL === new URL('offline-worker.js', root).href;
      render();
    } catch {
      status.textContent = t('Offline download is unavailable in this browser.');
    }
  });

  install.addEventListener('click', async () => {
    busy = true;
    render();
    let failed = false;
    try {
      const registration = await navigator.serviceWorker.register('/offline-worker.js');
      if (!registration.active) {
        const worker = registration.installing || registration.waiting;
        if (!worker) throw new Error('No offline worker');
        await new Promise((resolve, reject) => {
          function check() {
            if (worker.state !== 'activated' && worker.state !== 'redundant') return;
            worker.removeEventListener('statechange', check);
            if (worker.state === 'activated') resolve();
            else reject(new Error('Offline pack failed to install'));
          }
          worker.addEventListener('statechange', check);
          check();
        });
      }
      downloaded = true;
    } catch {
      failed = true;
    } finally {
      busy = false;
      render();
      if (failed) status.textContent = t('Could not download the offline copy. Check your connection and try again.');
    }
  });
  window.addEventListener('online', render);
  window.addEventListener('offline', render);
}
