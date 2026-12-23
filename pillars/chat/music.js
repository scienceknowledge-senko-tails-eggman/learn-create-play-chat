/*
 * Chat Pillar — Header Music Picker
 * What it does: Adds a lightweight music button to the site header so
 * visitors can play focus audio from any pillar.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./music-sources.js, ./i18n.js
 */

import { localizeStatic, t } from './i18n.js';
import { musicFrame, musicLinksKey, musicTrackFor, savedMusicLinks } from './music-sources.js';

const root = document.querySelector('[data-header-tools]');
const choice = document.createElement('button');
choice.type = 'button';
choice.className = 'tool-button';
choice.textContent = t('Music');
choice.setAttribute('aria-haspopup', 'dialog');
root?.append(choice);

const dialog = document.createElement('dialog');
dialog.className = 'site-theme-dialog music-dialog';
dialog.setAttribute('aria-labelledby', 'music-heading');
dialog.innerHTML = `
  <h2 id="music-heading">Background music</h2>
  <div class="tool-actions"><a class="tool-button" data-listening-room>Open listening room</a></div>
  <p>Add a track or playlist from SoundCloud, Spotify, or Apple Music.</p>
  <form class="tool-form">
    <label>Track or playlist links<textarea name="links" rows="3" maxlength="12000" required></textarea></label>
    <label>Import playlist links from a text or M3U file<input name="playlist" type="file" accept=".txt,.m3u,.m3u8,text/plain"></label>
    <button class="primary" type="submit">Save to music library</button>
  </form>
  <p class="tool-status" role="status"></p>
  <ul class="music-list"></ul>
  <div class="music-frame"></div>
  <div class="tool-actions">
    <button class="tool-button" type="button" data-stop hidden>Stop music</button>
    <form method="dialog"><button class="tool-button" type="submit">Close</button></form>
  </div>`;
localizeStatic(dialog);
dialog.querySelector('.music-list').setAttribute('aria-label', t('Saved music'));
document.body.append(dialog);
dialog.querySelector('[data-listening-room]').href = new URL('./music.html', import.meta.url);
const form = dialog.querySelector('.tool-form');
const list = dialog.querySelector('.music-list');
const status = dialog.querySelector('[role="status"]');
const player = dialog.querySelector('.music-frame');
const stop = dialog.querySelector('[data-stop]');
let tracks = savedMusicLinks();

function stopMusic() {
  player.replaceChildren();
  stop.hidden = true;
}
function play(track) {
  if (document.documentElement.hasAttribute('data-music-off')) {
    status.textContent = t('Turn on background music in Accessibility to use the player.');
    return;
  }
  player.replaceChildren(musicFrame(track));
  window.dispatchEvent(new Event('lcpc-provider-music'));
  stop.hidden = false;
  status.textContent = '';
}
function save() {
  try {
    localStorage.setItem(musicLinksKey, JSON.stringify(tracks));
    window.dispatchEvent(new Event('lcpc-music-library'));
  }
  catch { status.textContent = t('Music links could not be saved on this device.'); }
}
function render() {
  list.replaceChildren();
  for (const url of tracks) {
    const track = musicTrackFor(url);
    if (!track) continue;
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = track.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const path = new URL(track.url).pathname.split('/').filter(Boolean);
    link.textContent = track.name + ' · ' + path.at(-1);
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'tool-button';
    select.textContent = t('Play music');
    select.addEventListener('click', () => play(track));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'tool-button';
    remove.textContent = t('Remove');
    remove.addEventListener('click', () => {
      if (player.firstElementChild?.src === track.embed) stopMusic();
      tracks = tracks.filter(link => link !== track.url);
      save();
      render();
    });
    row.append(link, select, remove);
    list.append(row);
  }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  const links = form.elements.links.value.split(/\r?\n/).map(line => musicTrackFor(line.trim())).filter(Boolean);
  if (!links.length) {
    status.textContent = t('Add a full link to a supported track, album, or playlist.');
    return;
  }
  tracks = [...new Set([...tracks, ...links.map(track => track.url)])].slice(0, 50);
  status.textContent = t('Music links saved.');
  save();
  form.reset();
  render();
});
form.elements.playlist.addEventListener('change', async () => {
  const file = form.elements.playlist.files[0];
  if (!file || file.size > 12000) {
    status.textContent = t('Choose a text playlist smaller than 12 KB.');
    return;
  }
  try {
    form.elements.links.value = (await file.text()).split(/\r?\n/).filter(line => line.trim().startsWith('https://')).join('\n');
  } catch {
    status.textContent = t('The playlist file could not be read.');
  }
});
window.addEventListener('lcpc-accessibility', event => {
  if (event.detail === 'music-off' && document.documentElement.hasAttribute('data-music-off')) stopMusic();
});
window.addEventListener('lcpc-listening-room-play', stopMusic);
choice.addEventListener('click', () => {
  render();
  dialog.showModal();
});
stop.addEventListener('click', stopMusic);
