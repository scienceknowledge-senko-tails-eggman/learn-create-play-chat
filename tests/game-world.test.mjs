// The game look: graphics levels, the island map, and the living world of each area.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ISLANDS, islandAt, canStand, pathBetween, PLAYER_START, STAR_PLACES, stepTo } from '../pillars/home/map-paths.js';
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
  assert.deepEqual(cleanSettings({ quality: 'wrong', style: 7, volume: 900 }), { quality: 'auto', style: 'natural', volume: 100 });
  assert.deepEqual(cleanSettings(null), { quality: 'auto', style: 'natural', volume: 60 });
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
  assert.equal(islandAt(spot)?.id, 'learn');
});

test('every area has a living world that moves, and holds still for calm motion', async (context) => {
  const load = await flatSite(context);
  const { GAME_WORLDS, gameWorldFor } = await load('game-worlds.js');
  assert.deepEqual(Object.keys(GAME_WORLDS).sort(), ['chat', 'create', 'home', 'learn', 'play']);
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
  const world = mapWorld(null, { names: { play: 'Play' }, onIsland: (id) => visited.push(id), onStar: (found) => { stars = found; }, onStep() {} });
  world.walkToIsland('play');
  for (let i = 0; i < 400; i++) world.animate(i * 0.03, 0.03, {});
  assert.deepEqual(visited, ['play']);
  assert.ok(stars >= 1);
  assert.equal(islandAt(world.player).id, 'play');
});
