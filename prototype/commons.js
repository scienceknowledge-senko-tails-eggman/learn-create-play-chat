import { box, ball, cylinder, stage, THREE, textSprite } from './scene.js';
import { updatePresence } from './presence.js';
import { t } from './i18n.js';

const canvas = document.querySelector('#commons-canvas');
const status = document.querySelector('#commons-status');
const people = document.querySelector('#commons-people');
const remote = new Map();
const position = { x: 0, y: 0 };
const sections = [
  [-10, -10, '#8053d7', 'Arcade'],
  [10, -10, '#df8b43', 'Studio'],
  [-10, 10, '#4daad0', 'Study Space'],
  [10, 10, '#3aa487', 'Chat lounge'],
];
let view;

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
  for (const [x, y, color, name] of sections) {
    const sign = textSprite(t(name));
    sign.position.set(x, 7.1, y);
    const roof = cylinder(color, x, 4.4, y, 0, 3.4, 4.15);
    roof.rotation.y = Math.PI * 0.25;
    view.scene.add(box(color, x, 0.2, y, 7, 0.4, 7), box('#fff0da', x, 2, y, 5.7, 3.6, 5.7), roof, sign);
  }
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
  self.position.set(position.x, 0, position.y);
  self.rotation.y = Math.atan2(dx, dy);
  view.focus(position.x * 0.54, 0, position.y * 0.54);
  view.render();
}
for (const button of document.querySelectorAll('[data-walk]')) {
  button.addEventListener('click', () => walk(...button.dataset.walk.split(',').map(Number)));
}
document.querySelector('#commons-movement').addEventListener('keydown', (event) => {
  const move = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    a: [-1, 0],
    d: [1, 0],
    w: [0, -1],
    s: [0, 1],
  }[event.key];
  if (!move) return;
  event.preventDefault();
  walk(...move);
});
async function refresh() {
  if (document.hidden || !navigator.onLine) return;
  try {
    const result = await updatePresence(position);
    const nearby = result.people || [];
    const active = new Set(nearby.map((person) => person.handle));
    for (const [handle, token] of remote)
      if (!active.has(handle)) {
        disposeAvatar(token);
        remote.delete(handle);
      }
    people.replaceChildren(
      ...nearby.map((person) => {
        if (view) {
          let token = remote.get(person.handle);
          if (!token) {
            token = avatar('#8e6cde', person.handle, person.logo);
            remote.set(person.handle, token);
            view.scene.add(token);
          }
          token.position.set(person.x, 0, person.y);
        }
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.textContent = person.logo + ' @' + person.handle;
        link.href = './community.html#person=' + encodeURIComponent(person.handle);
        item.append(link);
        return item;
      }),
    );
    document.querySelector('#commons-empty').hidden = nearby.length > 0;
    view?.render();
  } catch {
    /* The local Commons stays available if the connection drops. */
  }
}
void refresh();
setInterval(() => void refresh(), 3200);
