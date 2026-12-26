/*
 * What it does: Keep native and fallback full view controls in sync.
 * Branch: main
 * Connects to: fullscreen.js and Create and Play panels.
 */
export function bindFullView(panel, button, translate) {
  const document = panel.ownerDocument;
  let pending = false;
  let cancelled = false;
  const enlarged = () => document.fullscreenElement === panel || panel.classList.contains('viewport-panel');
  const refresh = () => {
    const active = enlarged();
    button.textContent = translate(active ? 'Exit full view' : 'Fill the window');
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
