/*
 * Shared Pillar — Full view button
 * What it does: Switches a panel between normal size and full view.
 * Branch: main
 * Connects to: ../create/dashboards.js, ../create/media.js, ../create/games/godot/launch.js
 */
import { t } from './i18n.js';

export function fullscreenControl(panel, button) {
  const refresh = () => {
    const enlarged = panel.matches(':fullscreen, .viewport-panel');
    button.textContent = t(enlarged ? 'Exit full view' : 'Fill the window');
    button.setAttribute('aria-pressed', String(enlarged));
  };
  function close() {
    if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => {});
    panel.classList.remove('viewport-panel');
    refresh();
  }
  button.addEventListener('click', async () => {
    if (panel.matches(':fullscreen, .viewport-panel')) return close();
    try {
      await panel.requestFullscreen();
    } catch {
      panel.classList.add('viewport-panel');
    }
    refresh();
  });
  document.addEventListener('fullscreenchange', refresh);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel.classList.contains('viewport-panel')) close();
  });
  refresh();
  return close;
}
