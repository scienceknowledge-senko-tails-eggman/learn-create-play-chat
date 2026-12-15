/*
 * Chat Pillar — 3D Commons Hangout
 * What it does: Renders the shared 3D meeting space where online visitors
 * appear as avatars with device badges and live presence.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./scene.js, ./presence.js, ./device-badge.js
 */

import { box, ball, cylinder, linkModels, stage, THREE, textSprite } from './scene.js';
import { updatePresence } from './presence.js';
import { createDeviceBadge, describeDevice } from './device-badge.js';
import { t } from './i18n.js';

const canvas = document.querySelector('#commons-canvas');
const status = document.querySelector('#commons-status');
const people = document.querySelector('#commons-people');
const remote = new Map();
const position = { x: 0, y: 0 };
const sections = [
  [-10, -10, '#8053d7', 'Arcade', './games.html'],
  [10, -10, '#df8b43', 'Studio', './media.html'],
  [-10, 10, '#4daad0', 'Study Space', './study.html'],
  [10, 10, '#3aa487', 'Chat lounge', './community.html'],
];
let view;
let walking = 0;

function building([x, z, color, name, destination], index) {
  const sign = textSprite(t(name));
  sign.position.y = 6.45;
  const pavilion = new THREE.Group();
  pavilion.position.set(x, 0, z);
  pavilion.userData.destination = destination;
  pavilion.add(box(color, 0, 0.2, 0, 7, 0.4, 7), sign);
  if (index === 3) {
    pavilion.add(cylinder(color, 0, 4.5, 0, 3, .6), cylinder('#fff0da', 0, 1.2, 0, 1.1, .24));
    for (const [a, b] of [[-2,-2], [2,-2], [-2,2], [2,2]]) {
      pavilion.add(cylinder('#fff0da', a, 2.3, b, .23, 4), ball('#bdf3cf', a, 4.84, b, .32));
    }
    return pavilion;
  }
  pavilion.add(box('#fff0da', 0, 2, 0, 5.65, 3.6, 5.65));
  if (index === 0) {
    pavilion.add(box(color, 0, 4.18, 0, 6.25, .89, 6.25), box('#291b48', 0, 2.5, 2.9, 4.1, 1.55, .2));
    for (const a of [-1.1,0,1.1]) pavilion.add(box('#c7f7bf', a, 2.5 + Math.abs(a) * .45, 3.04, .7, .66, .12));
  } else if (index === 1) {
    for (const a of [-1.92,0,1.92]) pavilion.add(box(color, a, 4.15, 0, 1.7, 1.25, 6).rotateZ(.2));
    pavilion.add(box('#6e437f', 0, 2.45, 2.88, 3.4, 1.28, .2));
  } else {
    pavilion.add(box(color, 0, 4.16, 0, 6.25, .55, 6.25), box('#54809a', 0, 2.2, 2.89, 3.9, 2.14, .15));
    for (const a of [-1.65,-.55,.55,1.65]) pavilion.add(box('#fff0da', a, 2.1, 3.03, .19, 2.37, .14));
  }
  return pavilion;
}

function avatar(color, name, logo = '') {
  const player = new THREE.Group();
  player.add(
    cylinder(color, 0, 1.25, 0, 0.62, 1.5),
    ball('#ffc890', 0, 2.42, 0, 0.51),
    box('#392957', -0.32, 0.29, 0, 0.42, 0.5, 0.78),
    box('#392957', 0.32, 0.29, 0, 0.42, 0.5, 0.78),
  );
  const label = textSprite((logo ? logo + ' ' : '') + name);
  label.position.y = 3.65;
  player.add(label);
  return player;
}
function disposeAvatar(player) {
  player.removeFromParent();
  player.traverse((item) => {
    item.geometry?.dispose();
    if (item.isSprite) {
      item.material.map?.dispose();
      item.material.dispose();
    }
  });
}
const self = avatar('#f4a34d', t('You'));
try {
  view = stage(canvas, { size: 31, target: [0, 0, 0], angle: 0, pitch: 1.1 });
  view.scene.add(self, box('#dcd0f6', 0, -0.28, 0, 48, 0.5, 48));
  for (let i = -22; i <= 22; i += 4) {
    view.scene.add(box('#ece5fc', i, 0.02, 0, 3.85, 0.08, 3.85), box('#ece5fc', 0, 0.021, i, 3.85, 0.08, 3.85));
  }
  const buildings = sections.map((section, index) => building(section, index));
  view.scene.add(...buildings);
  linkModels(view, buildings);
  for (const x of [-19, -5, 5, 19])
    for (const z of [-19, -4, 4, 19]) {
      view.scene.add(cylinder('#996540', x, 0.65, z, 0.23, 1.25), ball('#7bbd8d', x, 2.2, z, 1.05));
    }
  view.render();
} catch {
  status.textContent = t('3D graphics are unavailable here. You can use the clubhouse links.');
}

function walk(dx, dy) {
  if (!view) return;
  position.x = Math.max(-23, Math.min(23, position.x + dx));
  position.y = Math.max(-23, Math.min(23, position.y + dy));
  self.rotation.y = Math.atan2(dx, dy);
  cancelAnimationFrame(walking);
  const fromX = self.position.x;
  const fromY = self.position.z;
  const reduced = document.documentElement.hasAttribute('data-reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = performance.now();
  function step(now) {
    const progress = reduced ? 1 : Math.min(1, (now - start) / 175);
    const x = THREE.MathUtils.lerp(fromX, position.x, progress);
    const y = THREE.MathUtils.lerp(fromY, position.y, progress);
    self.position.set(x, Math.sin(progress * Math.PI) * .22, y);
    view.focus(x * 0.54, 0, y * 0.54);
    view.render();
    if (progress < 1) walking = requestAnimationFrame(step);
  }
  if (reduced) step(start);
  else walking = requestAnimationFrame(step);
}
let walkSyncTimer = null;
function scheduleWalkSync() {
  clearTimeout(walkSyncTimer);
  walkSyncTimer = setTimeout(() => void refresh(), 500);
}
for (const button of document.querySelectorAll('[data-walk]')) {
  button.addEventListener('click', () => {
    walk(...button.dataset.walk.split(',').map(Number));
    scheduleWalkSync();
  });
}
const toggleWorldButton = document.querySelector('#toggle-commons-world');
const worldSection = document.querySelector('#community-world-section');

if (toggleWorldButton && worldSection) {
  toggleWorldButton.addEventListener('click', () => {
    const nextHidden = !worldSection.hidden;
    worldSection.hidden = nextHidden;
    toggleWorldButton.setAttribute('aria-expanded', String(!nextHidden));
    toggleWorldButton.textContent = t(nextHidden ? 'Show 3D World' : 'Hide 3D World');
    if (!nextHidden) view?.render();
  });
}

function handleMoveKey(event) {
  if (worldSection?.hidden) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT' || document.activeElement?.isContentEditable) {
    return;
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const move = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    a: [-1, 0],
    d: [1, 0],
    w: [0, -1],
    s: [0, 1],
  }[key];
  if (!move) return;
  event.preventDefault();
  walk(...move);
  scheduleWalkSync();
}
window.addEventListener('keydown', handleMoveKey);
async function refresh() {
  if (document.hidden || !navigator.onLine || worldSection?.hidden) return;
  try {
    const result = await updatePresence({ section: 'commons', ...position });
    const nearby = result.people || [];
    const active = new Set(nearby.map((person) => person.id || person.handle));
    for (const [key, token] of remote)
      if (!active.has(key)) {
        disposeAvatar(token);
        remote.delete(key);
      }
    people.replaceChildren(
      ...nearby.map((person) => {
        const key = person.id || person.handle;
        const display = person.handle ? '@' + person.handle : (person.name || t('Guest'));
        const deviceSummary = describeDevice(person.device);
        const spriteLabel = deviceSummary ? `${display} [${deviceSummary.split(' · ')[0]}]` : display;
        if (view) {
          let token = remote.get(key);
          if (!token) {
            token = avatar(person.isGuest ? '#5aa9d6' : '#8e6cde', spriteLabel, person.logo);
            remote.set(key, token);
            view.scene.add(token);
          }
          token.position.set(person.x, 0, person.y);
        }
        const item = document.createElement('li');
        if (person.handle) {
          const link = document.createElement('a');
          link.textContent = person.logo + ' @' + person.handle;
          link.href = './community.html#person=' + encodeURIComponent(person.handle);
          item.append(link);
        } else {
          const span = document.createElement('span');
          span.textContent = `${person.logo || '👤'} ${person.name || t('Guest')}`;
          item.append(span);
        }
        const badge = createDeviceBadge(person.device);
        if (badge) item.append(' ', badge);
        return item;
      }),
    );
    document.querySelector('#commons-empty').hidden = nearby.length > 0;
    view?.render();
  } catch {
    /* The local Commons stays available if the connection drops. */
  }
}
// When embedded inside Community, wait briefly so room bootstrap completes first and shares the session cache.
if (worldSection) {
  setTimeout(() => void refresh(), 1500);
} else {
  void refresh();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refresh();
});
setInterval(() => {
  if (!document.hidden) void refresh();
}, 15000);
