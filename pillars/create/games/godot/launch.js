/*
 * Create Pillar — Godot Web Editor launcher
 * What it does: Turns on cross-origin isolation, then opens the Godot editor with a full-view button.
 * Branch: pillar/create (merges to main)
 * Connects to: ./isolation.js, ../../fullscreen.js
 */
import { fullscreenControl } from '../../fullscreen.js';
import { t } from '../../i18n.js';

fullscreenControl(document.querySelector('.godot-player'), document.querySelector('#expand-godot'));

const status = document.querySelector('#godot-status');

async function openEditor() {
  if (!crossOriginIsolated) {
    const isolationWorker = new URL('./isolation.js', location.href);
    if (!('serviceWorker' in navigator) || navigator.serviceWorker.controller?.scriptURL === isolationWorker.href) {
      throw new Error();
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    await navigator.serviceWorker.register(isolationWorker);
    return;
  }
  const frame = document.createElement('iframe');
  frame.className = 'game-embed godot-embed';
  frame.title = t('Godot Web Editor');
  frame.allow = 'fullscreen; cross-origin-isolated';
  frame.src = './editor/';
  document.querySelector('#godot-frame').append(frame);
  status.hidden = true;
}

openEditor().catch(() => {
  status.textContent = t('The embedded editor needs a browser with cross-origin isolation. Open the official Godot editor above to try there.');
});
