/*
 * Learn — Topic scene regression tests
 * What it does: Exercises all models without a GPU.
 * Branch: pillar/learn
 * Connects to: lesson-lab.js, scene.js and lessons.json
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function loadModels(context) {
  // Reproduce the flat site paths without importing browser-only translations.
  const root = await mkdtemp(join(tmpdir(), 'topic-scenes-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'vendor'));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  await writeFile(join(root, 'i18n.js'), 'export const t = text => text;');
  await copyFile('pillars/learn/lesson-lab.js', join(root, 'lesson-lab.js'));
  await copyFile('pillars/shared/scene.js', join(root, 'scene.js'));
  await copyFile('pillars/shared/motion.js', join(root, 'motion.js'));
  for (const name of ['three.core.js', 'three.module.js']) {
    await copyFile('node_modules/three/build/' + name, join(root, 'vendor', name));
  }
  return import(pathToFileURL(join(root, 'lesson-lab.js')).href);
}

function snapshot(model) {
  const state = [];
  model.updateMatrixWorld(true);
  model.traverseVisible(node => {
    if (!node.isMesh) return;
    assert.ok(node.matrixWorld.elements.every(Number.isFinite));
    state.push([node.visible, node.material.color.getHex(), ...node.matrixWorld.elements]);
  });
  assert.ok(state.length > 2);
  return state;
}

test('each topic has three distinct model states at every difficulty', async context => {
  const { buildLessonExhibit } = await loadModels(context);
  const lessons = JSON.parse(await readFile('pillars/learn/lessons.json', 'utf8'));
  for (const lesson of lessons) {
    for (const level of ['easy', 'medium', 'hard']) {
      const { model, animate } = buildLessonExhibit(lesson.id, level);
      const steps = lesson.levels[level]?.steps || lesson.frames;
      assert.equal(steps.length, 3);
      const states = steps.map((description, index) => {
        assert.ok(description.trim());
        animate(index / 2);
        return JSON.stringify(snapshot(model));
      });
      assert.equal(new Set(states).size, 3, lesson.id + ' ' + level);
    }
  }
});

test('every topic changes its 3D model and gameplay actions across difficulties', async context => {
  const { buildLessonExhibit } = await loadModels(context);
  const lessons = JSON.parse(await readFile('pillars/learn/lessons.json', 'utf8'));
  for (const lesson of lessons) {
    const levelSnapshots = ['easy', 'medium', 'hard'].map((level) => {
      const { model, animate, actions, hud } = buildLessonExhibit(lesson.id, level);
      assert.ok(actions.length >= 2, `${lesson.id} ${level} needs interactive game actions`);
      animate(0.5);
      const info = hud(0.5, { primary: 0, secondary: 0, toggle: false, pulse: 0, burst: 0 });
      assert.ok(info.mission.trim() && info.readout.trim(), `${lesson.id} ${level} needs HUD readout`);
      return JSON.stringify(snapshot(model));
    });
    assert.equal(new Set(levelSnapshots).size, 3, `${lesson.id} should vary visually across easy, medium, and hard`);
  }
});

test('topics use diverse art styles and require solving real goals instead of random click XP', async context => {
  const { buildLessonExhibit } = await loadModels(context);
  const lessons = JSON.parse(await readFile('pillars/learn/lessons.json', 'utf8'));
  const styles = new Set();
  for (const lesson of lessons) {
    for (const level of ['easy', 'medium', 'hard']) {
      const exhibit = buildLessonExhibit(lesson.id, level);
      styles.add(exhibit.artStyle);
      const initial = exhibit.getStatus();
      assert.equal(initial.solved, false, `${lesson.id} ${level} should start unsolved`);
      assert.equal(initial.score, 0, `${lesson.id} ${level} should start at 0 score`);
    }
  }
  assert.ok(styles.size >= 5, `Expected at least 5 distinct art styles, got: ${[...styles].join(', ')}`);

  // Verify wrong move gives mistake feedback and zero win score (no free XP on wrong clicks).
  const techEasy = buildLessonExhibit('technology', 'easy');
  const bad = techEasy.interact('send');
  assert.equal(bad.event, 'mistake');
  assert.equal(techEasy.getStatus().solved, false);
  assert.equal(techEasy.getStatus().score, 0);

  // Verify solving the real sequence wins and awards score + rank.
  techEasy.reset();
  techEasy.interact('open');
  techEasy.interact('type');
  const win = techEasy.interact('send');
  assert.equal(win.event, 'win');
  assert.equal(techEasy.getStatus().solved, true);
  assert.equal(techEasy.getStatus().score, 100);
  assert.equal(techEasy.getStatus().rank, 'S');
});
