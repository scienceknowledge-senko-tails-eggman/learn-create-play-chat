/*
 * Create Pillar — Unified Embedded Media Studio
 * What it does: Combines embedded Drawing, Image, Video, and Sound & Music
 * editors inside one calm workspace with fullscreen and new-tab controls.
 * Branch: pillar/create (merges to main)
 * Connects to: ./media.html, ./fullscreen.js, ./i18n.js
 */

import { fullscreenControl } from './fullscreen.js';
import { t } from './i18n.js';

const creativeApps = {
  drawing: {
    name: 'Sketchpad',
    url: 'https://sketch.io/sketchpad/',
    note: 'Draw, paint, use brushes, shapes, layers, and export PNG or SVG.',
  },
  photopea: {
    name: 'Photopea',
    url: 'https://www.photopea.com/#%7B%7D',
    note: 'Edit photos, PSD, PNG, and vector artwork directly in your browser.',
  },
  omniclip: {
    name: 'OmniClip',
    url: 'https://omniclip.app/',
    note: 'Trim, layer, caption, and export videos in a browser timeline.',
  },
  soundmusic: {
    name: 'UltraBox',
    url: 'https://ultraabox.github.io/',
    note: 'Compose music tracks, load audio samples, shape sound effects, and export WAV or MP3.',
  },
};

const embedSection = document.querySelector('#creative-embed');
const embedMount = document.querySelector('#creative-embed-mount');
const embedTitle = document.querySelector('#creative-embed-title');
const embedNote = document.querySelector('#creative-embed-note');
const externalLink = document.querySelector('#creative-embed-link');
const exitFullscreen = fullscreenControl(embedSection, document.querySelector('#creative-embed-expand'));
const appButtons = [...document.querySelectorAll('[data-creative-app]')];

let activeButton = null;

function closeEditor(restoreFocus = false) {
  exitFullscreen();
  embedMount.replaceChildren();
  embedSection.hidden = true;
  for (const button of appButtons) button.setAttribute('aria-pressed', 'false');
  if (restoreFocus) activeButton?.focus();
  activeButton = null;
}

function openEditor(button, focusHeading = true) {
  const key = button.dataset.creativeApp;
  const app = creativeApps[key];
  if (!app) return;

  const frame = document.createElement('iframe');
  frame.title = app.name;
  frame.src = app.url;
  frame.loading = 'lazy';
  frame.allow = 'fullscreen; autoplay; clipboard-read; clipboard-write';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox = 'allow-scripts allow-same-origin allow-downloads allow-forms allow-modals';

  embedMount.replaceChildren(frame);
  embedTitle.textContent = app.name;
  embedNote.textContent = t(app.note);
  externalLink.href = app.url;
  externalLink.textContent = t('Open {app} in a new tab', { app: app.name });

  for (const item of appButtons) item.setAttribute('aria-pressed', String(item === button));
  activeButton = button;
  embedSection.hidden = false;
  // Loading the default tool should leave the picker in view.
  if (focusHeading) {
    embedSection.scrollIntoView({ block: 'nearest' });
    embedTitle.focus();
  }
}

for (const button of appButtons) {
  button.addEventListener('click', () => openEditor(button, true));
}

document.querySelector('#creative-embed-close')?.addEventListener('click', () => {
  closeEditor(true);
});

// Open Drawing right away so the studio is immediately ready to create.
const defaultButton = appButtons.find((button) => button.dataset.creativeApp === 'drawing') || appButtons[0];
if (defaultButton) openEditor(defaultButton, false);
