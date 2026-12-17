/*
 * Shared Pillar — Full view button
 * What it does: Switches a panel between normal size and full view.
 * Branch: main
 * Connects to: ../create/dashboards.js, ../create/media.js, ../create/games/godot/launch.js
 */
import { t } from './i18n.js';

export function fullscreenControl(panel, button) {
  let pending = false;
  let cancelled = false;
  const enlarged = () => document.fullscreenElement === panel || panel.classList.contains('viewport-panel');
  const refresh = () => {
    const active = enlarged();
    button.textContent = t(active ? 'Exit full view' : 'Fill the window');
    button.setAttribute('aria-pressed', String(active));
  };
  function close() {
    cancelled = true;
    if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => {});
    panel.classList.remove('viewport-panel');
    refresh();
  }
  button.addEventListener('click', async () => {
    if (enlarged()) return close();
    if (pending) return;
    pending = true;
    cancelled = false;
    try {
      await panel.requestFullscreen();
    } catch {
      if (!cancelled) panel.classList.add('viewport-panel');
    } finally {
      pending = false;
    }
    // A tool can close while the browser is still deciding.
    if (cancelled) return close();
    refresh();
  });
  document.addEventListener('fullscreenchange', refresh);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel.classList.contains('viewport-panel')) close();
  });
  refresh();
  return close;
}
