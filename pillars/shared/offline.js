/*
 * Shared Pillar — Offline mode
 * What it does: Adds the offline install button and syncs saved work when back online.
 * Branch: main
 * Connects to: ./offline-sync.js, ./learning-progress.js, ./file-download.js
 */
import { localizeStatic, t } from './i18n.js';
import { request } from './api.js';
import { downloadLink } from './file-download.js';
import { pendingWork } from './offline-sync.js';
import { syncLessonProgress } from './learning-progress.js';

try { if (Object.keys(localStorage).some(key => key.startsWith('one-step:complete:'))) syncLessonProgress(); }
catch { /* Offline options remain available when preferences are blocked. */ }

const headerTools = document.querySelector('[data-header-tools]') || document.querySelector('.site-header nav');
if ('serviceWorker' in navigator && headerTools) {
  const launch = document.createElement('button');
  launch.type = 'button';
  launch.dataset.offlineOptions = '';
  launch.className = 'tool-button';
  launch.textContent = t('Offline');
  launch.setAttribute('aria-haspopup', 'dialog');
  headerTools.append(launch);

  const dialog = document.createElement('dialog');
  dialog.className = 'site-theme-dialog';
  dialog.setAttribute('aria-labelledby', 'offline-options-title');
  dialog.innerHTML = `
    <h2 id="offline-options-title">Use the site offline</h2>
    <p>Save built-in lessons and media, language practice, games, and scripture to this browser.</p>
    <p>Save themes, notes, and media offline. Edits sync when you reconnect. Live rooms and AI tools need a connection.</p>
    <div class="site-theme-actions">
      <button type="button" data-install>Download for offline use</button>
      <form method="dialog"><button type="submit">Close</button></form>
    </div>
    <p role="status"></p>
    <p data-sync-status role="status"></p>
    <div data-export></div>`;
  localizeStatic(dialog);
  document.body.append(dialog);

  const install = dialog.querySelector('[data-install]');
  const status = dialog.querySelector('[role="status"]');
  const syncStatus = dialog.querySelector('[data-sync-status]');
  const exportEdits = dialog.querySelector('[data-export]');
  let exportURL;
  async function showSync() {
    if (!dialog.open) return;
    const queue = await pendingWork().catch(() => []);
    const conflicts = queue.filter(work => work.error);
    syncStatus.textContent = !queue.length ? '' : conflicts.length
      ? t('{count} edits need review.', { count: conflicts.length }) + ' ' + conflicts[0].error
      : t('{count} edits waiting to sync.', { count: queue.length });
    exportEdits.replaceChildren();
    if (exportURL) URL.revokeObjectURL(exportURL);
    exportURL = undefined;
    if (queue.length) {
      exportURL = URL.createObjectURL(new Blob([JSON.stringify(queue.map(({path, data, error}) => ({path, data, error})), null, 2)],
        {type: 'application/json'}));
      exportEdits.append(downloadLink(exportURL, t('Download unsynced edits'), 'unsynced-edits.json'));
    }
  }
  window.addEventListener('lcpc-sync', showSync);
  const root = new URL('/', location.origin);
  let downloaded = false;
  let busy = false;

  function render() {
    install.textContent = t(downloaded ? 'Update offline download' : 'Download for offline use');
    install.disabled = busy || !navigator.onLine;
    status.textContent = t(busy ? 'Downloading the offline copy…' :
      downloaded ? 'The offline copy is ready on this browser.' : !navigator.onLine ? 'Connect to download the offline copy.' : '');
  }

  launch.addEventListener('click', async () => {
    render();
    dialog.showModal();
    await showSync();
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
      await request('/api/session', {});
      const registration = await navigator.serviceWorker.register('/offline-worker.js');
      if (registration.active && !registration.installing && !registration.waiting) await registration.update();
      const worker = registration.installing || registration.waiting;
      if (worker) {
        await new Promise((resolve, reject) => {
          function check() {
            if (worker.state === 'installed') worker.postMessage('activate-offline-update');
            if (worker.state !== 'activated' && worker.state !== 'redundant') return;
            worker.removeEventListener('statechange', check);
            if (worker.state === 'activated') resolve();
            else reject(new Error('Offline pack failed to install'));
          }
          worker.addEventListener('statechange', check);
          check();
        });
      } else if (!registration.active) throw new Error('No offline worker');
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
