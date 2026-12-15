/*
 * Create Pillar — Media Studio
 * What it does: Opens blank or uploaded image, audio, and video projects
 * inside the browser media editor with fullscreen support.
 * Branch: pillar/create (merges to main)
 * Connects to: ./media-editor.js, ./media-creator.js, ./fullscreen.js
 */

import { createMediaEditor } from './media-editor.js';
import { createBlankProjects } from './media-creator.js';
import { fullscreenControl } from './fullscreen.js';
import { t } from './i18n.js';

const workspace = document.querySelector('#media-studio');
const studio = createMediaEditor(workspace);
const closeProject = createBlankProjects(document.querySelector('#blank-projects'), (file) => {
  closeProject();
  studio.loadFile(file);
  workspace.scrollIntoView({ block: 'start' });
});

const apps = {
  photopea: ['Photopea', 'https://www.photopea.com/#%7B%7D'],
  omniclip: ['OmniClip', 'https://omniclip.app/'],
  beepbox: ['BeepBox', 'https://www.beepbox.co/'],
  audiomass: ['AudioMass', 'https://audiomass.co/'],
};
const player = document.querySelector('#creative-embed');
const mount = document.querySelector('#creative-embed-mount');
const title = document.querySelector('#creative-embed-title');
const external = fullscreenControl(player, document.querySelector('#creative-embed-expand'));
const link = document.querySelector('#creative-embed-link');
let activeLauncher;
for (const control of document.querySelectorAll('[data-creative-app]')) {
  control.addEventListener('click', () => {
    const [name, url] = apps[control.dataset.creativeApp];
    const frame = document.createElement('iframe');
    frame.title = name;
    frame.src = url;
    frame.allow = 'fullscreen; autoplay; clipboard-read; clipboard-write';
    frame.referrerPolicy = 'no-referrer';
    frame.sandbox = 'allow-scripts allow-same-origin allow-downloads allow-forms allow-modals';
    mount.replaceChildren(frame);
    title.textContent = name;
    link.href = url;
    link.textContent = t('Open {app} in a new tab', { app: name });
    activeLauncher = control;
    player.hidden = false;
    player.scrollIntoView({ block: 'nearest' });
    title.focus();
  });
}
document.querySelector('#creative-embed-close').addEventListener('click', () => {
  external();
  mount.replaceChildren();
  player.hidden = true;
  activeLauncher?.focus();
});
