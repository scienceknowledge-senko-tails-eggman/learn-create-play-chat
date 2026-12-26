/*
 * Chat Pillar — 3D Commons Roaming World
 * What it does: Renders a living, interactive 3D world with 4 themed zones,
 * selectable visual art styles (Real, Retro, Pixel, Twilight), smooth WASD +
 * jump + click-to-walk roaming, collectible stars, and live online visitors.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./scene.js, ./presence.js, ./device-badge.js
 */
import {
  ball,
  box,
  cone,
  crystal,
  cylinder,
  glowBall,
  ring,
  shinyBox,
  stage,
  tagInteractive,
  texturedBox,
  textSprite,
  THREE,
} from './scene.js';
import { peopleCanSeeThis, whenShownChanges } from './pane.js';
import { updatePresence } from './presence.js';
import { openAddress } from './space.js';
import { createDeviceBadge, describeDevice } from './device-badge.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const ART_KEY = 'lcpc:commons-art';
const WORLD_STYLES = {
  real: {
    label: 'Real 3D',
    artStyle: 'real',
    sky: '#cfe7ff',
    rim: '#ffe29c',
    fog: 0.0085,
    groundTex: 'paper',
    groundA: '#78be74',
    groundB: '#66aa62',
    pathA: '#ece3d5',
    pathB: '#d1c4b0',
    treeLeaf: '#3f9656',
    treeTop: '#5fc275',
  },
  retro: {
    label: 'Retro Arcade',
    artStyle: 'retro',
    sky: '#1d1238',
    rim: '#ff66b2',
    fog: 0.013,
    groundTex: 'retroGrid',
    groundA: '#1d1438',
    groundB: '#ff52a8',
    pathA: '#2e1d5c',
    pathB: '#49f2ff',
    treeLeaf: '#9e47ff',
    treeTop: '#49f2ff',
  },
  pixel: {
    label: 'Pixel Voxel',
    artStyle: 'pixel',
    sky: '#9cd8ff',
    rim: '#fff08a',
    fog: 0.006,
    groundTex: 'pixel',
    groundA: '#64b85c',
    groundB: '#52a14b',
    pathA: '#e3d5b8',
    pathB: '#cbb894',
    treeLeaf: '#3b8c42',
    treeTop: '#58b85b',
  },
  twilight: {
    label: 'Twilight Cozy',
    artStyle: 'painterly',
    sky: '#2b244d',
    rim: '#ffb870',
    fog: 0.014,
    groundTex: 'marble',
    groundA: '#3b5761',
    groundB: '#2f4652',
    pathA: '#d9c5a9',
    pathB: '#b89f7d',
    treeLeaf: '#2c6b64',
    treeTop: '#4c9c8c',
  },
};

const SECTIONS = [
  { x: -11, z: -11, color: '#7c52e8', name: 'Arcade', destination: './games.html', kind: 'arcade' },
  { x: 11, z: -11, color: '#e6883e', name: 'Studio', destination: './media.html', kind: 'studio' },
  { x: -11, z: 11, color: '#3b9fd1', name: 'Study Space', destination: './study.html', kind: 'study' },
  { x: 11, z: 11, color: '#2ea885', name: 'Chat lounge', destination: './community.html', kind: 'lounge' },
];

const STAR_SPOTS = [
  [-6, -6], [6, -6], [-6, 6], [6, 6],
  [-16, 0], [16, 0], [0, -16], [0, 16],
];

const canvas = document.querySelector('#commons-canvas');
const status = document.querySelector('#commons-status');
const people = document.querySelector('#commons-people');
const toggleWorldButton = document.querySelector('#toggle-commons-world');
const worldSection = document.querySelector('#community-world-section');

const remote = new Map();
const position = { x: 0, y: 5.5 };
const keysHeld = new Set();
const collectedStars = new Set();
// 60 pictures a second is smooth. Faster screens would only use more battery. 3 ms allows for uneven screens.
const SHORTEST_FRAME_MS = 1000 / 60 - 3;
let walkTarget = null;
let jumpVelocity = 0;
let avatarY = 0;
let activeStyle = (() => {
  try {
    const saved = localStorage.getItem(ART_KEY);
    return Object.hasOwn(WORLD_STYLES, saved) ? saved : 'real';
  } catch {
    return 'real';
  }
})();

let view = null;
let worldRefs = null;
let clock = 0;
let lastFrameTime = performance.now();
let syncTimer = null;

function group(...items) {
  const root = new THREE.Group();
  root.add(...items);
  return root;
}


function makeAvatar(color, name, logo = '', pixelMode = false) {
  const player = new THREE.Group();
  const body = pixelMode
    ? shinyBox(color, 0, 1.25, 0, 1.0, 1.35, 0.72, 0.12)
    : cylinder(color, 0, 1.25, 0, 0.56, 1.38);
  const head = pixelMode
    ? box('#ffcb94', 0, 2.34, 0, 0.84, 0.84, 0.84)
    : ball('#ffcb94', 0, 2.38, 0, 0.48);
  const eyeL = box('#231a3d', -0.17, 2.42, 0.42, 0.1, 0.12, 0.08);
  const eyeR = box('#231a3d', 0.17, 2.42, 0.42, 0.1, 0.12, 0.08);
  const legL = box('#2c214a', -0.28, 0.34, 0, 0.34, 0.62, 0.48);
  const legR = box('#2c214a', 0.28, 0.34, 0, 0.34, 0.62, 0.48);
  const shadow = cylinder('#1c1c2e', 0, 0.04, 0, 0.65, 0.03);
  const label = textSprite((logo ? `${logo} ` : '') + name);
  label.position.y = 3.55;
  player.add(shadow, body, head, eyeL, eyeR, legL, legR, label);
  player.userData.legs = [legL, legR];
  player.userData.targetPos = new THREE.Vector3(0, 0, 0);
  return player;
}

function disposeAvatar(player) {
  player.removeFromParent();
  player.traverse((item) => {
    item.geometry?.dispose();
    if (item.isSprite) {
      item.material.map?.dispose();
      item.material.dispose();
    } else if (item.userData?.ownMaterial) {
      item.material?.dispose();
    }
  });
}

function makeBuilding(spec, styleConfig) {
  const { x, z, color, name, destination, kind } = spec;
  const pavilion = new THREE.Group();
  pavilion.position.set(x, 0, z);
  pavilion.userData.destination = destination;
  tagInteractive(pavilion, `enter:${destination}`, `Click to open ${name}`);

  const base = shinyBox(color, 0, 0.24, 0, 7.6, 0.48, 7.6, 0.16);
  const portalPad = ring(color, 0, 0.08, 4.7, 1.15, 0.08);
  portalPad.rotation.x = Math.PI / 2;
  const sign = textSprite(t(name));
  sign.position.y = 6.95;
  pavilion.add(base, portalPad, sign);

  let spinner = null;
  if (kind === 'arcade') {
    pavilion.add(
      box('#fff4e4', 0, 2.2, 0, 5.8, 3.8, 5.8),
      shinyBox(color, 0, 4.45, 0, 6.4, 0.9, 6.4, 0.28),
      shinyBox('#1d1538', 0, 2.4, 2.95, 4.2, 1.7, 0.2, 0.2),
      ...[-1.15, 0, 1.15].map((lampX, i) => shinyBox(['#58f2b8', '#ffcf54', '#ff6495'][i], lampX, 2.4 + (i === 1 ? 0.32 : 0), 3.12, 0.72, 0.72, 0.14, 0.7)),
    );
    spinner = crystal('#58f2b8', 0, 5.65, 0, 0.65, 0.95);
    pavilion.add(spinner);
  } else if (kind === 'studio') {
    pavilion.add(
      box('#fff4e4', 0, 2.15, 0, 5.8, 3.7, 5.8),
      ...[-1.95, 0, 1.95].map((sailX) => shinyBox(color, sailX, 4.35, 0, 1.75, 1.2, 6.1, 0.18).rotateZ(0.22)),
      shinyBox('#3f2957', 0, 2.35, 2.94, 3.8, 1.5, 0.18, 0.2),
    );
    spinner = group(
      crystal('#ff6495', -0.9, 5.5, 0, 0.42, 0.85),
      crystal('#ffd452', 0, 5.85, 0, 0.48, 0.85),
      crystal('#45c7ff', 0.9, 5.5, 0, 0.42, 0.85),
    );
    pavilion.add(spinner);
  } else if (kind === 'study') {
    pavilion.add(
      box('#fff4e4', 0, 2.15, 0, 5.8, 3.7, 5.8),
      cylinder(color, 0, 4.3, 0, 2.8, 0.75),
      ball('#5bbce6', 0, 4.7, 0, 2.15),
      box('#447294', 0, 2.15, 2.94, 3.9, 2.2, 0.16),
    );
    spinner = ring('#ffd452', 0, 5.1, 0, 2.75, 0.08);
    spinner.rotation.x = 0.45;
    pavilion.add(spinner);
  } else {
    // Cozy campfire lounge pavilion
    const fire = glowBall('#ff9138', 0, 0.95, 0, 0.52, 1.15);
    pavilion.add(
      cylinder(color, 0, 4.65, 0, 3.3, 0.6),
      cylinder('#5c4230', 0, 0.55, 0, 1.25, 0.22),
      fire,
    );
    for (const [cornerX, cornerZ] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
      pavilion.add(cylinder('#fff0da', cornerX, 2.4, cornerZ, 0.22, 4.2), glowBall('#b5f7d2', cornerX, 4.95, cornerZ, 0.34, 0.85));
    }
    spinner = fire;
  }

  return { pavilion, spinner, portalPad, spec };
}

function makeTree(x, z, styleConfig) {
  const isPixel = styleConfig.artStyle === 'pixel';
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  if (isPixel) {
    tree.add(
      box('#8a5733', 0, 0.9, 0, 0.55, 1.8, 0.55),
      box(styleConfig.treeLeaf, 0, 2.2, 0, 2.1, 1.1, 2.1),
      box(styleConfig.treeTop, 0, 3.15, 0, 1.35, 0.9, 1.35),
    );
  } else {
    tree.add(
      cylinder('#8a5733', 0, 0.85, 0, 0.24, 1.7),
      cone(styleConfig.treeLeaf, 0, 2.15, 0, 1.35, 1.85, 12),
      cone(styleConfig.treeTop, 0, 3.15, 0, 0.95, 1.45, 12),
    );
  }
  return tree;
}

function makeFountain(styleConfig) {
  const root = new THREE.Group();
  const basin = cylinder('#e8effa', 0, 0.28, 0, 2.6, 0.56);
  const water = cylinder('#47c2ff', 0, 0.45, 0, 2.25, 0.24);
  const spire = cylinder('#d8e2f2', 0, 1.25, 0, 0.45, 1.5);
  const core = crystal('#58f2ff', 0, 2.45, 0, 0.42, 1.0);
  const ripple = ring('#78e8ff', 0, 0.62, 0, 1.55, 0.055);
  ripple.rotation.x = Math.PI / 2;
  const droplets = Array.from({ length: 6 }, (_, i) => glowBall('#a6f2ff', 0, 1.8, 0, 0.13, 0.8));
  root.add(basin, water, spire, core, ripple, ...droplets);
  return { root, core, ripple, droplets };
}

function buildWorld(styleKey) {
  const config = WORLD_STYLES[styleKey] || WORLD_STYLES.real;
  if (view) view.destroy();
  remote.clear();

  view = stage(canvas, {
    size: 29,
    target: [position.x * 0.55, 1.2, position.y * 0.55],
    angle: 0.28,
    pitch: 0.78,
    background: config.sky,
    rimColor: config.rim,
    fogDensity: config.fog,
    artStyle: config.artStyle,
  });

  const ground = tagInteractive(
    texturedBox(config.groundTex, config.groundA, config.groundB, 0, -0.3, 0, 50, 0.6, 50, { repeat: 8 }),
    'walk-ground',
    'Click ground to walk here',
  );
  const roadEW = texturedBox(config.groundTex, config.pathA, config.pathB, 0, 0.02, 0, 44, 0.08, 3.6, { repeat: 6 });
  const roadNS = texturedBox(config.groundTex, config.pathA, config.pathB, 0, 0.025, 0, 3.6, 0.08, 44, { repeat: 6 });
  view.scene.add(ground, roadEW, roadNS);

  // Glowing ground target ring for click-to-walk
  const targetRing = ring('#ffd452', 0, 0.1, 0, 0.9, 0.07);
  targetRing.rotation.x = Math.PI / 2;
  targetRing.visible = false;
  view.scene.add(targetRing);

  const fountain = makeFountain(config);
  view.scene.add(fountain.root);

  const buildings = SECTIONS.map((spec) => makeBuilding(spec, config));
  view.scene.add(...buildings.map((building) => building.pavilion));

  const trees = [];
  for (const treeX of [-19, -5.5, 5.5, 19]) {
    for (const treeZ of [-19, -5.5, 5.5, 19]) {
      if (Math.abs(treeX) < 7 && Math.abs(treeZ) < 7) continue;
      const tree = makeTree(treeX, treeZ, config);
      trees.push({ tree, phase: treeX * 0.3 + treeZ * 0.5 });
      view.scene.add(tree);
    }
  }

  // Warm lamp posts along paths
  for (const [lampX, lampZ] of [[-4, -14], [4, -14], [-4, 14], [4, 14], [-14, -4], [14, -4], [-14, 4], [14, 4]]) {
    view.scene.add(
      cylinder('#3b3752', lampX, 1.35, lampZ, 0.1, 2.7),
      glowBall('#ffd87a', lampX, 2.8, lampZ, 0.28, 1.05),
    );
  }

  // Floating clouds overhead
  const clouds = Array.from({ length: 5 }, (_, i) => {
    const cloud = group(
      box('#ffffff', 0, 0, 0, 3.4, 0.9, 1.8),
      box('#ffffff', -1.2, 0.35, 0.2, 1.8, 0.75, 1.3),
      box('#ffffff', 1.1, 0.28, -0.1, 1.6, 0.7, 1.2),
    );
    cloud.position.set(-18 + i * 9, 12.5 + (i % 2) * 1.4, -14 + (i % 3) * 12);
    view.scene.add(cloud);
    return cloud;
  });

  // Floating ambient fireflies
  const fireflies = Array.from({ length: 14 }, (_, i) => {
    const fly = glowBall(config.rim, 0, 2, 0, 0.11, 1.0);
    view.scene.add(fly);
    return { fly, angle: i * 1.3, radius: 5 + (i % 5) * 3.4, y: 1.4 + (i % 4) * 0.7 };
  });

  // Collectible exploration stars
  const stars = STAR_SPOTS.map(([starX, starZ], i) => {
    const star = crystal('#ffd94a', starX, 1.35, starZ, 0.42, 1.05);
    star.visible = !collectedStars.has(i);
    view.scene.add(star);
    return { star, x: starX, z: starZ, index: i };
  });

  const selfAvatar = makeAvatar('#f4a34d', t('You'), '', config.artStyle === 'pixel');
  selfAvatar.position.set(position.x, 0, position.y);
  view.scene.add(selfAvatar);

  worldRefs = { cfg: config, selfAvatar, fountain, buildings, trees, clouds, fireflies, stars, targetRing, ground };
  canvas.dataset.artStyle = config.artStyle;
  view.render();
  pictureIsOld = true;
}

function mountWorldHud() {
  const parent = canvas?.parentElement;
  if (!canvas || !parent) return null;
  let bar = document.querySelector('#commons-hud-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'commons-hud-bar';
    bar.className = 'commons-hud-bar';
    canvas.insertAdjacentElement('beforebegin', bar);
  }
  bar.replaceChildren();

  const styleGroup = document.createElement('div');
  styleGroup.className = 'commons-style-picker';
  styleGroup.setAttribute('role', 'group');
  styleGroup.setAttribute('aria-label', t('World art style'));

  const styleButtons = [];
  for (const [key, style] of Object.entries(WORLD_STYLES)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'commons-style-btn';
    button.textContent = t(style.label);
    button.setAttribute('aria-pressed', String(activeStyle === key));
    button.addEventListener('click', () => {
      activeStyle = key;
      try { localStorage.setItem(ART_KEY, key); } catch { /* ignore */ }
      for (const styleButton of styleButtons) styleButton.setAttribute('aria-pressed', String(styleButton === button));
      buildWorld(activeStyle);
      void refresh();
    });
    styleButtons.push(button);
    styleGroup.append(button);
  }

  const infoGroup = document.createElement('div');
  infoGroup.className = 'commons-hud-stats';
  const starBadge = document.createElement('span');
  starBadge.className = 'commons-star-badge';
  starBadge.textContent = `★ ${collectedStars.size}/${STAR_SPOTS.length}`;
  const hintText = document.createElement('span');
  hintText.className = 'commons-hint-text';
  hintText.textContent = t('WASD / Click ground to walk · Space to jump · Click buildings to enter');
  infoGroup.append(starBadge, hintText);

  bar.append(styleGroup, infoGroup);
  return { starBadge, hintText };
}

const hudNodes = canvas ? mountWorldHud() : null;

function startWorld() {
  try {
    buildWorld(activeStyle);
  } catch {
    if (status) status.textContent = t('3D graphics are unavailable here. You can use the clubhouse links.');
  }
}

if (canvas && !worldSection?.hidden) startWorld();

function scheduleWalkSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void refresh(), 600);
}

// Click-to-walk on ground OR click building to enter!
let pointerStart = null;
canvas?.addEventListener('pointerdown', (event) => {
  if (event.button === 0) pointerStart = [event.clientX, event.clientY];
});
canvas?.addEventListener('pointerup', (event) => {
  if (!pointerStart || event.button !== 0 || !view || !worldRefs) return;
  const distance = Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]);
  pointerStart = null;
  if (distance > 8) return;

  const buildingRoots = worldRefs.buildings.map((building) => building.pavilion);
  const bHit = view.pickHit(event.clientX, event.clientY, buildingRoots);
  if (bHit?.hitAction?.startsWith('enter:')) {
    openAddress(bHit.hitAction.slice(6));
    return;
  }

  const point = view.pickPoint(event.clientX, event.clientY, [worldRefs.ground]);
  if (point) {
    const targetX = THREE.MathUtils.clamp(point.x, -22, 22);
    const targetZ = THREE.MathUtils.clamp(point.z, -22, 22);
    walkTarget = { x: targetX, z: targetZ };
    worldRefs.targetRing.position.set(targetX, 0.1, targetZ);
    worldRefs.targetRing.visible = true;
    scheduleWalkSync();
  }
});

for (const button of document.querySelectorAll('[data-walk]')) {
  button.addEventListener('click', () => {
    const [stepX, stepY] = button.dataset.walk.split(',').map(Number);
    walkTarget = {
      x: THREE.MathUtils.clamp(position.x + stepX * 2.5, -22, 22),
      z: THREE.MathUtils.clamp(position.y + stepY * 2.5, -22, 22),
    };
    scheduleWalkSync();
  });
}

if (toggleWorldButton && worldSection) {
  toggleWorldButton.addEventListener('click', () => {
    const nextHidden = !worldSection.hidden;
    worldSection.hidden = nextHidden;
    toggleWorldButton.setAttribute('aria-expanded', String(!nextHidden));
    toggleWorldButton.textContent = t(nextHidden ? 'Show 3D World' : 'Hide 3D World');
    if (!nextHidden) {
      if (!view) startWorld();
      view?.render();
      void refresh();
    } else {
      // The player has left the 3D world, but is still here in the Room Hub.
      updatePresence().catch(() => {});
    }
  });
}

// Space presses the button that has the keyboard focus, so it must not make the player jump then.
function spacePressesControl() {
  return Boolean(document.activeElement?.closest('button, a, summary, video, audio, [role="button"], [role="tab"]'));
}

function isTypingInField() {
  const tag = document.activeElement?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(document.activeElement?.isContentEditable);
}

function letGoOfKeys() {
  if (!keysHeld.size) return;
  keysHeld.clear();
  scheduleWalkSync();
}

window.addEventListener('keydown', (event) => {
  // Shortcuts like Ctrl+S or Cmd+A belong to the browser, not to walking.
  if (event.metaKey || event.ctrlKey || event.altKey) {
    letGoOfKeys();
    return;
  }
  if (!worldIsOnScreen || isTypingInField()) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd', 'Shift'].includes(key)) {
    keysHeld.add(key);
    walkTarget = null;
    if (key.startsWith('Arrow')) event.preventDefault();
  } else if (key === ' ' && avatarY <= 0.01 && !spacePressesControl()) {
    event.preventDefault();
    jumpVelocity = 6.2;
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (keysHeld.delete(key)) scheduleWalkSync();
});
// Nobody tells this page about a key let go in another window, so stop walking when it loses focus.
window.addEventListener('blur', letGoOfKeys);

let worldIsOnScreen = false;
let nextFrame = 0;
// With reduced motion the world is a still picture. It is only drawn again after something changed.
let pictureIsOld = true;
const ALMOST_THERE = 0.01;
function animateWorld(now) {
  nextFrame = worldIsOnScreen ? requestAnimationFrame(animateWorld) : 0;
  if (now - lastFrameTime < SHORTEST_FRAME_MS) return;
  const seconds = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  if (!view || !worldRefs || !worldIsOnScreen) return;

  const reduced = motionIsReduced();
  if (!reduced) clock += seconds;

  // Smooth WASD + Click-to-Walk movement
  let moveX = 0;
  let moveZ = 0;
  if (keysHeld.has('ArrowLeft') || keysHeld.has('a')) moveX -= 1;
  if (keysHeld.has('ArrowRight') || keysHeld.has('d')) moveX += 1;
  if (keysHeld.has('ArrowUp') || keysHeld.has('w')) moveZ -= 1;
  if (keysHeld.has('ArrowDown') || keysHeld.has('s')) moveZ += 1;

  if (moveX === 0 && moveZ === 0 && walkTarget) {
    const offsetX = walkTarget.x - position.x;
    const offsetZ = walkTarget.z - position.y;
    const distance = Math.hypot(offsetX, offsetZ);
    if (distance > 0.35) {
      moveX = offsetX / distance;
      moveZ = offsetZ / distance;
    } else {
      walkTarget = null;
      worldRefs.targetRing.visible = false;
    }
  }

  const moving = moveX !== 0 || moveZ !== 0;
  if (moving) {
    const magnitude = Math.hypot(moveX, moveZ) || 1;
    const speed = keysHeld.has('Shift') ? 11.5 : 7.2;
    position.x = THREE.MathUtils.clamp(position.x + (moveX / magnitude) * speed * seconds, -22, 22);
    position.y = THREE.MathUtils.clamp(position.y + (moveZ / magnitude) * speed * seconds, -22, 22);
    const targetRot = Math.atan2(moveX, moveZ);
    worldRefs.selfAvatar.rotation.y = targetRot;
  }

  // Smooth jump physics
  const jumping = jumpVelocity !== 0 || avatarY > 0;
  if (jumping) {
    avatarY += jumpVelocity * seconds;
    jumpVelocity -= 18 * seconds;
    if (avatarY <= 0) {
      avatarY = 0;
      jumpVelocity = 0;
    }
  }

  const bob = moving && !reduced ? Math.abs(Math.sin(clock * 11)) * 0.16 : 0;
  worldRefs.selfAvatar.position.set(position.x, avatarY + bob, position.y);
  const [legL, legR] = worldRefs.selfAvatar.userData.legs || [];
  if (legL && legR) {
    const swing = moving && !reduced ? Math.sin(clock * 11) * 0.45 : 0;
    legL.rotation.x = swing;
    legR.rotation.x = -swing;
  }

  view.focus(position.x * 0.65, 1.2, position.y * 0.65);

  // Collect exploration stars when walking close!
  for (const item of worldRefs.stars) {
    if (!item.star.visible) continue;
    item.star.rotation.y = clock * 2.2 + item.index;
    item.star.position.y = 1.35 + Math.sin(clock * 3 + item.index) * 0.22;
    if (Math.hypot(position.x - item.x, position.y - item.z) < 1.85) {
      item.star.visible = false;
      collectedStars.add(item.index);
      if (hudNodes?.starBadge) {
        hudNodes.starBadge.textContent = `★ ${collectedStars.size}/${STAR_SPOTS.length}`;
      }
      if (status) {
        status.textContent = collectedStars.size === STAR_SPOTS.length
          ? t('All 8 world stars collected!')
          : t('Found a star! ({n}/{total})', { n: collectedStars.size, total: STAR_SPOTS.length });
      }
    }
  }

  // Animate world life (fountain, clouds, trees, fireflies, buildings, remote players)
  if (!reduced) {
    worldRefs.fountain.core.rotation.y = clock * 1.4;
    worldRefs.fountain.core.position.y = 2.45 + Math.sin(clock * 2.4) * 0.14;
    const rip = (clock * 0.8) % 1;
    worldRefs.fountain.ripple.scale.setScalar(0.5 + rip * 0.85);
    worldRefs.fountain.droplets.forEach((drop, i) => {
      const angle = (i / 6) * Math.PI * 2 + clock * 1.2;
      const rise = (clock * 1.1 + i * 0.16) % 1;
      drop.position.set(Math.cos(angle) * (0.4 + rise * 1.45), 1.9 + Math.sin(rise * Math.PI) * 1.2 - rise * 1.1, Math.sin(angle) * (0.4 + rise * 1.45));
    });
    for (const building of worldRefs.buildings) {
      if (building.spinner) building.spinner.rotation.y = clock * 1.1;
      building.portalPad.scale.setScalar(1 + Math.sin(clock * 3) * 0.05);
    }
    for (const treeItem of worldRefs.trees) {
      treeItem.tree.rotation.z = Math.sin(clock * 1.4 + treeItem.phase) * 0.025;
    }
    for (const cloud of worldRefs.clouds) {
      cloud.position.x += seconds * 0.55;
      if (cloud.position.x > 25) cloud.position.x = -25;
    }
    for (const firefly of worldRefs.fireflies) {
      const angle = firefly.angle + clock * 0.35;
      firefly.fly.position.set(Math.cos(angle) * firefly.radius, firefly.y + Math.sin(clock * 2 + firefly.angle) * 0.35, Math.sin(angle) * firefly.radius);
    }
    if (worldRefs.targetRing.visible) {
      worldRefs.targetRing.scale.setScalar(0.85 + Math.sin(clock * 6) * 0.14);
    }
  }

  let othersAreWalking = false;
  for (const token of remote.values()) {
    const target = token.userData.targetPos;
    if (target) {
      const distance = Math.hypot(target.x - token.position.x, target.z - token.position.z);
      if (distance > ALMOST_THERE) othersAreWalking = true;
      token.position.x = THREE.MathUtils.lerp(token.position.x, target.x, Math.min(1, seconds * 5));
      token.position.z = THREE.MathUtils.lerp(token.position.z, target.z, Math.min(1, seconds * 5));
    }
  }

  const somethingMoves = !reduced || moving || jumping || othersAreWalking;
  if (somethingMoves || pictureIsOld) view.render();
  // Draw one more picture after the last step, so everything is shown where it stopped.
  pictureIsOld = somethingMoves;
}

// The world rests while it is hidden or scrolled away, which saves battery.
if (canvas) {
  new IntersectionObserver(([entry]) => {
    worldIsOnScreen = entry.isIntersecting;
    pictureIsOld = true;
    if (worldIsOnScreen && !nextFrame) nextFrame = requestAnimationFrame(animateWorld);
  }).observe(canvas);
}

async function refresh() {
  if (!peopleCanSeeThis() || !navigator.onLine || worldSection?.hidden) return;
  try {
    const result = await updatePresence({ section: 'commons', x: Math.round(position.x * 10) / 10, y: Math.round(position.y * 10) / 10 });
    const nearby = result.people || [];
    const active = new Set(nearby.map((person) => person.id || person.handle));
    for (const [key, token] of remote) {
      if (!active.has(key)) {
        disposeAvatar(token);
        remote.delete(key);
        pictureIsOld = true;
      }
    }
    if (people) {
      people.replaceChildren(
        ...nearby.map((person) => {
          const key = person.id || person.handle;
          const display = person.handle ? '@' + person.handle : (person.name || t('Guest'));
          const deviceSummary = describeDevice(person.device);
          const spriteLabel = deviceSummary ? `${display} [${deviceSummary.split(' · ')[0]}]` : display;
          if (view && worldRefs) {
            let token = remote.get(key);
            if (!token) {
              token = makeAvatar(person.isGuest ? '#5aa9d6' : '#8e6cde', spriteLabel, person.logo, worldRefs.cfg.artStyle === 'pixel');
              token.position.set(person.x, 0, person.y);
              remote.set(key, token);
              view.scene.add(token);
              pictureIsOld = true;
            }
            token.userData.targetPos.set(person.x, 0, person.y);
          }
          const item = document.createElement('li');
          if (person.handle) {
            const link = document.createElement('a');
            link.textContent = `${person.logo} @${person.handle}`;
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
    }
    const emptyElement = document.querySelector('#commons-empty');
    if (emptyElement) emptyElement.hidden = nearby.length > 0;
  } catch {
    /* The local Commons stays available if the connection drops. */
  }
}

if (worldSection) {
  setTimeout(() => void refresh(), 1500);
} else {
  void refresh();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refresh();
});
whenShownChanges((isShown) => { if (isShown) void refresh(); });
setInterval(() => {
  if (!document.hidden) void refresh();
}, 10000);
