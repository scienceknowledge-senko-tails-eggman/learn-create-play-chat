/*
 * Home Pillar — World map
 * What it does: Runs the playable island map at the top of the home page: walking, stars and the "Go in" button.
 * Branch: main (Home pillar)
 * Connects to: ./index.html, ./map-world.js, ../shared/living-background.js, ../shared/game-sounds.js
 */
import { playSound } from './game-sounds.js';
import { t } from './i18n.js';
import { mapWorld } from './map-world.js';

const PLACES = {
  learn: { name: 'Learn', href: './sessions.html' },
  create: { name: 'Create', href: './media.html' },
  play: { name: 'Play', href: './games.html' },
  chat: { name: 'Chat', href: './community.html' },
};
const KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],
};
// A finger or mouse that moved further than this was dragging or scrolling, not tapping.
const TAP_REACH = 10;
const SHORT_WALK_MS = 450;

const map = document.getElementById('world-map');
const field = document.getElementById('world-map-field');
const enter = document.getElementById('world-map-enter');
const stars = document.getElementById('world-map-stars');
const pad = document.getElementById('world-map-pad');
const news = document.getElementById('world-map-news');

function reachIsland(id) {
  const place = PLACES[id];
  map.dataset.at = id;
  enter.hidden = !place;
  if (!place) return;
  enter.href = place.href;
  enter.textContent = t('Go in: {place}', { place: t(place.name) });
  news.textContent = t('You are at {place}.', { place: t(place.name) });
  playSound('arrive');
}

function findStar(found, total) {
  stars.textContent = `★ ${found}/${total}`;
  stars.setAttribute('aria-label', t('Stars found: {found} of {total}', { found, total }));
  const all = found === total;
  playSound(all ? 'win' : 'star');
  if (all) news.textContent = t('You found every star!');
}

export function makeMap(renderer) {
  const names = Object.fromEntries(Object.entries(PLACES).map(([id, place]) => [id, t(place.name)]));
  return mapWorld(renderer, { names, onIsland: reachIsland, onStar: findStar, onStep: () => playSound('step') });
}

let listening = false;
let live;

/* The camera drifts after the player. Narrow screens cannot show every island, so there it stays closer. */
export function followPlayer() {
  if (!live) return;
  const { player, camera } = live.world;
  const share = innerWidth < innerHeight ? 0.85 : 0.22;
  live.orbit.move({ target: [player.x * share, camera.target[1], camera.target[2] + player.z * share * 0.6] });
}

export function connectMap(view) {
  live = view;
  map.dataset.ready = '';
  field.tabIndex = 0;
  if (listening) return;
  listening = true;

  const held = new Set();
  const steer = () => {
    let x = 0;
    let z = 0;
    for (const code of held) {
      x += KEYS[code][0];
      z += KEYS[code][1];
    }
    live.world.steer(x, z);
  };
  const letGo = () => {
    held.clear();
    steer();
  };

  field.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Enter' && !enter.hidden) {
      event.preventDefault();
      enter.click();
    }
    if (!KEYS[event.code]) return;
    event.preventDefault();
    held.add(event.code);
    steer();
  });
  field.addEventListener('keyup', (event) => {
    if (held.delete(event.code)) steer();
  });
  field.addEventListener('blur', letGo);
  addEventListener('blur', letGo);

  let pressed;
  field.addEventListener('pointerdown', (event) => { pressed = { x: event.clientX, y: event.clientY }; });
  field.addEventListener('pointerup', (event) => {
    if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > TAP_REACH) return;
    pressed = undefined;
    const island = live.pickAt(event.clientX, event.clientY);
    const spot = live.world.groundUnder(live.rayAt(event.clientX, event.clientY));
    // Tapping a tall building means "go to that island", even though the ground behind it is water.
    if (island && island !== map.dataset.at) live.world.walkToIsland(island);
    else if (spot) live.world.walkTo(spot);
    playSound('press');
  });

  for (const button of pad.querySelectorAll('button')) {
    const code = button.dataset.way;
    const hold = (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.add(code);
      steer();
    };
    const free = () => {
      held.delete(code);
      steer();
    };
    button.addEventListener('pointerdown', hold);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, free);
    // A keyboard or switch press has no "hold", so it walks for a short moment.
    button.addEventListener('click', (event) => {
      if (event.detail !== 0) return;
      held.add(code);
      steer();
      setTimeout(free, SHORT_WALK_MS);
    });
  }
}
