/*
 * Home Pillar — Map world
 * What it does: Builds the 3D island map on the home page and moves Pip, the player, around it.
 * Branch: main (Home pillar)
 * Connects to: ./map-paths.js, ./world-map.js, ../shared/world-kit.js, ../shared/game-props.js
 */
import {
  airBalloon, arcadeMachine, bookTower, campfire, dice, musicNote, openBook, paintBrush, paintPot,
  pencil, rainbow, ringedPlanet, speechBubble, star, tent,
} from './game-props.js';
import { BRIDGE_WIDTH, ISLANDS, islandAt, pathBetween, PLAYER_START, STAR_PLACES, stepTo } from './map-paths.js';
import { drawPip, look, size as spriteSize } from './pip-art.js';
import { motionIsReduced } from './motion.js';
import { ball, cone, group, paint, pickable, placeAt, rock, rod, sign, softBox, startWorld, THREE, tree, tube } from './world-kit.js';

// A camera-facing sprite stays readable even when the player turns away.
function mapPip() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = spriteSize;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.center.set(0.5, 0.06);
  let previous = '';
  sprite.userData.animate = (time) => {
    const walking = sprite.userData.mood === 'walk' && !motionIsReduced();
    const stride = Math.floor(time * 9) % 2 ? 'step' : 'run';
    const pose = walking ? stride : 'wave';
    const frame = pose + look.ink + look.hat + look.trim + look.outfit;
    if (frame === previous) return;
    previous = frame;
    drawPip(canvas, pose);
    texture.needsUpdate = true;
  };
  sprite.userData.animate(0);
  return sprite;
}

const WALK_SPEED = 4.6;
const STAR_REACH = 0.85;
const GROUND = {
  home: ['#8ed85c', '#f3dc9a'], learn: ['#63cf6b', '#f3dc9a'], create: ['#ffb3d1', '#ffe6b0'],
  play: ['#8f7bff', '#5a3fd0'], chat: ['#4fc79c', '#f0d9a6'],
};
const SIGN_COLOURS = { learn: '#0b7a3b', create: '#c2410c', play: '#6a24d6', chat: '#0a5fa8' };

function islandGround({ id, reach }) {
  const [grass, sand] = GROUND[id];
  const under = cone(paint('#9a6b4a', { flat: true }), 0, -1.9, 0, reach * 1.02, 3, 12);
  under.rotation.x = Math.PI;
  return group(
    tube(paint(sand, { rough: 0.9 }), 0, -0.32, 0, reach + 0.32, 0.3, reach + 0.1, 40),
    tube(paint(grass, { rough: 0.85 }), 0, -0.14, 0, reach, 0.28, reach + 0.12, 40),
    under,
  );
}

function bridge({ x, z, reach }) {
  const length = Math.hypot(x, z);
  const planks = [];
  for (let along = 3.4; along < length - reach + 0.25; along += 0.42) {
    planks.push(softBox(paint(Math.round(along * 10) % 3 ? '#c98a52' : '#b87742'), 0, -0.08, along, BRIDGE_WIDTH, 0.14, 0.36, 0.04));
  }
  const rails = [-1, 1].flatMap((side) => [
    rod(paint('#fff1cf'), [side * BRIDGE_WIDTH * 0.5, 0.42, 3.1], [side * BRIDGE_WIDTH * 0.5, 0.42, length - reach + 0.2], 0.045),
    ...[3.2, (length - reach + 3.4) / 2, length - reach + 0.1].map((along) => tube(paint('#e0a566'), side * BRIDGE_WIDTH * 0.5, 0.2, along, 0.08, 0.62)),
  ]);
  const root = group(planks, rails);
  root.rotation.y = Math.atan2(x, z);
  return root;
}

function furnish(world, id) {
  if (id === 'learn') {
    const planet = placeAt(ringedPlanet('#ff9c4a', '#ffe08a'), 1.2, 4.3, -1, 0, 0.75);
    world.every((time) => { planet.rotation.y = time * 0.5; planet.position.y = 4.3 + Math.sin(time) * 0.2; });
    return [placeAt(bookTower(['#e8433f', '#ffb52e', '#2f7de1', '#8a55e6']), -1.5, 0, -1.1, 0.4, 0.8), placeAt(openBook(), 1.1, 0.25, -1.2, -0.3, 0.55), placeAt(pencil('#ffc531', 2.6), 2.3, 0, 0.1, 0, 0.8), planet, placeAt(tree('round', 2), -2.5, 0, 0.5, 0, 0.8)];
  }
  if (id === 'create') {
    const note = placeAt(musicNote('#ffffff'), 1.7, 3.3, -0.4, 0, 0.7);
    world.every((time) => { note.position.y = 3.3 + Math.sin(time * 1.3) * 0.25; note.rotation.y = Math.sin(time * 0.8) * 0.6; });
    return [placeAt(rainbow(2.6), 0, 0, -1.7, 0, 0.95), placeAt(paintPot('#ff3f7f'), -1.7, 0, -0.5, 0, 0.7), placeAt(paintPot('#2fb5ff'), 1.7, 0, -0.7, 2, 0.75), placeAt(paintBrush('#7d5cff', 2.6), -2.4, 0, 0.6, 0, 0.75), note];
  }
  if (id === 'play') {
    const cube = placeAt(dice(), 2, 1.1, 0.4, 0, 0.95);
    world.every((time) => { cube.rotation.set(time * 0.5, time * 0.7, 0); cube.position.y = 1.2 + Math.sin(time * 1.4) * 0.25; });
    return [placeAt(arcadeMachine('#ff2f7d', '#4df3ff'), -1.6, 0, -1, 0.35, 1), placeAt(arcadeMachine('#0fb5a0', '#fff27a'), 0.1, 0, -1.5, 0, 1), placeAt(arcadeMachine('#ff8a1f', '#7dffb0'), 1.8, 0, -1.2, -0.35, 1), cube];
  }
  if (id === 'chat') {
    const fire = placeAt(campfire(), 0.3, 0, 0.1, 0, 0.62);
    const words = placeAt(speechBubble('#4d7dff'), 0.3, 3.1, -0.8, 0, 0.75);
    const glow = placeAt(new THREE.PointLight('#ff9a45', 14, 7, 1.8), 0.3, 1, 0.1);
    world.every((time) => { fire.userData.flicker(time); words.position.y = 3.1 + Math.sin(time * 1.1) * 0.2; });
    return [placeAt(tent('#ff7a4d'), -1.7, 0, -1.1, 0.5, 0.85), placeAt(tent('#5b7bff'), 1.9, 0, -1.2, -0.4, 0.9), fire, glow, words, placeAt(tree('pine', 4), -2.6, 0, 0.8, 0, 0.9)];
  }
  const flag = softBox(paint('#ff4d5e'), 0.62, 3.05, 0, 1.2, 0.7, 0.05, 0.02);
  world.every((time) => { flag.rotation.y = Math.sin(time * 2) * 0.22; });
  return [placeAt(group(tube(paint('#fff6e0'), 0, 1.7, 0, 0.09, 3.5), ball(paint('#ffd83d', { glow: 0.4 }), 0, 3.5, 0, 0.18), flag), 0, 0, -2), placeAt(tree('round', 1), -2.4, 0, -1.2, 0, 0.85), placeAt(tree('blossom', 3), 2.4, 0, -1.2, 0, 0.85)];
}

/*
 * `names` holds the translated island names.
 * `onIsland(id)` runs when the player walks onto an island, and `onStar(found, total)` for each star.
 */
export function mapWorld(renderer, { names, onIsland, onStar, onStep }) {
  const world = startWorld(renderer, { sky: 'day', camera: { yaw: 0, pitch: 0.36, distance: 27, target: [0, 1.7, -2] } });
  world.scene.fog.density = 0.004;
  world.water({ colour: '#17a3e6', height: -0.75, size: 170 });
  // The shadow camera must cover all five islands.
  const sun = world.scene.children.find((node) => node.isDirectionalLight);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15 });

  for (const island of ISLANDS) {
    const root = pickable(group(islandGround(island), furnish(world, island.id)), island.id);
    root.position.set(island.x, 0, island.z);
    if (names[island.id]) {
      const board = sign(names[island.id], { back: SIGN_COLOURS[island.id], size: 2.3 });
      board.position.set(0, 4.7, 0);
      root.add(board);
    }
    world.add(root);
    if (island.id !== 'home') world.add(bridge(island));
  }
  for (const [x, z, size] of [[-16, -13, 1.6], [15, -14, 1.9], [-15, 5, 0.9], [16, 5, 1], [0, -17, 1.5]]) world.add(rock(paint('#8c93b8', { flat: true }), x, -0.7, z, size, x));
  const balloons = [placeAt(airBalloon('#ff5b61', '#ffe066'), 0, 6.5, -19, 0, 1.1), placeAt(airBalloon('#6f5cff', '#7ff0d0'), 0, 8, -24, 0, 1.2)];
  world.add(...balloons);
  world.every((time) => balloons.forEach((balloon, i) => {
    balloon.position.x = -28 + ((time * (0.5 - i * 0.12) + 16 + i * 22) % 56);
    balloon.rotation.y = time * 0.2;
  }));
  world.birds(6, { height: 6, reach: 11, colour: '#ffffff' });

  const player = placeAt(mapPip(), PLAYER_START.x, 0, PLAYER_START.z, 0, 2.3);
  world.add(player);
  const stars = STAR_PLACES.map(({ x, z }, i) => {
    const item = placeAt(star(0.36), x, 0.95, z);
    world.add(item);
    return { item, x, z, start: i, found: false };
  });

  let steer = { x: 0, z: 0 };
  let path = [];
  let area = 'home';
  let stride = 0;
  const spot = { ...PLAYER_START };

  function wayNow() {
    if (steer.x || steer.z) {
      const size = Math.hypot(steer.x, steer.z);
      return { x: steer.x / size, z: steer.z / size, left: Infinity };
    }
    while (path.length) {
      const x = path[0].x - spot.x;
      const z = path[0].z - spot.z;
      const left = Math.hypot(x, z);
      if (left > 0.08) return { x: x / left, z: z / left, left };
      path.shift();
    }
    return null;
  }

  function collectStars() {
    for (const target of stars) {
      if (target.found || Math.hypot(target.x - spot.x, target.z - spot.z) > STAR_REACH) continue;
      target.found = true;
      target.item.visible = false;
      const found = stars.filter((item) => item.found).length;
      onStar(found, stars.length);
      if (found === stars.length) world.celebrate([spot.x, 1.5, spot.z]);
    }
  }

  world.every((time, seconds) => {
    for (const { item, start } of stars) {
      item.rotation.y = time * 1.8 + start;
      item.position.y = 0.95 + Math.sin(time * 2 + start) * 0.12;
    }
    const way = wayNow();
    if (way && seconds) {
      const length = Math.min(WALK_SPEED * seconds, way.left);
      const next = stepTo(spot, { x: way.x * length, z: way.z * length });
      if (next === spot) path = [];
      Object.assign(spot, { x: next.x, z: next.z });
      player.position.set(spot.x, 0, spot.z);
      // Turn the short way round towards the walking direction.
      const wanted = Math.atan2(way.x, way.z);
      const gap = Math.atan2(Math.sin(wanted - player.rotation.y), Math.cos(wanted - player.rotation.y));
      player.rotation.y += gap * Math.min(1, seconds * 12);
      stride += seconds;
      if (stride > 0.32) {
        stride = 0;
        onStep();
      }
      collectStars();
      const here = islandAt(spot);
      if (here && here.id !== area) {
        area = here.id;
        onIsland(area);
      }
    }
    player.userData.mood = way ? 'walk' : 'wave';
    player.userData.animate(time);
  });

  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  Object.assign(world, {
    player: spot,
    steer(x, z) {
      steer = { x, z };
      if (x || z) path = [];
    },
    // True while the player walks, so the picture stays smooth.
    isBusy() { return Boolean(steer.x || steer.z || path.length); },
    walkTo(target) { path = pathBetween(spot, target); },
    walkToIsland(id) {
      const island = ISLANDS.find((item) => item.id === id);
      if (island) path = pathBetween(spot, { x: island.x, z: island.z + 1 });
    },
    // Turns a place on the screen into a place on the ground.
    groundUnder(ray) {
      const point = ray.intersectPlane(floor, new THREE.Vector3());
      return point && { x: point.x, z: point.z };
    },
  });
  return world;
}
