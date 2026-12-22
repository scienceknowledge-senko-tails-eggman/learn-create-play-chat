/*
 * Learn — Topic world tests
 * What it does: Builds all 14 worlds without a GPU, tells their stories and plays every game until it is won.
 * Branch: pillar/learn
 * Connects to: topic-wins.json, flat-site.mjs, topic-worlds.js, world-game.js and lessons.json
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { flatSite, pretendBrowser } from './flat-site.mjs';

const LEVELS = ['easy', 'medium', 'hard'];
const lessons = JSON.parse(await readFile('pillars/learn/lessons.json', 'utf8'));
const wins = JSON.parse(await readFile('tests/topic-wins.json', 'utf8'));
pretendBrowser();

function snapshot(scene) {
  const state = [];
  scene.updateMatrixWorld(true);
  scene.traverseVisible((node) => {
    if (!node.isMesh) return;
    assert.ok(node.matrixWorld.elements.every(Number.isFinite));
    state.push(node.matrixWorld.elements.map((number) => number.toFixed(3)).join());
  });
  assert.ok(state.length > 20);
  return state.join('|');
}

function letTimePass(world, seconds) {
  for (let time = 0; time < seconds; time += 0.1) world.game.update(time, 0.1);
}

test('every topic has a world, a cover and its own look at each level', async (context) => {
  const { TOPIC_WORLDS } = await (await flatSite(context))('topic-worlds.js');
  assert.deepEqual(Object.keys(TOPIC_WORLDS).sort(), lessons.map((lesson) => lesson.id).sort());
  for (const lesson of lessons) {
    assert.ok(existsSync(`pillars/learn/cover-${lesson.id}.webp`), lesson.id);
    const looks = LEVELS.map((level) => {
      const world = TOPIC_WORLDS[lesson.id].build(null, level);
      assert.ok(world.game.mission && world.game.win && world.game.controls().length, `${lesson.id} ${level}`);
      assert.equal(world.shots.length, 3);
      for (const time of [0, 1, 2]) world.animate(time, 0.1, {});
      return snapshot(world.scene) + world.game.mission;
    });
    assert.equal(new Set(looks).size, 3, lesson.id);
  }
  assert.ok(new Set(Object.values(TOPIC_WORLDS).map((world) => world.style)).size >= 7);
});

test('every game starts unsolved and can be won', async (context) => {
  const { TOPIC_WORLDS } = await (await flatSite(context))('topic-worlds.js');
  for (const { id } of lessons) {
    for (const level of LEVELS) {
      const world = TOPIC_WORLDS[id].build(null, level);
      assert.equal(world.game.solved, false);
      if (id === 'education') {
        // The memory game shows a new pattern each time, so this player watches and repeats it.
        let seen = [];
        world.game.onTell(({ text, fields }) => { if (text === '{n}: {name}') seen.push(fields.name); });
        for (let round = 0; round < 3 && !world.game.solved; round++) {
          seen = [];
          world.game.act('show');
          letTimePass(world, 9);
          for (const name of seen) world.game.act(world.game.controls().find((control) => control.label === name).id);
        }
      } else {
        for (const step of wins[id][level]) {
          world.game.act(...[step].flat());
          letTimePass(world, 22);
        }
      }
      assert.equal(world.game.solved, true, `${id} ${level}`);
      world.game.restart();
      assert.equal(world.game.solved, false);
    }
  }
});
