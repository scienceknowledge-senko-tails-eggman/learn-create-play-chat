/*
 * Play Pillar — Roblox links
 * What it does: Takes a pasted Roblox game link, opens that game in Roblox, and makes a link to share it here.
 * Branch: pillar/play (merges to main)
 * Connects to: ./roblox-link.js, ../games.html, ../games.js (the #roblox route), ../i18n.js
 *
 * Roblox does not let other sites show its games inside a page, so games open in the Roblox app or site.
 */
import { t } from '../i18n.js';
import { placeNumberFrom, robloxGameLink } from './roblox-link.js';

function startRobloxCard(form) {
  const input = form.querySelector('#roblox-link');
  const status = form.querySelector('#roblox-status');
  const found = form.querySelector('#roblox-found');
  const play = form.querySelector('#roblox-play');
  const share = form.querySelector('#roblox-share');
  const shareField = form.querySelector('#roblox-share-field');
  const shareLink = form.querySelector('#roblox-share-link');
  let place = '';

  function choose(next) {
    place = next;
    found.hidden = !place;
    shareField.hidden = true;
    if (place) play.href = robloxGameLink(place);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    choose(placeNumberFrom(input.value));
    input.setAttribute('aria-invalid', String(!place));
    status.textContent = t(place ? 'Game found. Press Play in Roblox.' : 'This is not a Roblox game link. Open the game on Roblox and copy the address of its page.');
    if (place) play.focus();
  });
  // A changed link needs a new check, so the old game cannot be opened by mistake.
  input.addEventListener('input', () => { choose(''); input.removeAttribute('aria-invalid'); status.textContent = ''; });

  share.addEventListener('click', async () => {
    const address = new URL(location.href);
    address.hash = 'roblox=' + place;
    shareLink.value = address.href;
    shareField.hidden = false;
    try {
      await navigator.clipboard.writeText(address.href);
      status.textContent = t('Game link copied.');
    } catch {
      shareLink.select();
      status.textContent = t('Copy the game link to share it.');
    }
  });

  // A friend's link, like games.html#roblox=1818, fills in the game.
  function openSharedGame() {
    const [name, code = ''] = location.hash.slice(1).split('=');
    const shared = name === 'roblox' ? placeNumberFrom(code) : '';
    if (!shared) return;
    input.value = 'https://www.roblox.com/games/' + shared;
    choose(shared);
    status.textContent = t('A friend shared this Roblox game. Press Play in Roblox.');
  }
  window.addEventListener('hashchange', openSharedGame);
  openSharedGame();
}

startRobloxCard(document.querySelector('#roblox-form'));
