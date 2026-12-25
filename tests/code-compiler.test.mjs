import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScript, checkPage } from '../pillars/create/code-compiler.mjs';
import { LANGUAGES } from '../pillars/create/code-languages.mjs';
import { nextFrame, nextStop, inspectProgram } from '../pillars/create/code-inspection.js';

test('compile reads code without running it and locates syntax mistakes', () => {
  assert.equal(compileScript('throw Error("do not run")').statements, 1);
  assert.throws(() => compileScript('let total = 1;\nlet = ;'), error => error.loc.line === 2);
  assert.doesNotThrow(() => compileScript(compileScript(LANGUAGES.javascript.starter, true).code));
});

test('checks show review hints without treating quoted words as code', () => {
  const report = compileScript('const example = "eval";\nview.innerHTML = text;\nwhile (ready) { for (;;) break; }');
  assert.deepEqual(report.notices.map(item => item.line), [2, 3]);
  assert.equal(checkPage(LANGUAGES.html.starter).notices.length, 0);
  assert.ok(checkPage('<style>\np { color red; }\n</style>').notices.some(item => item.line === 2 && item.error));
  assert.ok(checkPage('<script>print(1)</script>').notices[0].text.includes('Security'));
});

test('breakpoints follow repeated loop visits and stop at the end', () => {
  const steps = [1, 2, 3, 2, 3, 4].map(line => ({ line }));
  const stops = new Set([2]);
  assert.equal(nextStop(steps, -1, stops), 1);
  assert.equal(nextStop(steps, 1, stops), 3);
  assert.equal(nextStop(steps, 3, stops), 5);
});

test('stopping compilation closes the worker and returns only one report', () => {
  let closed = false;
  const reports = [];
  globalThis.Worker = class {
    postMessage() {}
    terminate() { closed = true; }
  };
  try {
    const stop = inspectProgram({ language: 'python', code: 'print(1)' }, report => reports.push(report));
    stop();
    stop();
    assert.equal(closed, true);
    assert.equal(reports.length, 1);
    assert.match(reports[0].notices[0].text, /Stopped/);
  } finally {
    delete globalThis.Worker;
  }
});

test('step over skips a nested function and step out returns to the caller', () => {
  const steps = [1, 2, 3, 2, 1, 1].map(depth => ({ stack: Array(depth).fill('call') }));
  assert.equal(nextFrame(steps, 0, false), 4);
  assert.equal(nextFrame(steps, 1, false), 3);
  assert.equal(nextFrame(steps, 1, true), 4);
});

test('review distinguishes constant markup from inserted values and callback loops from nested loops', () => {
  const source = [
    'panel.innerHTML = `<b>Hello</b>`;',
    'panel.innerHTML = `<b>${name}</b>`;',
    'panel["innerHTML"] = text;',
    'for (const item of items) item.onclick = () => { for (const choice of choices) select(choice); };',
    'for (const item of items) for (const choice of choices) select(choice);',
  ].join('\n');
  assert.deepEqual(compileScript(source).notices.map(item => item.line), [2, 3, 5]);
});

test('many scripts cannot crowd out a later CSS error', () => {
  const report = checkPage('<script></script>\n'.repeat(50) + '<style>p { color red }</style>');
  assert.ok(report.notices.some(item => item.error && item.line === 51));
});

test('the debugger keeps the closest 20 names when a function shadows outer bindings', () => {
  const names = Array.from({ length: 30 }, (_, index) => 'name' + index).join(',');
  const report = compileScript('let ' + names + '; function play(score) { print(score); }', true);
  const body = report.code.split('function play(score)')[1];
  assert.match(body, /=>score/);
  assert.match(body, /=>name18\]/);
  assert.doesNotMatch(body, /=>name19\]/);
});

test('fixed HTML containing event handlers still gets a review warning', () => {
  const report = compileScript('panel.innerHTML = `<button onclick="run()">Go</button>`;');
  assert.match(report.notices[0].text, /Security/);
});
