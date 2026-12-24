/*
 * What it does: Lets people move Pip away from controls they need.
 * Branch: main
 * Connects to: ./pip.js
 */
export function allowDragging(helper, stopMoving) {
  let origin;
  let moved = false;
  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    stopMoving();
    const bounds = helper.getBoundingClientRect();
    origin = { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top };
    moved = false;
    helper.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (!origin || !event.isPrimary) return;
    const across = event.clientX - origin.x;
    const down = event.clientY - origin.y;
    if (!moved && Math.hypot(across, down) < 6) return;
    moved = true;
    const left = Math.max(0, Math.min(innerWidth - helper.offsetWidth, origin.left + across));
    const top = Math.max(0, Math.min(innerHeight - helper.offsetHeight, origin.top + down));
    helper.style.inset = top + 'px auto auto ' + left + 'px';
  }
  helper.addEventListener('pointerdown', start);
  helper.addEventListener('pointermove', move);
  helper.addEventListener('lostpointercapture', () => { origin = null; });
  helper.addEventListener('click', (event) => {
    if (moved && event.detail) event.stopImmediatePropagation();
    moved = false;
  });
  window.addEventListener('resize', () => { helper.style.inset = ''; });
  return () => Boolean(origin);
}
