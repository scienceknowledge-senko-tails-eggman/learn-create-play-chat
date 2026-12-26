/*
 * What it does: Draws Pip one pixel at a time for the map, logo, helper and desktop.
 * Branch: main
 * Connects to: ./pip.js, ../home/map-world.js
 */
export const outfits = ['Scarf', 'Cape', 'Jacket', 'Plain'];
export const hats = ['None', 'Cap', 'Crown', 'Sprout', 'Headphones'];
export const eras = ['Arcade', 'Handheld', 'Sunset', 'Neon'];
export const size = 32;
const storageKey = 'lcpc:pip';

function colour(value, fallback) {
  // Only accept a full six-digit colour from the colour picker.
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function readLook(saved = {}) {
  return {
    ink: colour(saved?.ink, '#000000'),
    trim: colour(saved?.trim, '#ff405c'),
    outfit: outfits.includes(saved?.outfit) ? saved.outfit : outfits[0],
    hat: hats.includes(saved?.hat) ? saved.hat : hats[0],
    era: eras.includes(saved?.era) ? saved.era : 'Sunset',
    roam: saved?.roam !== false,
  };
}

function loadLook() {
  try { return readLook(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return readLook(); }
}

export const look = loadLook();
export function saveLook() {
  try { localStorage.setItem(storageKey, JSON.stringify(look)); }
  catch { /* Keep the outfit for this visit when storage is unavailable. */ }
}

function stroke(context, points, width) {
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i - 2];
    const y = points[i - 1];
    const across = points[i] - x;
    const down = points[i + 1] - y;
    const steps = Math.max(Math.abs(across), Math.abs(down), 1);
    for (let j = 0; j <= steps; j++) {
      context.fillRect(x + Math.round(across * j / steps), y + Math.round(down * j / steps), width, width);
    }
  }
}

// Each pair marks a joint. The hand, toe and forehead each get a distinct contact pose.
const poses = {
  rest: [[15,16,10,19,10,22], [15,16,20,19,21,22], [15,22,12,28,10,28], [15,22,18,28,20,28]],
  wave: [[15,16,10,19,12,21], [15,16,21,16,24,10], [15,22,12,28,10,28], [15,22,18,28,20,28]],
  cheer: [[15,16,9,14,6,10], [15,16,21,14,24,10], [15,22,10,26,8,25], [15,22,20,26,22,25]],
  run: [[15,16,9,18,6,16], [15,16,20,19,24,15], [15,22,11,26,6,24], [15,22,21,21,23,26,25,26]],
  step: [[15,16,12,19,15,21], [15,16,19,19,21,17], [15,22,17,25,13,28,16,28], [15,22,13,25,9,24]],
  tap: [[15,16,10,20,7,19], [15,16,21,16,28,16], [15,22,10,28,8,28], [15,22,18,28,20,28]],
  kick: [[15,16,9,15,6,12], [15,16,20,19,23,19], [15,22,12,28,10,28], [15,22,21,20,28,18,28,16]],
  bow: [[15,16,10,17,7,15], [15,16,19,20,24,21], [15,22,10,28,8,28], [15,22,19,28,21,28]],
};

function costume(rectangle, hat, trim) {
  if (hat === 'Cap') {
    rectangle(trim, 11, 4, 10, 4);
    rectangle(trim, 10, 6, 16, 2);
    rectangle('#ffe481', 16, 5, 2, 2);
  } else if (hat === 'Crown') {
    rectangle('#ffb320', 10, 4, 12, 3);
    for (const x of [10,15,20]) rectangle('#ffe462', x, 2, 2, 4);
    rectangle(trim, 15, 4, 2, 2);
  } else if (hat === 'Sprout') {
    rectangle('#126741', 15, 2, 2, 4);
    rectangle('#41d96f', 11, 1, 5, 2);
    rectangle('#77ed62', 17, 0, 4, 2);
  } else if (hat === 'Headphones') {
    rectangle(trim, 11, 3, 10, 2);
    for (const x of [8,21]) rectangle(trim, x, 7, 3, 6);
  }
}

function figure(context, pose, style) {
  const { ink, trim, outfit, hat } = style;
  function rectangle(fill, x, y, width, height) {
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
  }
  if (outfit === 'Cape') {
    for (let i = 0; i < 10; i++) rectangle(trim, 13 - i, 15 + i, 3 + Math.floor(i / 2), 1);
  }
  context.fillStyle = ink;
  for (const limb of poses[pose]) stroke(context, limb, 2);
  stroke(context, [15,13,15,22], 2);
  context.save();
  if (pose === 'bow') {
    stroke(context, [15,16,22,13], 2);
    context.translate(5, 3);
  }
  rectangle(ink, 10, 8, 12, 5);
  rectangle(ink, 11, 6, 10, 8);
  rectangle(ink, 13, 5, 6, 10);
  for (const x of [14,18]) rectangle('#d0fffc', x, 9, 2, pose === 'cheer' ? 1 : 3);
  costume(rectangle, hat, trim);
  context.restore();
  if (outfit === 'Scarf') {
    rectangle(trim, 11, 14, 9, 2);
    rectangle(trim, 6, 13, 6, 2);
    rectangle(trim, 4, 12, 4, 2);
    rectangle('#ffbd52', 16, 14, 2, 2);
  } else if (outfit === 'Jacket') {
    rectangle(trim, 12, 15, 8, 7);
    rectangle('#fff1be', 16, 15, 1, 7);
    rectangle(ink, 12, 21, 8, 1);
  }
}

export function drawPip(canvas, pose = 'wave', style = look) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, size, size);
  // A one-pixel light rim keeps black limbs visible on dark backgrounds.
  for (const [x,y] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    context.save();
    context.translate(x, y);
    figure(context, pose, style);
    context.restore();
  }
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = '#fffbea';
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = 'source-over';
  figure(context, pose, style);
}
