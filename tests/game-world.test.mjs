// The game look: graphics levels, the island map, and the living world of each area.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ISLANDS, islandAt, canStand, pathBetween, PLAYER_START, STAR_PLACES, stepTo } from '../site/home/map-paths.js';
import { flatSite, pretendBrowser } from './flat-site.mjs';

pretendBrowser();

test('each device gets a fitting picture level, and new devices get the rich one', async (context) => {
  const { levelForDevice, lowerLevel, cleanSettings } = await (await flatSite(context))('graphics-settings.js');
  assert.equal(levelForDevice({ cores: 10, memory: 8 }), 'ultra');
  assert.equal(levelForDevice({ cores: 8, memory: 8, phone: true }), 'high');
  assert.equal(levelForDevice({ cores: 4 }), 'high', 'browsers that hide memory still get the rich look');
  assert.equal(levelForDevice({ cores: 8, memory: 8, savesData: true }), 'medium');
  assert.equal(levelForDevice({ cores: 2, memory: 4 }), 'low');
  assert.equal(levelForDevice({ cores: 8, memory: 8, softwareOnly: true }), 'still');
  assert.equal(lowerLevel('ultra'), 'high');
  assert.equal(lowerLevel('low'), 'low', 'automatic steps never turn the world off');
  assert.deepEqual(cleanSettings({ quality: 'wrong', style: 7, volume: 900 }), { quality: 'auto', style: 'pixel', volume: 100 });
  assert.deepEqual(cleanSettings(null), { quality: 'auto', style: 'pixel', volume: 60 });
});

test('the player can walk to every island and every star without touching water', () => {
  for (const star of STAR_PLACES) assert.ok(canStand(star), `star at ${star.x}, ${star.z} is out of reach`);
  for (const start of ISLANDS) {
    for (const end of ISLANDS) {
      let spot = { x: start.x, z: start.z };
      for (const corner of pathBetween(spot, { x: end.x, z: end.z + 1 })) {
        for (let steps = 0; steps < 400; steps++) {
          const x = corner.x - spot.x;
          const z = corner.z - spot.z;
          const left = Math.hypot(x, z);
          if (left < 0.08) break;
          const length = Math.min(0.1, left);
          const next = stepTo(spot, { x: (x / left) * length, z: (z / left) * length });
          assert.notEqual(next, spot, `stuck between ${start.id} and ${end.id}`);
          spot = next;
          assert.ok(canStand(spot));
        }
      }
      assert.equal(islandAt(spot).id, end.id);
    }
  }
});

test('holding one arrow key slides along the shore and over the bridge', () => {
  let spot = PLAYER_START;
  for (let steps = 0; steps < 400; steps++) spot = stepTo(spot, { x: -0.08, z: 0 });
  assert.equal(islandAt(spot)?.id, 'atlas');
});

test('every area has a living world that moves, and holds still for calm motion', async (context) => {
  const load = await flatSite(context);
  const { GAME_WORLDS, gameWorldFor } = await load('game-worlds.js');
  assert.deepEqual(Object.keys(GAME_WORLDS).sort(), ['atlas', 'explore', 'games', 'home', 'rooms', 'workshop']);
  assert.equal(gameWorldFor('unknown'), GAME_WORLDS.home);
  const placesIn = (world) => {
    const places = [];
    world.scene.traverse((node) => places.push(node.position.toArray(), node.rotation.toArray().slice(0, 3)));
    return JSON.stringify(places);
  };
  for (const [area, makeWorld] of Object.entries(GAME_WORLDS)) {
    const world = makeWorld(null);
    world.animate(3, 0.016, {});
    const before = placesIn(world);
    world.animate(5, 0.016, {});
    assert.notEqual(placesIn(world), before, `${area} never moves`);
    world.animate(6, 0.016, { calm: true });
    const calm = placesIn(world);
    world.animate(9, 0.016, { calm: true });
    assert.equal(placesIn(world), calm, `${area} moves although the person asked for calm`);
  }
});

test('walking onto an island tells the page, and stars are counted once', async (context) => {
  const { mapWorld } = await (await flatSite(context))('map-world.js');
  const visited = [];
  let stars = 0;
  const world = mapWorld(null, { names: { games: 'Games' }, onIsland: (id) => visited.push(id), onStar: (found) => { stars = found; }, onStep() {} });
  world.walkToIsland('games');
  for (let i = 0; i < 400; i++) world.animate(i * 0.03, 0.03, {});
  assert.deepEqual(visited, ['games']);
  assert.ok(stars >= 1);
  assert.equal(islandAt(world.player).id, 'games');
});

test('automatic backgrounds leave room for input while games and manual choices keep their detail', async (context) => {
  const { QUALITY_LEVELS, worldQuality, worldRatio } = await (await flatSite(context))('graphics-settings.js');
  const ultra = QUALITY_LEVELS.find(level => level.id === 'ultra');
  const automatic = worldQuality(ultra, true, true);
  assert.equal(automatic.frames, 60);
  assert.equal(automatic.shadows, 1024);
  const ratio = worldRatio(automatic, 1440, 900, 2);
  assert.ok(1440 * 900 * ratio * ratio <= 1_440_001);
  assert.equal(worldRatio(automatic, 390, 844, 1), 1);
  assert.equal(worldQuality(ultra, false, true), ultra);
  assert.equal(worldQuality(ultra, true, false), ultra);
  assert.equal(worldRatio(ultra, 1440, 900, 2), 2);
  for (const level of QUALITY_LEVELS) {
    const background = worldQuality(level, true, true);
    assert.ok(background.frames <= level.frames);
    assert.ok(background.samples <= level.samples);
    if (!level.frames) assert.equal(background, level);
  }
});

test('fast pointer moves measure a card once per frame and use the latest position', async (context) => {
  const listeners = {};
  const frames = [];
  const styles = new Map();
  let measurements = 0;
  const card = {
    style: { setProperty: styles.set.bind(styles), removeProperty: styles.delete.bind(styles) },
    getBoundingClientRect() {
      measurements++;
      return { left: 0, top: 0, width: 100, height: 100 };
    },
  };
  const original = globalThis.document;
  context.after(() => {
    globalThis.document = original;
    delete globalThis.requestAnimationFrame;
  });
  globalThis.document = {
    documentElement: { hasAttribute: name => name === 'data-quiet-effects', dataset: {} },
    getElementById: () => null,
    querySelector: () => null,
    addEventListener(name, listener) { listeners[name] = listener; },
  };
  globalThis.requestAnimationFrame = callback => frames.push(callback);
  await (await flatSite(context))('game-feel.js');
  for (let x = 0; x <= 100; x++) {
    listeners.pointermove({ pointerType: 'mouse', target: { closest: () => card }, clientX: x, clientY: 50 });
  }
  assert.equal(measurements, 0);
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(measurements, 1);
  assert.equal(styles.get('--lean-y'), '9deg');
  listeners.pointerleave();
  assert.equal(styles.size, 0);
});
