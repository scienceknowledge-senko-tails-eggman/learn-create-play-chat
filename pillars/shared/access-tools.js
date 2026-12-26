/*
 * What it does: Optional remote, voice and hand navigation. Sensors start only on request.
 * Branch: main
 * Connects to: accessibility.js, accessibility.css and the lesson lab.
 */
import { t } from './i18n.js';
import { inSpace } from './pane.js';

const opener = document.getElementById('open-access-tools');
const root = document.documentElement;
const selector = 'a[href],button,summary,input,textarea,select,.space-frame,[tabindex="0"]';
// A thing inside the space sends this when the arrow keys go past its first or last control.
const LEAVE_FRAME = 'life-in-play:leave-frame';
const panel = document.createElement('aside');
panel.className = 'access-tools';
panel.setAttribute('aria-label', t('Voice and camera controls'));
panel.hidden = true;
const guide = document.createElement('div');
guide.className = 'access-guide';
guide.setAttribute('aria-hidden', 'true');
const cursor = document.createElement('div');
cursor.className = 'access-hand';
cursor.hidden = true;
cursor.setAttribute('aria-hidden', 'true');
document.body.append(panel, guide, cursor);

function button(label, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = t(label);
  control.addEventListener('click', action);
  panel.append(control);
  return control;
}

const voice = button('Voice', toggleVoice);
const camera = button('Camera', toggleCamera);
const help = document.createElement('details');
const title = document.createElement('summary');
title.textContent = t('Commands and gestures');
const instructions = document.createElement('p');
instructions.textContent = t('Say next, previous, select, scroll up, scroll down, stop voice, stop camera or stop all. In a lesson say left, right, zoom in or zoom out. Point with your index finger. Pinch thumb and finger to focus a control. Release and pinch again to select. Camera images stay on this device.');
help.append(title, instructions);
const notice = document.createElement('p');
notice.textContent = t('English voice commands. Your browser may send speech to its recognition service.');
const status = document.createElement('span');
status.setAttribute('role', 'status');
panel.append(notice, help, status);
const scrollUp = button('Scroll up', () => command('scroll up'));
const scrollDown = button('Scroll down', () => command('scroll down'));
const close = button('Stop all and close', stopAll);
opener?.addEventListener('click', () => {
  const preferences = opener.closest('details');
  if (preferences) preferences.open = false;
  panel.hidden = false;
  voice.focus();
});

function moveFocus(direction) {
  const scope = document.querySelector('dialog[open]') || document;
  const controls = [...scope.querySelectorAll(selector)].filter(control =>
    control.tabIndex >= 0 && !control.matches(':disabled') && !control.closest('[inert],[hidden]') &&
    control.getClientRects().length && getComputedStyle(control).visibility === 'visible');
  if (!controls.length) return;
  const current = controls.indexOf(document.activeElement);
  const start = current < 0 && direction < 0 ? 0 : current;
  const goal = start + direction;
  if (inSpace && (goal < 0 || goal >= controls.length)) {
    window.parent.dispatchEvent(new CustomEvent(LEAVE_FRAME, { detail: direction }));
    return;
  }
  const next = controls[(goal + controls.length) % controls.length];
  next.focus();
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

window.addEventListener(LEAVE_FRAME, event => moveFocus(event.detail));

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !panel.hidden) {
    stopAll();
    return;
  }
  if (!root.hasAttribute('data-remote-navigation') || event.defaultPrevented ||
      event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
      event.target.closest('input,select,textarea,[contenteditable],[role="application"],[role="slider"],[role="tablist"],canvas')) return;
  if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  moveFocus(['ArrowUp','ArrowLeft'].includes(event.key) ? -1 : 1);
});

function followLine(y) {
  if (root.hasAttribute('data-reading-guide')) guide.style.top = y + 'px';
}
document.addEventListener('pointermove', event => followLine(event.clientY));
document.addEventListener('focusin', event => {
  if (root.hasAttribute('data-reading-guide')) followLine(event.target.getBoundingClientRect().bottom);
});

function activate(control) {
  if (!control) return;
  if ([scrollUp, scrollDown, close].includes(control)) {
    control.click();
    return;
  }
  if (panel.contains(control)) return;
  if (control.matches('.stage-view')) {
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    return;
  }
  // Keep submissions, account changes and purchases on their usual confirmation path.
  if (control.matches('summary, .preferences-panel input[type=checkbox], [data-sessions-tab], button.stage-icon, button.game-button, button.chip')) {
    control.click();
  } else if (control.matches('a[href]') && control.origin === location.origin && !control.hasAttribute('download')) {
    control.click();
  } else status.textContent = t('Use your usual controls to confirm this action.');
}

let recognition;
let stream;
let detector;
let generation = 0;
let timer;
const video = document.createElement('video');
video.muted = true;
video.playsInline = true;

function stopVoice() {
  const active = recognition;
  recognition = null;
  active?.abort();
  voice.setAttribute('aria-pressed', 'false');
  voice.textContent = t('Voice');
}

function command(words) {
  const focused = document.activeElement;
  const keys = new Map([['left','ArrowLeft'], ['right','ArrowRight'], ['zoom in','ArrowUp'], ['zoom out','ArrowDown']]);
  if (keys.has(words) && focused.matches('.stage-view')) {
    focused.dispatchEvent(new KeyboardEvent('keydown', { key: keys.get(words) }));
    return;
  }
  switch (words) {
    case 'next': moveFocus(1); break;
    case 'previous': moveFocus(-1); break;
    case 'select': activate(focused); break;
    case 'scroll up': window.scrollBy(0, -innerHeight / 2); break;
    case 'scroll down': window.scrollBy(0, innerHeight / 2); break;
    case 'stop camera': stopCamera(); break;
    case 'stop voice': stopVoice(); break;
    case 'stop all': stopAll(); break;
    default: status.textContent = t('Try saying next or scroll down.');
  }
}

function toggleVoice() {
  if (recognition) return stopVoice();
  const Speech = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Speech) {
    status.textContent = t('Voice commands are unavailable in this browser.');
    return;
  }
  status.textContent = '';
  try {
    const listener = new Speech();
    recognition = listener;
    listener.lang = 'en-US';
    listener.continuous = true;
    listener.onresult = event => {
      if (recognition !== listener) return;
      const result = event.results[event.resultIndex];
      if (result.isFinal) command(result[0].transcript.trim().toLowerCase().replaceAll('.', ''));
    };
    listener.onerror = () => {
      if (recognition === listener) status.textContent = t('Voice stopped. Check microphone access or browser support.');
    };
    listener.onend = () => {
      if (recognition === listener) {
        recognition = null;
        stopVoice();
      }
    };
    listener.start();
    voice.setAttribute('aria-pressed', 'true');
    voice.textContent = t('Stop voice');
  } catch {
    stopVoice();
    status.textContent = t('Voice could not start.');
  }
}

function stopCamera() {
  generation++;
  clearTimeout(timer);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  detector?.close();
  detector = null;
  cursor.hidden = true;
  camera.textContent = t('Camera');
  camera.setAttribute('aria-pressed', 'false');
}

function stopAll() {
  stopVoice();
  stopCamera();
  status.textContent = '';
  panel.hidden = true;
  if (panel.contains(document.activeElement)) {
    opener?.closest('details')?.querySelector('summary')?.focus();
  }
}

const FRAME_MS = 100;
const PINCH = 0.32;
const RELEASE = 0.6;
function trackHand(session) {
  let ready = false;
  let chosen;
  function frame() {
    if (session !== generation) return;
    try {
      const hand = detector.detectForVideo(video, performance.now()).landmarks[0];
      cursor.hidden = !hand;
      if (hand) {
        const finger = hand[8];
        const x = (1 - finger.x) * innerWidth;
        const y = finger.y * innerHeight;
        cursor.style.left = x + 'px';
        cursor.style.top = y + 'px';
        followLine(y);
        const distance = (first, second) => Math.hypot((first.x - second.x) * video.videoWidth, (first.y - second.y) * video.videoHeight);
        const gap = distance(finger, hand[4]) / distance(hand[5], hand[17]);
        if (gap > RELEASE) ready = true;
        if (gap < PINCH && ready) {
          ready = false;
          const target = document.elementFromPoint(x, y)?.closest(selector);
          if (target && target === chosen && target === document.activeElement) activate(target);
          else target?.focus();
          chosen = target;
        }
      } else {
        ready = false;
        chosen = null;
      }
      if (session === generation) timer = setTimeout(frame, FRAME_MS);
    } catch {
      stopCamera();
      status.textContent = t('Hand tracking stopped.');
    }
  }
  frame();
}

async function toggleCamera() {
  if (camera.getAttribute('aria-pressed') === 'true') return stopCamera();
  const session = ++generation;
  camera.setAttribute('aria-pressed', 'true');
  camera.textContent = t('Cancel camera');
  status.textContent = '';
  try {
    const capture = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640 }, audio: false });
    if (session !== generation) {
      capture.getTracks().forEach(track => track.stop());
      return;
    }
    stream = capture;
    capture.getVideoTracks()[0].onended = () => { if (session === generation) stopCamera(); };
    video.srcObject = capture;
    await video.play();
    const base = new URL('./vendor/hands/', import.meta.url);
    const { FilesetResolver, HandLandmarker } = await import(new URL('vision_bundle.mjs', base).href);
    const files = await FilesetResolver.forVisionTasks(new URL('wasm', base).href);
    if (session !== generation) return;
    const model = await HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('hand.task', base).href },
      runningMode: 'VIDEO', numHands: 1,
    });
    if (session !== generation) return model.close();
    detector = model;
    camera.textContent = t('Stop camera');
    trackHand(session);
  } catch {
    if (session !== generation) return;
    stopCamera();
    status.textContent = t('Camera could not start. Check permissions, connection and browser support.');
  }
}

window.addEventListener('pagehide', stopAll);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !panel.hidden) stopAll();
});
