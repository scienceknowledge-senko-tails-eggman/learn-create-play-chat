/*
 * What it does: Gives Pip a local text conversation, quick routes and a wardrobe.
 * Branch: main
 * Connects to: ./pip.js, ./pip-art.js
 */
import { drawPip, eras, hats, look, outfits, saveLook, size } from './pip-art.js';
import { addControls, selectWord } from './pip-actions.js';
import { localizedLink, t } from './i18n.js';

const desktopMenu = { menu: 'File → Pip on Desktop' };
const places = [
  ['World Atlas', 'atlas', ['atlas', 'world', 'country', 'map']],
  ['AI Guide', 'ai', ['ai', 'chatgpt', 'claude', 'gemini', 'robot']],
  ['Explore', 'sessions', ['learn', 'study', 'quiz', 'book']],
  ['Workshop', 'media', ['create', 'draw', 'art', 'make', 'code']],
  ['Games', 'games', ['play', 'game', 'chess', 'bored']],
  ['Room Hub', 'community', ['chat', 'talk', 'friend', 'room']],
];

function answer(message) {
  // Split words so “heart” never sends someone looking for “art”.
  const words = message.toLowerCase().split(/[^a-z]+/);
  function mentions(...choices) { return choices.some((word) => words.includes(word)); }
  for (const [name, page, aliases] of places) {
    if (message.trim().toLowerCase() === t(name).toLowerCase() || mentions(name.toLowerCase(), ...aliases)) return ['Follow me!', 'run', name, page];
  }
  if (mentions('desktop', 'computer')) return ['Desktop app: {menu}. Click Pip to return.', 'wave'];
  if (mentions('sad', 'tired', 'upset', 'lonely')) return ['I’ll sit with you. Want some quiet? Switch off roaming below.', 'rest'];
  if (message.trim().toLowerCase() === t('Jump').toLowerCase() || mentions('jump', 'dance', 'yes', 'thanks', 'love')) return ['★ High five!', 'cheer'];
  if (mentions('hello', 'hi', 'hey')) return ['Hi! What do you feel like doing today?', 'wave'];
  return ['Try “play”, “learn”, “create”, “chat”, “jump” or “desktop”.', 'tap'];
}

function makeElement(tag, text = '') {
  const element = document.createElement(tag);
  if (text) element.textContent = t(text, desktopMenu);
  return element;
}

function route(name, page) {
  const link = makeElement('a', name);
  link.href = localizedLink('/' + page + '.html');
  return link;
}

function addWardrobe(panel, update) {
  const wardrobe = makeElement('div');
  wardrobe.className = 'pip-wardrobe';
  function choice(key, title, choices) {
    const label = makeElement('label', title);
    const field = makeElement(choices ? 'select' : 'input');
    if (choices) {
      for (const item of choices) field.add(new Option(t(item), item));
    } else field.type = 'color';
    field.value = look[key];
    field.oninput = () => {
      look[key] = field.value;
      update();
    };
    label.append(field);
    wardrobe.append(label);
  }
  choice('ink', 'Body');
  choice('trim', 'Accent');
  choice('outfit', 'Outfit', outfits);
  choice('hat', 'Headwear', hats);
  choice('era', 'Game era', eras);
  const label = makeElement('label', 'Roam');
  const roam = makeElement('input');
  roam.type = 'checkbox';
  roam.checked = look.roam;
  roam.onchange = () => {
    look.roam = roam.checked;
    update();
  };
  label.append(roam);
  wardrobe.append(label);
  panel.append(wardrobe);
}

export function openPip(helper, dress) {
  if (document.getElementById('pip-panel')) return;
  const panel = makeElement('dialog');
  panel.id = 'pip-panel';
  panel.setAttribute('aria-label', 'Pip');
  const close = makeElement('button', 'Close');
  close.onclick = () => panel.close();
  const heading = makeElement('header');
  heading.append(makeElement('strong', 'Pip'), close);
  const portrait = makeElement('canvas');
  portrait.width = portrait.height = size;
  const speech = makeElement('div');
  speech.className = 'pip-speech';
  const reply = makeElement('div');
  reply.setAttribute('role', 'status');
  speech.append(portrait, reply);
  function say(text, pose, name, page) {
    reply.textContent = t(text, desktopMenu);
    if (name) reply.append(' ', route(name, page));
    drawPip(portrait, pose);
  }
  say('Hi, I’m Pip! Where shall we go?', 'wave');
  const form = makeElement('form');
  const message = makeElement('input');
  message.placeholder = t('Reply to Pip');
  message.setAttribute('aria-label', message.placeholder);
  message.maxLength = 180;
  message.required = true;
  form.append(message, makeElement('button', 'Send'));
  form.onsubmit = (event) => {
    event.preventDefault();
    say(...answer(message.value));
    message.value = '';
  };
  const routes = makeElement('div');
  routes.append(...places.map(([name, page]) => route(name, page)));
  panel.append(heading, speech, form, routes);
  addControls(panel);
  if (Intl.Segmenter && (document.caretPositionFromPoint || document.caretRangeFromPoint)) {
    const pick = makeElement('button', 'Select a word on my next click');
    pick.onclick = () => {
      panel.close();
      document.addEventListener('click', selectWord, { once: true, capture: true });
    };
    panel.append(pick);
  }
  addWardrobe(panel, () => {
    saveLook();
    dress();
    drawPip(portrait, 'cheer');
  });
  if (document.documentElement.hasAttribute('data-television')) {
    panel.append(makeElement('small', 'Use ↑ and ↓ to move. Press OK to choose.'));
  } else if (window.lcpcNative?.platform === 'ios') {
    panel.append(makeElement('small', 'Add Open Pip in Shortcuts.'));
  } else if (window.lcpcNative?.platform === 'android') {
    panel.append(makeElement('small', 'Add the Pip widget to your home screen.'));
  } else if (matchMedia('(pointer: fine)').matches) {
    panel.append(makeElement('small', 'Desktop app: {menu}. Click Pip to return.'));
  }
  panel.onclose = () => {
    panel.remove();
    if (document.activeElement === document.body) helper.focus({ preventScroll: true });
  };
  document.body.append(panel);
  panel.showModal();
}
