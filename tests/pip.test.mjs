import test from 'node:test';
import assert from 'node:assert/strict';
import { readLook, drawPip, hats, outfits, size } from '../pillars/shared/pip-art.js';

test('Pip starts black and recovers from damaged or unsupported choices', () => {
  const defaults = readLook();
  assert.equal(defaults.ink, '#000000');
  assert.deepEqual(readLook(null), defaults);
  assert.deepEqual(readLook({ ink: 'url(example)', hat: 'other', era: 4 }), defaults);
  const chosen = { ...defaults, roam: false, ink: '#ED0044', outfit: 'Cape', hat: 'Crown', era: 'Neon' };
  assert.deepEqual(readLook(chosen), chosen);
});

test('all poses and cosmetics fit the desktop and map sprite', () => {
  let x = 0;
  let y = 0;
  const stack = [];
  const pictures = new Set();
  const context = {
    clearRect() {}, save() { stack.push([x, y]); }, restore() { [x, y] = stack.pop(); },
    translate(across, down) { x += across; y += down; },
    fillRect(left, top, width, height) {
      assert.ok(left + x >= 0 && top + y >= -1 && left + x + width <= size && top + y + height <= size);
      pictures.add([left, top, width, height, this.fillStyle].join());
    },
  };
  const canvas = { getContext: () => context };
  for (const hat of hats) {
    for (const outfit of outfits) {
      const poses = new Set();
      for (const pose of ['rest','wave','cheer','run','step','tap','kick','bow']) {
        pictures.clear();
        drawPip(canvas, pose, readLook({ hat, outfit }));
        poses.add([...pictures].join());
      }
      assert.equal(poses.size, 8);
    }
  }
});
