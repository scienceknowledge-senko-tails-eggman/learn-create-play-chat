/*
 * Shared Core — Game worlds
 * What it does: Builds the living world that sits behind each area: Learn, Create, Play and Chat.
 * Branch: main
 * Connects to: ./living-background.js, ./game-props.js, ./world-kit.js
 */
import {
  airBalloon, arcadeMachine, bookTower, campfire, coin, dice, fallingBlock, lantern, musicNote,
  openBook, paintBrush, paintPot, pencil, rainbow, ringedPlanet, speechBubble, star, tent,
} from './game-props.js';
import { ball, cone, paint, placeAt, shape, startWorld, steadyRandom, THREE, tree } from './world-kit.js';

const QUARTER_TURN = Math.PI / 2;
// A low camera keeps the horizon near the top of the page, above the page's own panel.
const LOW_CAMERA = { yaw: 0, pitch: 0.17, distance: 17, target: [0, 1.1, 0] };

// Lets something float up and down, and turn if asked.
function hover(world, item, { high = 0.3, speed = 1, turn = 0, start = 0 } = {}) {
  const base = item.position.y;
  world.add(item);
  world.every((time) => {
    item.position.y = base + Math.sin(time * speed + start) * high;
    if (turn) item.rotation.y = time * turn + start;
  });
  return item;
}

// Moves something slowly across the sky and back in from the other side.
function crossSky(world, item, { from = -26, to = 26, speed = 0.4, start = 0, high = 0.4 }) {
  const base = item.position.y;
  const width = to - from;
  world.add(item);
  world.every((time) => {
    item.position.x = from + ((time * speed + start) % width);
    item.position.y = base + Math.sin(time * 0.6 + start) * high;
  });
}

function exploreWorld(renderer) {
  const world = startWorld(renderer, { sky: 'day', camera: LOW_CAMERA });
  const land = world.land({ low: '#3f9e4d', high: '#a4dc62', flat: 9, rise: 1.5, size: 110 });
  world.grass({ count: 3200, from: 3, to: 16, land, colour: '#7ccf4f' });
  world.add(
    placeAt(openBook(), 0.4, 0.4, -4.5, 0.12, 1.25),
    placeAt(bookTower(['#e8433f', '#ffb52e', '#2f7de1', '#8a55e6']), -6.2, 0, -2.6, 0.4, 1.1),
    placeAt(bookTower(['#16a37b', '#ff7a45', '#f5c93a']), 7.4, 0, -4.4, -0.5, 1.15),
    placeAt(pencil('#ffc531', 4), -9.3, 0, -5.5, 0, 1.05), placeAt(pencil('#ff6b8b', 3), 10.3, 0, -7, 0, 1.05),
  );
  world.scatter((seed) => tree(seed % 3 ? 'round' : 'blossom', seed), 34, { from: 11, to: 34, land, seed: 5, size: [1.2, 2.4] });
  hover(world, placeAt(ringedPlanet('#ff9c4a', '#ffe08a'), -3.8, 6.1, -8, 0, 1.05), { turn: 0.3, high: 0.25 });
  hover(world, placeAt(ringedPlanet('#58c7ff', '#c9f1ff'), 5.2, 6.4, -9, 0, 0.8), { turn: -0.4, high: 0.3, start: 2 });
  crossSky(world, placeAt(airBalloon('#ff5b61', '#ffe066'), 0, 6.8, -14, 0, 1.2), { start: 12 });
  crossSky(world, placeAt(airBalloon('#6f5cff', '#7ff0d0'), 0, 8.4, -20, 0, 1.3), { from: -34, to: 34, speed: 0.3, start: 46 });
  world.birds(6, { height: 6.4, reach: 12 });
  world.pip({ hat: 'leaf' }, -2.9, 0, 0.6, 0.35, 1.25).userData.mood = 'wave';
  world.floaters({ count: 90, colour: '#fff6bd', area: [30, 8, 18], size: 0.1 });
  return world;
}

function workshopWorld(renderer) {
  const world = startWorld(renderer, { sky: 'dawn', camera: LOW_CAMERA });
  const land = world.land({ low: '#e26aa2', high: '#ffc08a', flat: 9, rise: 1.7, size: 110 });
  const arch = placeAt(rainbow(8.2), 0, -0.6, -13);
  world.add(
    arch,
    placeAt(paintPot('#ff3f7f'), -6.6, 0, -2.4, 0, 1.15), placeAt(paintPot('#2fb5ff'), -4.1, 0, -4.4, 1, 0.95),
    placeAt(paintPot('#ffc928'), 6.4, 0, -3, 2, 1.2), placeAt(paintPot('#31d08a'), 9, 0, -5, 3, 1),
    placeAt(paintBrush('#7d5cff', 3.8), -9.2, 0, -5, 0, 1.05), placeAt(paintBrush('#ff6a3d', 3.1), 4, 0, -5.8, 0, 1),
    placeAt(paintBrush('#18b7a6', 4), 11, 0, -7.4, 0, 1.1), placeAt(pencil('#36a4ff', 3.4), -11.6, 0, -7.6),
  );
  ['#ff4d8d', '#ffd23f', '#38c7ff', '#58d68d', '#a06bff'].forEach((colour, i) => {
    const bouncing = ball(paint(colour, { rough: 0.18 }), -5 + i * 2.4, 0.55, 0.4 - (i % 2) * 1.6, 0.5);
    world.add(bouncing);
    world.every((time) => {
      const jump = Math.abs(Math.sin(time * 1.5 + i * 0.8));
      bouncing.position.y = 0.45 + jump * 1.5;
      bouncing.scale.set(1.12 - jump * 0.12, 0.86 + jump * 0.16, 1.12 - jump * 0.12);
    });
  });
  ['#ffffff', '#5b3df5', '#ff4d8d'].forEach((colour, i) => hover(world, placeAt(musicNote(colour), -4 + i * 4.6, 4.6 + (i % 2) * 0.8, -5, 0.2, 1), { start: i * 2, high: 0.4 }));
  world.scatter((seed) => tree('blossom', seed), 26, { from: 13, to: 34, land, seed: 9, size: [1.2, 2.3] });
  world.pip({ hat: 'cap', colour: '#ff7a3d' }, 1.9, 0, 1, -0.3, 1.25).userData.mood = 'wave';
  world.floaters({ count: 120, colour: '#fff0f7', area: [30, 9, 18], size: 0.12, fall: -0.25 });
  return world;
}

function neonFloor(world) {
  const floor = shape(new THREE.PlaneGeometry(160, 160), paint('#140a33', { rough: 0.35, metal: 0.4 }), 0, 0, 0);
  floor.rotation.x = -QUARTER_TURN;
  const lines = new THREE.GridHelper(160, 80, '#ff4fd8', '#6a4dff');
  lines.material.color.multiplyScalar(1.7);
  lines.position.y = 0.02;
  world.add(floor, lines);
  // One square is 2 units, so the grid can slide forever without a visible jump.
  world.every((time) => { lines.position.z = (time * 0.9) % 2; });
}

function gamesWorld(renderer) {
  const world = startWorld(renderer, { sky: 'synth', camera: LOW_CAMERA });
  neonFloor(world);
  world.add(
    placeAt(arcadeMachine('#6a3dff', '#4df3ff'), -6.6, 0, -2.4, 0.45, 1.3), placeAt(arcadeMachine('#ff2f7d', '#fff27a'), -4.2, 0, -4, 0.25, 1.3),
    placeAt(arcadeMachine('#0fb5a0', '#ff9df0'), 6.7, 0, -2.6, -0.45, 1.3), placeAt(arcadeMachine('#ff8a1f', '#7dffb0'), 4.3, 0, -4.2, -0.25, 1.3),
  );
  [['#2a1260', -17, 6], ['#381a7a', -11, 4.4], ['#2a1260', 13, 5.4], ['#381a7a', 20, 7]].forEach(([colour, x, tall]) =>
    world.add(cone(paint(colour, { flat: true, glow: 0.35 }), x, tall / 2, -26, tall * 0.95, tall, 4)));
  const colours = ['#38e8ff', '#ffd447', '#ff4fd8', '#5dff9b', '#ff7a45'];
  for (let i = 0; i < 9; i++) {
    const block = placeAt(fallingBlock(i, colours[i % colours.length]), (steadyRandom(i * 3) - 0.5) * 26, 0, -7 - steadyRandom(i) * 9);
    world.add(block);
    world.every((time) => {
      block.position.y = 11 - ((time * 0.55 + i * 1.7) % 12);
      block.rotation.z = Math.floor(time * 0.35 + i) * QUARTER_TURN;
    });
  }
  for (let i = 0; i < 7; i++) hover(world, placeAt(coin(), -3.6 + i * 1.2, 1.5 + Math.sin(i / 6 * Math.PI) * 1.6, -1.8, 0, 0.75), { turn: 2.2, start: i * 0.3, high: 0.1 });
  const cube = placeAt(dice(), 9.8, 3.4, -5, 0, 1.4);
  hover(world, cube, { turn: 0.6, high: 0.35 });
  world.every((time) => { cube.rotation.x = time * 0.4; });
  world.pip({ hat: 'antenna', colour: '#ff4f9e' }, 0, 0, 0.4, 0, 1.25).userData.mood = 'cheer';
  world.lamp('#ff4fd8', -5, 3, 1, 26, 14);
  world.lamp('#38e8ff', 5, 3, 1, 26, 14);
  world.floaters({ count: 130, colour: '#ff9df0', area: [32, 9, 20], size: 0.09, fall: -0.4 });
  return world;
}

function roomsWorld(renderer) {
  const world = startWorld(renderer, { sky: 'aurora', camera: LOW_CAMERA });
  const land = world.land({ low: '#1f5f6b', high: '#3f9a7b', flat: 9, rise: 1.8, size: 110 });
  world.grass({ count: 2400, from: 3.4, to: 16, land, colour: '#3aa57c' });
  world.scatter((seed) => tree('pine', seed), 44, { from: 11, to: 36, land, seed: 3, size: [1.6, 3] });
  const fire = placeAt(campfire(), 0, 0, -1.4, 0, 1.2);
  world.add(fire, placeAt(tent('#ff7a4d'), -6.2, 0, -3.6, 0.5, 1.25), placeAt(tent('#5b7bff'), 6.4, 0, -3.8, -0.5, 1.3), placeAt(tent('#f2b632'), 9.8, 0, -6.6, -0.7, 1.2));
  const glow = world.lamp('#ff9a45', 0, 1.6, -1, 46, 15);
  world.every((time) => {
    fire.userData.flicker(time);
    glow.intensity = 46 + Math.sin(time * 11) * 5 + Math.sin(time * 17) * 4;
  });
  world.pip({ colour: '#6d8bff' }, -2.3, 0, -0.4, 0.8, 1.2).userData.mood = 'wave';
  world.pip({ colour: '#ff7fa8', hat: 'cap' }, 2.3, 0, -0.5, -0.8, 1.15);
  hover(world, placeAt(speechBubble('#4d7dff'), -2.9, 3.2, -1.2, 0.2, 0.85), { high: 0.16 });
  hover(world, placeAt(speechBubble('#ff5f92'), 2.9, 3.5, -1.4, -0.2, 0.85), { high: 0.16, start: 2.6 });
  ['#ffcf5c', '#ff8a5c', '#ff6fae', '#8be0ff', '#ffe58a', '#ffb05c', '#c79bff'].forEach((colour, i) =>
    hover(world, placeAt(lantern(colour), -12 + i * 4, 5 + steadyRandom(i * 7) * 2.2, -7 - (i % 3) * 2, 0, 1), { high: 0.5, speed: 0.6, start: i }));
  world.floaters({ count: 150, colour: '#ffe79a', area: [30, 6, 18], size: 0.1 });
  return world;
}

function homeWorld(renderer) {
  const world = startWorld(renderer, { sky: 'day', camera: LOW_CAMERA });
  const land = world.land({ low: '#3f9e4d', high: '#9be071', flat: 9, rise: 1.4, size: 110 });
  world.grass({ count: 2800, from: 3, to: 16, land });
  world.add(
    placeAt(bookTower(['#e8433f', '#ffb52e', '#2f7de1']), -8.4, 0, -4.2, 0.4, 1.05), placeAt(paintPot('#ff3f7f'), -4.6, 0, -4, 0, 1.1),
    placeAt(arcadeMachine('#6a3dff'), 4.8, 0, -3.6, -0.3, 1.25), placeAt(tent('#ff7a4d'), 8.8, 0, -4.4, -0.5, 1.2),
  );
  for (let i = 0; i < 5; i++) hover(world, placeAt(star(0.5), -4 + i * 2, 4.4 + Math.sin(i / 4 * Math.PI), -4, 0, 1), { turn: 1.2, start: i, high: 0.15 });
  world.scatter((seed) => tree(seed % 2 ? 'round' : 'blossom', seed), 32, { from: 11, to: 34, land, seed: 12, size: [1.2, 2.3] });
  crossSky(world, placeAt(airBalloon('#ffb52e', '#ff5b61'), 0, 7, -15, 0, 1.2), { start: 20 });
  world.birds(5, { height: 6.6, reach: 12 });
  world.pip({}, 0, 0, 0.4, 0, 1.25).userData.mood = 'wave';
  return world;
}

export const GAME_WORLDS = { home: homeWorld, atlas: exploreWorld, explore: exploreWorld, workshop: workshopWorld, games: gamesWorld, rooms: roomsWorld };

export function gameWorldFor(area) {
  return GAME_WORLDS[area] || GAME_WORLDS.home;
}
