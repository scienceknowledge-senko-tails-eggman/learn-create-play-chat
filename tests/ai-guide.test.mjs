/*
 * Tests — AI Guide
 * What it does: Checks the AI facts, the sums, the saved record, and that every text has a translation.
 * Branch: main
 * Connects to: site/explore/ai-*.js, site/explore/ai-*.json, site/explore/ai.html, prototype/i18n/ai/*.json
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import * as facts from '../site/explore/ai-facts.js';
import { makeAiRecord, readAiRecord } from '../site/explore/ai-record.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const guide = JSON.parse(read('site/explore/ai-tools.json'));
const lessons = JSON.parse(read('site/explore/ai-lessons.json'));
const [firstPlan] = lessons.plans;
const LAYERS = lessons.layers.map((layer) => layer.id);

const isLink = (link) => new URL(link).protocol === 'https:';
const hasDuplicates = (list) => new Set(list).size !== list.length;

function fakeStorage(start = {}) {
  const saved = new Map(Object.entries(start));
  return { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
}

/** Ticks every task of these steps, like a person would. */
const ticksFor = (plan, stepNumbers) => new Set(stepNumbers.flatMap((stepNumber) =>
  plan.steps[stepNumber].do.map((_, taskNumber) => facts.tickName(plan, stepNumber, taskNumber))));

test('every AI tool has complete facts', () => {
  assert.equal(hasDuplicates(guide.tools.map((tool) => tool.id)), false);
  for (const tool of guide.tools) {
    assert.ok(tool.name && tool.maker && tool.good && tool.care, tool.id);
    assert.ok(LAYERS.includes(tool.layer), `${tool.id}: layer`);
    assert.ok([1, 2, 3].includes(tool.level), `${tool.id}: level`);
    assert.ok(tool.jobs.length && tool.jobs.every((job) => guide.jobs[job]), `${tool.id}: jobs`);
    assert.ok(guide.brainChoice[tool.brains], `${tool.id}: brains`);
    assert.ok(tool.plans.length && tool.plans.every((plan) => plan.name && plan.price >= 0), `${tool.id}: plans`);
    assert.ok(isLink(tool.link), `${tool.id}: link`);
  }
  // Nobody should choose a task and find an empty list.
  for (const job of Object.keys(guide.jobs)) assert.ok(facts.filterTools(guide.tools, { job }).length, job);
});

test('every brain has a size and a price or a download', () => {
  for (const brain of [...guide.cloudBrains, ...guide.homeBrains]) {
    assert.ok(['strong', 'medium', 'small'].includes(brain.size), brain.name);
    assert.ok(isLink(brain.link), brain.name);
  }
  for (const brain of guide.cloudBrains) assert.ok(brain.read > 0 && brain.write >= brain.read, brain.name);
  for (const brain of guide.homeBrains) assert.ok(brain.download > 0 && brain.memory > brain.download, brain.name);
});

test('every plan has 4 steps of 3 small tasks and every setting has 3 examples', () => {
  for (const plan of lessons.plans) {
    assert.equal(plan.steps.length, 4, plan.id);
    for (const step of plan.steps) {
      assert.equal(step.do.length, 3, step.name);
      assert.ok(step.why && step.done && step.minutes > 0 && [1, 2, 3].includes(step.effort), step.name);
    }
  }
  for (const setting of lessons.settings) assert.equal(setting.levels.length, 3, setting.id);
  assert.equal(lessons.layers.length, 5);
});

test('the filters work together and keep A–Z order', () => {
  const names = facts.filterTools(guide.tools, {}).map((tool) => tool.name);
  assert.equal(names.length, guide.tools.length);
  assert.deepEqual(names, names.toSorted((left, right) => left.localeCompare(right, 'en')));
  const found = facts.filterTools(guide.tools, { job: 'answers', layer: 'app', price: 'free' });
  assert.ok(found.length);
  for (const tool of found) assert.ok(tool.jobs.includes('answers') && tool.layer === 'app' && facts.hasFreePlan(tool), tool.id);
});

test('prices and costs add up', () => {
  const plans = [{ price: 0 }, { price: 20 }, { price: 8 }];
  assert.equal(facts.cheapestPaid({ plans }), 8);
  assert.equal(facts.cheapestPaid({ plans: [{ price: 0 }] }), undefined);
  // 100 pages are about 80,000 pieces of words.
  assert.equal(facts.writingPrice({ write: 25 }, 100), 2);
  assert.equal(facts.monthlyTotal([{ price: 8 }, { price: 20 }]), 28);
  assert.equal(facts.yearlyTotal([{ price: 8 }, { price: 20 }]), 336);
});

test('two paid apps for the same job are pointed out once', () => {
  const tools = [
    { id: 'one', layer: 'app', jobs: ['answers'] }, { id: 'two', layer: 'app', jobs: ['music', 'answers'] },
    { id: 'three', layer: 'helper', jobs: ['answers'] }, { id: 'four', layer: 'app', jobs: ['pictures'] },
  ];
  const overlaps = facts.findOverlaps(tools.map((tool) => ({ tool: tool.id })), tools);
  assert.deepEqual(overlaps.map(({ first, second, job }) => [first.id, second.id, job]), [['one', 'two', 'answers']]);
  assert.deepEqual(facts.findOverlaps([{ tool: 'one' }, { tool: 'one' }], tools), []);
});

test('prices count as old after 60 days', () => {
  assert.equal(facts.pricesAreOld('2026-12-26', Date.parse('2027-01-26')), false);
  assert.equal(facts.pricesAreOld('2026-12-26', Date.parse('2027-03-01')), true);
});

test('the guide always knows the next step and the minutes left', () => {
  const allMinutes = firstPlan.steps.reduce((sum, step) => sum + step.minutes, 0);
  assert.equal(facts.nextStep(firstPlan, new Set()), 0);
  assert.equal(facts.minutesLeft(firstPlan, new Set()), allMinutes);

  const oneDone = ticksFor(firstPlan, [0]);
  assert.equal(facts.nextStep(firstPlan, oneDone), 1);
  assert.equal(facts.minutesLeft(firstPlan, oneDone), allMinutes - firstPlan.steps[0].minutes);

  // A skipped step stays the next one.
  assert.equal(facts.nextStep(firstPlan, ticksFor(firstPlan, [0, 2, 3])), 1);

  const allDone = ticksFor(firstPlan, [0, 1, 2, 3]);
  assert.equal(facts.doneSteps(firstPlan, allDone), 4);
  assert.equal(facts.nextStep(firstPlan, allDone), 3);
  assert.equal(facts.minutesLeft(firstPlan, allDone), 0);
});

test('the place, note and costs are still there after closing the page', () => {
  const storage = fakeStorage();
  const memory = makeAiRecord(storage);
  memory.openPlan('first');
  memory.tick('first:0:0', true);
  memory.tick('money:0:0', true);
  memory.writeNote('Waiting for the code');
  assert.equal(memory.addCost({ name: ' Claude ', price: 20, tool: 'claude' }), true);
  assert.equal(memory.addCost({ name: ' ', price: 20 }), false);
  assert.equal(memory.addCost({ name: 'Wrong', price: -1 }), false);
  memory.setLimit(30);

  const later = readAiRecord(storage);
  assert.deepEqual([...later.ticks], ['first:0:0', 'money:0:0']);
  assert.deepEqual([later.plan, later.note, later.limit], ['first', 'Waiting for the code', 30]);
  assert.deepEqual(later.costs, [{ name: 'Claude', price: 20, tool: 'claude' }]);

  memory.restartPlan('first');
  memory.removeCost(0);
  assert.deepEqual([...readAiRecord(storage).ticks], ['money:0:0']);
  assert.deepEqual(readAiRecord(storage).costs, []);
});

test('damaged or blocked storage starts an empty record', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const empty = { ticks: new Set(), plan: '', note: '', costs: [], limit: 0 };
  assert.deepEqual(readAiRecord(blocked), empty);
  assert.doesNotThrow(() => makeAiRecord(blocked).tick('first:0:0', true));
  for (const damaged of ['{', 'null', '7', '{"ticks":4,"plan":[],"note":1,"costs":[{"name":"x","price":"9"}],"limit":-2}']) {
    assert.deepEqual(readAiRecord(fakeStorage({ 'one-step:ai-guide': damaged })), empty, damaged);
  }
});

test('every text of the guide is translated, and no old text is left in the word lists', () => {
  const scripts = readdirSync(new URL('../site/explore/', import.meta.url))
    .filter((name) => /^ai-.*\.js$/.test(name)).map((name) => read('site/explore/' + name)).join('\n');
  const page = read('site/explore/ai.html').split('<main')[1];
  const texts = new Set([...Object.values(guide.jobs), ...Object.values(guide.brainChoice)]);
  for (const { good, care } of guide.tools) texts.add(good).add(care);
  for (const { name, term, kitchen, what, good, question } of lessons.layers) [name, term, kitchen, what, good, question].forEach((text) => texts.add(text));
  for (const { name, term, kitchen, what, tip, levels } of lessons.settings) {
    [name, term, kitchen, what, tip, ...levels.flatMap((level) => [level.name, level.example])].forEach((text) => texts.add(text));
  }
  for (const { name, about, steps } of lessons.plans) {
    [name, about, ...steps.flatMap((step) => [step.name, step.why, step.done, ...step.do])].forEach((text) => texts.add(text));
  }
  // Finds the words between two tags, like >Compare<.
  for (const [, text] of page.matchAll(/>([^<>]+)</g)) if (text.trim()) texts.add(text.trim());

  const ownWords = JSON.parse(read('prototype/i18n/ai/es.json'));
  const allWords = { ...JSON.parse(read('prototype/i18n/es.json')), ...ownWords };
  assert.deepEqual([...texts].filter((text) => !allWords[text]), []);

  const shownByScripts = scripts.replaceAll("\\'", "'");
  assert.deepEqual(Object.keys(ownWords).filter((text) => !texts.has(text) && !shownByScripts.includes(`'${text}'`)), []);
});
