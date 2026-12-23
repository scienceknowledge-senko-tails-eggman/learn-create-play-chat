/*
 * Shared Core — Game feel
 * What it does: Makes buttons and tiles react like a game: sounds, sparks and cards that lean towards the pointer.
 * Branch: main
 * Connects to: ./game-sounds.js, ./graphics-settings.js, ./game-look.css
 */
import { currentQuality } from './graphics-settings.js';
import { playSound, soundsAreOff } from './game-sounds.js';
import { motionIsReduced } from './motion.js';

const root = document.documentElement;
const PRESSABLE = 'a[href], button, summary, select, input[type="checkbox"], input[type="radio"]';
const LEANING = '.place-tile, .playground-destinations a, .create-tile, .post-card, .web-tool-card, .library-theme-card';
// Games and lessons make their own sounds.
const HAS_OWN_SOUNDS = '.stage-controls, .world-map-pad';
const SPARK_COLOURS = ['#ffd83d', '#ff5d8f', '#4dc9ff', '#5fe08a', '#b18cff'];
const SPARK_COUNT = 10;
const LEAN_DEGREES = 9;
const SLIDE_GAP_MS = 70;

function soundFor(control) {
  if (control.matches('input')) return control.checked ? 'on' : 'off';
  if (control.matches('summary')) return control.parentElement.open ? 'close' : 'open';
  if (control.matches('a')) {
    const target = new URL(control.href, location.href);
    return target.origin === location.origin && target.pathname !== location.pathname ? 'travel' : 'press';
  }
  if (control.getAttribute('aria-haspopup') === 'dialog') return 'open';
  if (control.hasAttribute('aria-expanded')) return control.getAttribute('aria-expanded') === 'true' ? 'close' : 'open';
  return 'press';
}

function throwSparks(event, control) {
  if (motionIsReduced() || ['low', 'still', 'off'].includes(currentQuality().id)) return;
  let x = event.clientX;
  let y = event.clientY;
  // Only keyboard activation needs a layout measurement.
  if (event.detail === 0) {
    const area = control.getBoundingClientRect();
    x = area.left + area.width / 2;
    y = area.top + area.height / 2;
  }
  const burst = document.createElement('div');
  burst.className = 'spark-burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${x}px`;
  burst.style.top = `${y}px`;
  for (let i = 0; i < SPARK_COUNT; i++) {
    const spark = document.createElement('i');
    spark.style.background = SPARK_COLOURS[i % SPARK_COLOURS.length];
    burst.append(spark);
    const angle = (i / SPARK_COUNT) * Math.PI * 2 + 0.3;
    const reach = 26 + (i % 3) * 13;
    const end = `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach + 10}px) scale(0) rotate(160deg)`;
    spark.animate([{ transform: 'translate(0, 0) scale(1)' }, { transform: end }], { duration: 420 + (i % 3) * 90, easing: 'cubic-bezier(.15,.8,.4,1)', fill: 'forwards' });
  }
  // An open dialog sits above the whole page, so its sparks must be inside it.
  (document.querySelector('dialog[open]') || document.body).append(burst);
  setTimeout(() => burst.remove(), 650);
}

document.addEventListener('click', (event) => {
  const control = event.target.closest?.(PRESSABLE);
  if (!control || !event.isTrusted || control.closest(HAS_OWN_SOUNDS)) return;
  playSound(soundFor(control));
  throwSparks(event, control);
}, true);

let lastSlide = 0;
document.addEventListener('input', (event) => {
  if (!event.target.matches?.('input[type="range"]') || event.timeStamp - lastSlide < SLIDE_GAP_MS) return;
  lastSlide = event.timeStamp;
  playSound('slide');
});

let leaning;
let leanFrame;
let pointerX;
let pointerY;
function standUp() {
  leaning?.style.removeProperty('--lean-x');
  leaning?.style.removeProperty('--lean-y');
  leaning = undefined;
}
document.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  const card = event.target.closest?.(LEANING);
  if (card !== leaning) {
    standUp();
    leaning = card;
    if (card) playSound('point');
  }
  if (!card) return;
  pointerX = event.clientX;
  pointerY = event.clientY;
  leanFrame ||= requestAnimationFrame(leanCard);
}, { passive: true });

function leanCard() {
  leanFrame = 0;
  const card = leaning;
  if (!card || motionIsReduced()) return;
  const area = card.getBoundingClientRect();
  if (!area.width || !area.height) return;
  card.style.setProperty('--lean-y', `${((pointerX - area.left) / area.width - 0.5) * LEAN_DEGREES * 2}deg`);
  card.style.setProperty('--lean-x', `${(0.5 - (pointerY - area.top) / area.height) * LEAN_DEGREES * 2}deg`);
}
document.addEventListener('pointerleave', standUp);

/* The speaker button in the top bar uses the same switch as the Accessibility panel. */
const soundButton = document.getElementById('workspace-sound');
const quietSwitch = document.querySelector('[data-accessibility="quiet-effects"]');
function showSound() {
  soundButton?.setAttribute('aria-pressed', String(!soundsAreOff()));
}
if (soundButton && quietSwitch) {
  soundButton.hidden = false;
  soundButton.addEventListener('click', () => {
    quietSwitch.checked = !quietSwitch.checked;
    quietSwitch.dispatchEvent(new Event('change', { bubbles: true }));
    playSound('on');
  });
  new MutationObserver(showSound).observe(root, { attributeFilter: ['data-quiet-effects'] });
  showSound();
}
