/*
 * Play Pillar — Embedded web games
 * What it does: Opens RetroArch, Ruffle, itch.io and other web games in the embed panel.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.html, ../fullscreen.js
 */
import { fullscreenControl } from '../fullscreen.js';
import { t } from '../i18n.js';

const section = document.querySelector('#web-tools');
const player = document.querySelector('#game-embed-panel');
const heading = document.querySelector('#game-embed-title');
const mount = document.querySelector('#game-embed-mount');
const close = document.querySelector('#close-game-embed');
const exitFullView = fullscreenControl(player, document.querySelector('#expand-game-embed'));
const embeds = {
  retroarch: { title: 'RetroArch Web Player', url: 'https://web.libretro.com/', permissions: 'fullscreen; gamepad' },
  ruffle: { title: 'Ruffle Flash emulator', url: 'https://ruffle.rs/demo/', permissions: 'fullscreen' },
  itch: { title: 'PAKU PAKU on itch.io', url: 'https://itch.io/embed/2669836', className: 'itch-widget', popups: true },
  'itch-play': {
    title: 'PAKU PAKU by ABA Games',
    url: 'https://itch.io/embed-upload/10275435?color=333333',
    permissions: 'fullscreen',
    className: 'itch-game',
  },
};
const tabs = [...section.querySelectorAll('button[data-embed]')];
let activeButton;

function unload(returnFocus) {
  exitFullView();
  mount.replaceChildren();
  player.hidden = true;
  for (const button of tabs) button.setAttribute('aria-expanded', 'false');
  if (returnFocus) activeButton?.focus();
  activeButton = null;
}

function load(button) {
  if (activeButton === button) {
    unload(true);
    return;
  }
  unload(false);
  const embed = embeds[button.dataset.embed];
  const frame = document.createElement('iframe');
  frame.className = 'game-embed' + (embed.className ? ' ' + embed.className : '');
  frame.title = t(embed.title);
  frame.referrerPolicy = 'no-referrer';
  const sandbox = 'allow-scripts allow-same-origin allow-downloads allow-forms allow-modals allow-pointer-lock'
    + (embed.popups ? ' allow-popups allow-popups-to-escape-sandbox' : '');
  frame.setAttribute('sandbox', sandbox);
  frame.allow = embed.permissions || 'fullscreen; autoplay';
  frame.src = embed.url;
  heading.textContent = frame.title;
  player.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  activeButton = button;
  mount.replaceChildren(frame);
  player.scrollIntoView({ block: 'nearest' });
  heading.focus();
}

for (const button of tabs) button.addEventListener('click', () => load(button));

// Menu entries like games.html#retroarch open that game straight away.
const routeEmbeds = { retroarch: 'retroarch', flash: 'ruffle', itch: 'itch-play' };
function openRouteEmbed() {
  const embedName = routeEmbeds[location.hash.slice(1)];
  const button = tabs.find(tab => tab.dataset.embed === embedName);
  if (button && activeButton !== button) load(button);
}
// A web game keeps running and playing sound while it is loaded, so leaving for another game closes it.
const webGameRoutes = ['web-tools', 'roblox', ...Object.keys(routeEmbeds)];
function followRoute() {
  if (activeButton && !webGameRoutes.includes(location.hash.slice(1))) unload(false);
  openRouteEmbed();
}
window.addEventListener('hashchange', followRoute);
openRouteEmbed();
close.addEventListener('click', () => unload(true));
