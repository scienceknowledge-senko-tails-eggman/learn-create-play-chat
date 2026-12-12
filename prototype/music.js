import { t } from './i18n.js';

const key = 'lcpc:background-playlists';
const root = document.querySelector('[data-header-tools]');
const choice = document.createElement('button');
choice.type = 'button';
choice.className = 'tool-button';
choice.textContent = t('Music');
choice.setAttribute('aria-haspopup', 'dialog');
root.append(choice);

const dialog = document.createElement('dialog');
dialog.className = 'site-theme-dialog music-dialog';
dialog.setAttribute('aria-labelledby', 'music-heading');
dialog.innerHTML = `
  <h2 id="music-heading">${t('Background music')}</h2>
  <p>${t('Add a track or playlist from SoundCloud, Spotify, or Apple Music. Playback uses the provider’s player.')}</p>
  <form class="tool-form">
    <label>${t('Track or playlist links')}<textarea name="links" rows="3" maxlength="12000" required></textarea></label>
    <label>${t('Import playlist links from a text or M3U file')}<input name="playlist" type="file" accept=".txt,.m3u,.m3u8,text/plain"></label>
    <button class="primary" type="submit">${t('Save to music library')}</button>
  </form>
  <p class="tool-status" role="status"></p>
  <ul class="music-list" aria-label="${t('Saved music')}"></ul>
  <div class="music-frame"></div>
  <div class="tool-actions">
    <button class="tool-button" type="button" data-stop hidden>${t('Stop music')}</button>
    <form method="dialog"><button class="tool-button">${t('Close')}</button></form>
  </div>`;
document.body.append(dialog);
const form = dialog.querySelector('.tool-form');
const list = dialog.querySelector('.music-list');
const status = dialog.querySelector('[role="status"]');
const player = dialog.querySelector('.music-frame');
const stop = dialog.querySelector('[data-stop]');
let tracks;
try {
  tracks = JSON.parse(localStorage.getItem(key) || '[]');
} catch {
  tracks = [];
}
if (!Array.isArray(tracks)) tracks = [];

function trackFor(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'open.spotify.com') {
    const [kind, id] = parts.filter(part => !part.startsWith('intl-'));
    if (!['playlist', 'track', 'album'].includes(kind) || !/^[a-zA-Z0-9]{22}$/.test(id)) return null;
    const path = kind + '/' + id;
    return { name:'Spotify', url:'https://open.spotify.com/' + path, embed:'https://open.spotify.com/embed/' + path };
  }
  if (url.hostname === 'music.apple.com' || url.hostname === 'embed.music.apple.com') {
    if (parts.length < 3 || !['playlist', 'album', 'song'].includes(parts[1])) return null;
    const source = new URL('https://music.apple.com');
    source.pathname = url.pathname;
    if (url.searchParams.has('i')) source.searchParams.set('i', url.searchParams.get('i'));
    return { name:'Apple Music', url:source.href, embed:source.href.replace('music.apple.com', 'embed.music.apple.com') };
  }
  if (['soundcloud.com','www.soundcloud.com'].includes(url.hostname) && parts.length >= 2) {
    const source = 'https://soundcloud.com/' + parts.join('/');
    return { name:'SoundCloud', url:source, embed:'https://w.soundcloud.com/player/?' + new URLSearchParams({ url:source }) };
  }
  return null;
}

function stopMusic() {
  player.replaceChildren();
  stop.hidden = true;
}
function play(track) {
  if (document.documentElement.hasAttribute('data-music-off')) {
    status.textContent = t('Turn on background music in Accessibility to use the player.');
    return;
  }
  const frame = document.createElement('iframe');
  frame.src = track.embed;
  frame.title = t('{provider} music player', { provider:track.name });
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';
  player.replaceChildren(frame);
  window.dispatchEvent(new Event('lcpc-provider-music'));
  stop.hidden = false;
  status.textContent = '';
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(tracks)); }
  catch { status.textContent = t('Music links could not be saved on this device.'); }
}
function render() {
  list.replaceChildren();
  for (const url of tracks) {
    const track = trackFor(url);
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
    select.textContent = t('Play');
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
  const links = form.elements.links.value.split(/\r?\n/).map(line => trackFor(line.trim())).filter(Boolean);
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
choice.addEventListener('click', () => {
  render();
  dialog.showModal();
});
stop.addEventListener('click', stopMusic);
