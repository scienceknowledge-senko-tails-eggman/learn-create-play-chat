/*
 * Shared Core — Game props
 * What it does: Builds the big toys that fill each area: books, paint, arcade machines, tents and more.
 * Branch: main
 * Connects to: ./world-kit.js, ./game-worlds.js, ../home/map-world.js
 */
import { ball, cone, gem, group, hoop, paint, pill, placeAt, rod, shape, softBox, THREE, tube } from './world-kit.js';

const QUARTER_TURN = Math.PI / 2;

export function closedBook(colour, width = 2.4, high = 0.5, deep = 1.7) {
  return group(
    softBox(paint('#fff8e6'), 0.06, high / 2, 0, width * 0.94, high * 0.7, deep * 0.94, 0.04),
    softBox(paint(colour, { rough: 0.45 }), 0, high * 0.92, 0, width, high * 0.16, deep, 0.04),
    softBox(paint(colour, { rough: 0.45 }), 0, high * 0.08, 0, width, high * 0.16, deep, 0.04),
    softBox(paint(colour, { rough: 0.45 }), -width / 2, high / 2, 0, high * 0.18, high, deep, 0.05),
  );
}

export function bookTower(colours) {
  return group(colours.map((colour, i) => placeAt(closedBook(colour, 2.5 - i * 0.22, 0.52), Math.sin(i * 2.1) * 0.12, i * 0.53, 0, Math.sin(i * 1.7) * 0.3)));
}

export function openBook() {
  const page = (side) => {
    const sheet = softBox(paint('#fffaf0'), side * 1.05, 0.2, 0, 2.1, 0.22, 2.7, 0.08);
    sheet.rotation.z = side * 0.14;
    const lines = [0, 1, 2, 3, 4].map((i) => softBox(paint(i === 0 ? '#ff7a59' : '#9db4d8'), side * 1.05, 0.34, -0.9 + i * 0.42, i === 4 ? 0.8 : 1.4, 0.03, 0.1, 0.01));
    const words = group(lines);
    words.rotation.z = side * 0.14;
    return [sheet, words];
  };
  const book = group(softBox(paint('#2b7de0'), 0, 0.03, 0, 4.5, 0.12, 2.95, 0.05), ...page(-1), ...page(1));
  book.rotation.x = 0.5;
  return book;
}

export function pencil(colour = '#ffc531', tall = 4) {
  return group(
    tube(paint(colour, { rough: 0.4, flat: true }), 0, tall / 2, 0, 0.32, tall, 0.32, 6),
    tube(paint('#c9d3df', { metal: 0.6, rough: 0.3 }), 0, 0.02, 0, 0.34, 0.3),
    tube(paint('#ff7d9c'), 0, -0.28, 0, 0.32, 0.34),
    cone(paint('#f3d3a2'), 0, tall + 0.36, 0, 0.32, 0.72, 6),
    cone(paint('#2c2744'), 0, tall + 0.62, 0, 0.1, 0.24, 6),
  );
}

export function paintBrush(colour, tall = 3.6) {
  const tip = ball(paint(colour, { rough: 0.2, glow: 0.12 }), 0, tall + 0.62, 0, 0.36);
  tip.scale.set(1, 1.7, 1);
  return group(
    tube(paint('#8b5a3c', { rough: 0.4 }), 0, tall / 2, 0, 0.17, tall, 0.1),
    tube(paint('#d5dde8', { metal: 0.7, rough: 0.25 }), 0, tall + 0.05, 0, 0.3, 0.55, 0.2),
    tip,
  );
}

export function paintPot(colour) {
  const drip = (turn, long) => pill(paint(colour, { rough: 0.12 }), Math.sin(turn) * 0.92, 1.3 - long / 2, Math.cos(turn) * 0.92, 0.14, long);
  return group(
    tube(paint('#f4f7fb', { metal: 0.3, rough: 0.3 }), 0, 0.75, 0, 0.9, 1.5, 0.82),
    tube(paint(colour, { rough: 0.1 }), 0, 1.5, 0, 0.95, 0.14),
    drip(0.3, 0.7), drip(1.2, 0.35), drip(-0.7, 0.5), drip(2.4, 0.6),
  );
}

export function rainbow(size = 5) {
  return group(['#ff4d5e', '#ff9a3d', '#ffdf4a', '#40cf7c', '#3f9bff', '#8b62ff'].map((colour, i) =>
    shape(new THREE.TorusGeometry(size - i * 0.34, 0.18, 12, 60, Math.PI), paint(colour, { rough: 0.35, glow: 0.18 }))));
}

export function arcadeMachine(colour, screen = '#4df3ff') {
  const slope = softBox(paint('#1b1733'), 0, 1.35, 0.52, 1.25, 0.12, 0.62, 0.04);
  slope.rotation.x = 0.28;
  const glass = softBox(paint(screen, { glow: 1.1 }), 0, 2.05, 0.4, 1.08, 0.86, 0.06, 0.03);
  glass.rotation.x = -0.16;
  return group(
    softBox(paint(colour, { rough: 0.35 }), 0, 0.68, 0, 1.45, 1.36, 1.2, 0.1),
    softBox(paint(colour, { rough: 0.35 }), 0, 2.05, -0.12, 1.45, 1.5, 0.95, 0.1),
    softBox(paint('#ffe25c', { glow: 0.9 }), 0, 2.92, 0.2, 1.5, 0.36, 0.62, 0.08),
    slope, glass,
    rod(paint('#d9dcea'), [-0.32, 1.38, 0.55], [-0.38, 1.7, 0.62], 0.035),
    ball(paint('#ff3d68', { rough: 0.2 }), -0.38, 1.74, 0.63, 0.1),
    ball(paint('#3df0a2', { glow: 0.5 }), 0.14, 1.43, 0.56, 0.075), ball(paint('#ffd23f', { glow: 0.5 }), 0.38, 1.43, 0.56, 0.075),
  );
}

export function coin() {
  const edge = tube(paint('#ffb81f', { metal: 0.65, rough: 0.22, glow: 0.18 }), 0, 0, 0, 0.5, 0.14);
  const middle = tube(paint('#ffe27a', { metal: 0.5, rough: 0.25, glow: 0.25 }), 0, 0, 0, 0.36, 0.18);
  edge.rotation.x = middle.rotation.x = QUARTER_TURN;
  return group(edge, middle);
}

export function star(size = 0.5, colour = '#ffd83d') {
  const outline = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const reach = i % 2 ? size * 0.48 : size;
    const angle = (i / 10) * Math.PI * 2 + QUARTER_TURN;
    outline[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * reach, Math.sin(angle) * reach);
  }
  const body = new THREE.ExtrudeGeometry(outline, { depth: size * 0.25, bevelEnabled: true, bevelSize: size * 0.1, bevelThickness: size * 0.1, bevelSegments: 3 });
  body.center();
  return group(shape(body, paint(colour, { rough: 0.25, metal: 0.2, glow: 0.45 })));
}

// The seven falling-block shapes, as [column, row] squares.
const BLOCK_SHAPES = [
  [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]],
  [[0, 0], [0, 1], [0, 2], [1, 0]], [[1, 0], [2, 0], [0, 1], [1, 1]],
];
export function fallingBlock(kind, colour) {
  const squares = BLOCK_SHAPES[kind % BLOCK_SHAPES.length];
  return group(squares.map(([column, row]) => softBox(paint(colour, { rough: 0.25, glow: 0.35 }), column * 0.62 - 0.6, row * 0.62 - 0.3, 0, 0.58, 0.58, 0.58, 0.08)));
}

export function dice(colour = '#ffffff', spots = '#2a2145') {
  const place = 0.47;
  const dot = (x, y, z) => ball(paint(spots), x, y, z, 0.085);
  return group(
    softBox(paint(colour, { rough: 0.25 }), 0, 0, 0, 0.92, 0.92, 0.92, 0.16),
    dot(0, 0, place), dot(-0.22, place, -0.22), dot(0.22, place, 0.22),
    dot(place, 0.22, -0.22), dot(place, 0, 0), dot(place, -0.22, 0.22),
    dot(-place, 0.2, 0.2), dot(-place, -0.2, -0.2),
  );
}

export function tent(colour) {
  const cloth = cone(paint(colour, { rough: 0.8, flat: true }), 0, 0.95, 0, 1.45, 1.9, 4);
  cloth.rotation.y = Math.PI / 4;
  const door = cone(paint('#fff2c4', { glow: 0.9 }), 0, 0.62, 0.66, 0.48, 1.2, 3);
  door.scale.z = 0.25;
  return group(cloth, door, ball(paint('#ffe27a', { glow: 0.8 }), 0, 1.95, 0, 0.11));
}

/* A campfire. `flicker` moves its flames. */
export function campfire() {
  const flames = [['#ff5a2b', 0.5, 1.15], ['#ff9f2e', 0.36, 0.9], ['#ffe66b', 0.2, 0.6]].map(([colour, wide, tall]) => {
    const flame = cone(paint(colour, { glow: 1.7 }), 0, tall / 2 + 0.16, 0, wide, tall, 9);
    flame.castShadow = false;
    return flame;
  });
  const logs = [0, 1, 2].map((i) => {
    const way = (i / 3) * Math.PI;
    return rod(paint('#6d452c'), [Math.sin(way) * 0.8, 0.12, Math.cos(way) * 0.8], [-Math.sin(way) * 0.8, 0.18, -Math.cos(way) * 0.8], 0.13);
  });
  const stones = Array.from({ length: 9 }, (_, i) => ball(paint('#7f86a3', { flat: true }), Math.sin(i * 0.7) * 1.05, 0.1, Math.cos(i * 0.7) * 1.05, 0.2));
  const fire = group(...flames, ...logs, ...stones);
  fire.userData.flicker = (time) => flames.forEach((flame, i) => {
    flame.scale.y = 1 + Math.sin(time * (9 + i * 3)) * 0.14;
    flame.rotation.z = Math.sin(time * (5 + i)) * 0.07;
  });
  return fire;
}

export function speechBubble(colour) {
  const body = softBox(paint(colour, { rough: 0.3, glow: 0.22 }), 0, 0, 0, 1.7, 1, 0.4, 0.2);
  const tail = cone(paint(colour, { rough: 0.3, glow: 0.22 }), -0.42, -0.62, 0, 0.22, 0.5, 4);
  tail.rotation.z = Math.PI + 0.35;
  return group(body, tail, [-0.42, 0, 0.42].map((x) => ball(paint('#ffffff', { glow: 0.5 }), x, 0, 0.22, 0.12)));
}

export function lantern(colour) {
  return group(
    pill(paint(colour, { glow: 1.1 }), 0, 0, 0, 0.3, 0.2),
    tube(paint('#5a3a2a'), 0, 0.42, 0, 0.18, 0.08), tube(paint('#5a3a2a'), 0, -0.42, 0, 0.18, 0.08),
  );
}

export function airBalloon(first, second) {
  const wrap = ball(paint(first, { rough: 0.5 }), 0, 0, 0, 1.3);
  const stripe = hoop(paint(second), 0, 0, 0, 1.28, 0.13);
  stripe.rotation.x = QUARTER_TURN;
  const basket = softBox(paint('#a56a3e'), 0, -2.05, 0, 0.6, 0.44, 0.6, 0.06);
  return group(wrap, stripe, basket, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => rod(paint('#6d452c'), [x * 0.27, -1.85, z * 0.27], [x * 0.7, -0.95, z * 0.7], 0.02)));
}

export function musicNote(colour) {
  const head = (x) => {
    const spot = ball(paint(colour, { rough: 0.25, glow: 0.3 }), x, 0, 0, 0.26);
    spot.scale.set(1.2, 0.85, 0.8);
    return spot;
  };
  const bar = softBox(paint(colour, { glow: 0.3 }), 0.25, 1.15, 0, 1, 0.2, 0.14, 0.03);
  bar.rotation.z = 0.12;
  return group(head(-0.45), head(0.45), rod(paint(colour, { glow: 0.3 }), [-0.2, 0, 0], [-0.2, 1.1, 0], 0.055), rod(paint(colour, { glow: 0.3 }), [0.7, 0, 0], [0.7, 1.22, 0], 0.055), bar);
}

export function ringedPlanet(colour, ring) {
  const band = hoop(paint(ring, { glow: 0.3 }), 0, 0, 0, 1.35, 0.09);
  band.rotation.x = 1.25;
  band.scale.z = 0.5;
  return group(ball(paint(colour, { rough: 0.6 }), 0, 0, 0, 0.85), band);
}

export function crystal(colour, size = 1) {
  const stone = gem(paint(colour, { rough: 0.12, metal: 0.2, glow: 0.35 }), 0, size, 0, size * 0.6);
  stone.scale.y = 1.8;
  return stone;
}
