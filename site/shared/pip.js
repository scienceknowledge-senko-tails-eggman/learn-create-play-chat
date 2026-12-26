/*
 * What it does: Lets Pip follow clicks and selections without ever repeating an action.
 * Branch: main
 * Connects to: ./pip-art.js, ./pip-panel.js, ./site.js
 */
import { drawPip, look, size } from './pip-art.js';
import { motionIsReduced } from './motion.js';
import { allowDragging } from './pip-drag.js';
import { connectRemote } from './pip-remote.js';
import { inSpace } from './pane.js';
import { t } from './i18n.js';

const root = document.documentElement;
const helper = document.createElement('button');
helper.type = 'button';
helper.id = 'pip-helper';
helper.setAttribute('aria-label', t('Talk to Pip'));
helper.setAttribute('aria-haspopup', 'dialog');
const sprite = document.createElement('canvas');
sprite.width = sprite.height = size;
helper.append(sprite);
document.body.append(helper);
// The space has its own Pip. One is enough.
helper.hidden = inSpace;
connectRemote(helper);

let animation;
let pose = '';
let lastMove = 0;
let away = false;
const restTime = 14000;
const dragging = allowDragging(helper, home);

function paint(next) {
  if (pose === next) return;
  pose = next;
  drawPip(sprite, pose);
}

function dress() {
  root.dataset.pipEra = look.era;
  pose = '';
  paint('wave');
  const logo = 'url(' + sprite.toDataURL() + ')';
  root.style.setProperty('--pip-logo', logo);
}

function home() {
  cancelAnimationFrame(animation);
  helper.style.transform = '';
  helper.style.pointerEvents = '';
  sprite.style.transform = '';
  paint('wave');
}

function canMove() {
  return !away && !helper.hidden && !dragging() && look.roam && !document.hidden && !motionIsReduced()
    && !root.hasAttribute('data-focus-mode') && !root.hasAttribute('data-calm-view')
    && !document.querySelector('dialog[open]');
}

function visit(x, y, action) {
  if (!canMove()) return;
  lastMove = performance.now();
  cancelAnimationFrame(animation);
  helper.style.pointerEvents = 'none';
  const start = helper.getBoundingClientRect();
  helper.style.transform = '';
  const dock = helper.getBoundingClientRect();
  const facing = x > innerWidth / 2 ? 1 : -1;
  const contact = action === 'bow' ? 0.7 : 0.9;
  const contactX = dock.width * (facing > 0 ? contact : 1 - contact);
  const endX = Math.max(0, Math.min(innerWidth - dock.width, x - contactX));
  const endY = Math.max(0, Math.min(innerHeight - dock.height, y - dock.height / 2));
  const travel = Math.min(680, 280 + Math.hypot(start.left - endX, start.top - endY) * 0.32);
  const hold = 510;
  function frame(now) {
    if (!canMove()) {
      home();
      return;
    }
    const elapsed = Math.max(0, now - lastMove);
    const returning = elapsed >= travel + hold;
    const progress = Math.min(1, (returning ? elapsed - travel - hold : elapsed) / travel);
    if (returning && progress === 1) {
      home();
      return;
    }
    const from = returning ? { left: endX, top: endY } : start;
    const to = returning ? dock : { left: endX, top: endY };
    const left = from.left + (to.left - from.left) * progress;
    const arc = Math.sin(progress * Math.PI);
    const top = from.top + (to.top - from.top) * progress - arc * 64;
    const landed = progress === 1;
    const direction = landed ? facing : Math.sign(to.left - from.left) || 1;
    const dive = landed && action === 'bow' ? Math.sin((elapsed - travel) * Math.PI / hold) : 0;
    helper.style.transform = 'translate(' + Math.round(left - dock.left) + 'px,' + Math.round(Math.max(0, top) - dock.top) + 'px)';
    sprite.style.transform = 'scale(' + direction * (1 - dive * 0.82) + ',' + (1 - dive * 0.82) + ')';
    const stride = Math.floor(elapsed / 85) % 2 ? 'step' : 'run';
    const inFlight = arc > 0.86 ? 'cheer' : stride;
    paint(landed ? action : inFlight);
    animation = requestAnimationFrame(frame);
  }
  animation = requestAnimationFrame(frame);
}

function react(event) {
  if (event.target.closest('#pip-panel') || helper.contains(event.target) || !canMove()) return;
  const target = event.target.closest('a,button,summary,[role="button"],[role="tab"],[role="treeitem"],label');
  if (!target) {
    if (!getSelection()?.isCollapsed) return;
    if (event.detail) visit(event.clientX, event.clientY, 'bow');
    return;
  }
  const bounds = target.getBoundingClientRect();
  const folder = target.matches('summary,[aria-expanded],[role="treeitem"]');
  const action = target.matches('button,[role="button"]') ? 'tap' : 'kick';
  visit(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2, folder ? 'bow' : action);
}

function followSelection() {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !canMove()) return;
  const bounds = selection.getRangeAt(0).getBoundingClientRect();
  if (bounds.width) visit(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2, 'bow');
}

function wander() {
  if (!helper.matches(':hover, :focus') && canMove() && performance.now() - lastMove >= restTime) {
    visit(80 + Math.random() * Math.max(0, innerWidth - 160), innerHeight - 114, 'cheer');
  }
}

helper.addEventListener('click', async () => {
  home();
  const { openPip } = await import('./pip-panel.js');
  openPip(helper, dress);
});
document.addEventListener('click', react, true);
document.addEventListener('pointerup', followSelection);
document.addEventListener('visibilitychange', home);
window.addEventListener('resize', home);
window.addEventListener('pageshow', home);
window.setInterval(wander, restTime);
dress();

// Only the installed app's File menu asks for frames. The page has no desktop controls.
if (['win32', 'linux', 'darwin'].includes(window.lcpcNative?.platform)) {
  window.pipFrames = () => {
    const canvas = sprite.cloneNode();
    const frames = motionIsReduced() || !look.roam ? ['wave'] : ['run', 'step', 'cheer', 'wave'];
    return frames.map((frame) => {
      drawPip(canvas, frame);
      return canvas.toDataURL();
    });
  };
  window.pipAway = (value) => {
    away = value;
    helper.hidden = away;
    home();
  };
}
