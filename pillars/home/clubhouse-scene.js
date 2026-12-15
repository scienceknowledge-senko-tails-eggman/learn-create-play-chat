/*
 * Home Pillar — Interactive Clubhouse Preview
 * What it does: Runs the optional 3D clubhouse view on the homepage and
 * links each room signpost directly to its pillar page.
 * Branch: main (Home pillar)
 * Connects to: ./index.html, ./scene.js, ./i18n.js
 */

import { t } from './i18n.js';

const control = document.getElementById('clubhouse-mode');
const rotate = document.getElementById('clubhouse-turn');
const mount = document.getElementById('clubhouse-scene');
const art = document.getElementById('hero-image');
const status = document.getElementById('clubhouse-status');
const roomLinks = [...document.querySelectorAll('[data-destination]')];
let viewer;
let animation = 0;

function populate(world, { THREE, ball, box, beam, cylinder }) {
  function group(...parts) {
    return new THREE.Group().add(...parts);
  }
  const ink = '#26264b';
  const butter = '#ffcf70';
  const violet = '#7355cb';
  const peach = '#ff977d';
  const mint = '#67c6a2';
  const cream = '#fff3d8';

  const learn = group(
    box(violet, 0, 0.2, 0, 2.5, 0.4, 2.3),
    box(cream, 0, 1.02, -0.28, 1.48, 0.12, 0.99),
    box(ink, 0, 0.72, -0.28, 1.32, 0.59, 0.73),
    box(butter, 0, 1.34, -0.31, 0.78, 0.51, 0.53),
    box(ink, 0, 1.41, -0.02, 0.64, 0.21, 0.06),
    ball(mint, -0.15, 1.41, 0.019, 0.052), ball(mint, 0.15, 1.41, 0.019, 0.052),
    beam(ink, [0, 1.52, -0.31], [0, 1.85, -0.31], 0.045), ball(peach, 0, 1.85, -0.31, 0.09),
    box(cream, -0.58, 0.55, 0.56, 0.55, 0.28, 0.57), box(peach, -0.57, 0.71, 0.56, 0.61, 0.09, 0.61),
    cylinder(mint, 0.72, 0.54, 0.53, 0.24, 0.26),
  );
  const create = group(
    box(peach, 0, 0.2, 0, 2.5, 0.4, 2.3),
    box(ink, 0, 0.9, 0, 1.89, 0.18, 1.25),
    ...[-0.77, 0.77].flatMap(x => [-0.46, 0.46].map(z => box(cream, x, 0.64, z, 0.13, 0.49, 0.13))),
    ...[0, 1, 2, 3].map(i => box([butter, mint, violet, peach][i], -0.56 + 0.37 * i, 1.01, 0.11, 0.29, 0.085, 0.34)),
    cylinder('#3d3971', -0.32, 1.02, -0.36, 0.4, 0.08), cylinder(butter, -0.32, 1.08, -0.36, 0.13, 0.045),
    box(violet, 0.51, 1.32, -0.45, 0.67, 0.62, 0.3),
    cylinder(ink, 0.51, 1.39, -0.26, 0.21, 0.04).rotateX(Math.PI / 2),
    cylinder(cream, 0.51, 1.39, -0.22, 0.09, 0.04).rotateX(Math.PI / 2),
  );
  const play = group(
    box(mint, 0, 0.2, 0, 2.5, 0.4, 2.3),
    box(violet, 0, 1.13, -0.16, 1.29, 1.49, 0.78),
    box('#3a2b65', 0, 1.45, 0.24, 1.08, 0.68, 0.1),
    box(butter, 0, 1.87, 0.02, 1.43, 0.21, 0.89),
    box(peach, 0, 0.98, 0.32, 1.34, 0.15, 0.54),
    ...[-1, 0, 1].map(i => box(mint, i * 0.2, 1.46 - Math.abs(i) * 0.13, 0.301, 0.16, 0.15, 0.04)),
    beam(ink, [-0.31, 1.0, 0.49], [-0.31, 1.24, 0.49], 0.06), ball(butter, -0.31, 1.26, 0.49, 0.1),
    ...[0.16, 0.42].map(x => cylinder(cream, x, 1.09, 0.5, 0.071, 0.08)),
  );
  const meet = group(
    box(butter, 0, 0.2, 0, 2.5, 0.4, 2.3),
    cylinder(cream, 0, 0.95, 0, 0.62, 0.13), cylinder('#ba6a43', 0, 0.66, 0, 0.13, 0.52),
    ...[-0.78, 0.78].flatMap((x, i) => [
      cylinder(i ? violet : peach, x, 0.49, 0.15, 0.24, 0.17),
      cylinder(i ? '#9267ce' : '#e17265', x, 0.81, 0.15, 0.18, 0.55),
      ball(i ? '#8b4d3d' : '#db9667', x, 1.2, 0.15, 0.24),
      ball(ink, x, 1.28, 0.12, 0.21),
    ]),
    cylinder(mint, -0.21, 1.07, 0.09, 0.09, 0.14), cylinder(peach, 0.2, 1.07, 0, 0.09, 0.14),
  );
  const rooms = [learn, create, play, meet];
  rooms.forEach((room, i) => {
    room.position.set(i % 2 ? 1.49 : -1.49, 0, i < 2 ? -1.34 : 1.34);
    room.userData.destination = roomLinks[i].href;
  });
  world.scene.add(
    box('#5d48a0', 0, -0.62, 0, 6.45, 0.49, 5.85),
    box('#2b2754', 0, -0.34, 0, 6.1, 0.25, 5.52),
    box(cream, 0, -0.13, 0, 5.95, 0.25, 5.35),
    ...rooms,
  );
  for (const [x, z] of [[-2.84,-2.56], [2.84,-2.56], [-2.84,2.56], [2.84,2.56]]) {
    world.scene.add(cylinder('#855230', x, 0.17, z, 0.105, 0.35),
      ball('#389377', x, 0.55, z, 0.28), ball('#7bc859', x + 0.12, 0.69, z, 0.2));
  }
  return rooms;
}

function showPoster() {
  cancelAnimationFrame(animation);
  animation = 0;
  viewer?.destroy();
  viewer = undefined;
  mount.hidden = rotate.hidden = true;
  art.hidden = false;
  control.setAttribute('aria-expanded', 'false');
  control.textContent = t('Explore in 3D');
  status.textContent = '';
}

control.parentElement.hidden = false;
control.addEventListener('click', async () => {
  if (viewer) {
    showPoster();
    return;
  }
  control.disabled = true;
  status.textContent = t('Loading the 3D clubhouse…');
  try {
    const geometry = await import('./scene.js');
    mount.hidden = false;
    const world = geometry.stage(mount, { background:'#f9cc87', size:12.8, angle:0.57, pitch:0.77, target:[0, 0.45, 0] });
    viewer = world;
    const rooms = populate(world, geometry);
    geometry.linkModels(world, rooms);
    rotate.hidden = false;
    art.hidden = true;
    control.setAttribute('aria-expanded', 'true');
    control.textContent = t('Show illustration');
    status.textContent = t('Drag to rotate. Select a room to open it.');
    world.render();
  } catch {
    showPoster();
    status.textContent = t('3D graphics are unavailable. Use the room links below.');
  } finally { control.disabled = false; }
});

rotate.addEventListener('click', () => {
  if (!viewer) return;
  cancelAnimationFrame(animation);
  if (document.documentElement.hasAttribute('data-reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    viewer.turn(Math.PI / 4);
    return;
  }
  const start = performance.now();
  let previous = 0;
  function step(now) {
    const progress = Math.min(1, (now - start) / 420);
    const eased = 1 - (1 - progress) ** 3;
    viewer.turn((eased - previous) * Math.PI / 4);
    previous = eased;
    if (progress < 1) animation = requestAnimationFrame(step);
  }
  animation = requestAnimationFrame(step);
});
