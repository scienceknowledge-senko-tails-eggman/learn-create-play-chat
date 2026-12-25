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

test('expanded security, quality, and performance checks catch common JavaScript mistakes', () => {
  const source = [
    'const maker = new Function("return 1");',
    'setTimeout("print(1)", 10);',
    'document.write(name);',
    'parent.postMessage("hi", "*");',
    'window.open("https://example.org", "_blank");',
    'if (score === NaN) print("bad");',
    'if (score === score) print("always");',
    'if (score = 5) print("assigned");',
    'const pair = { score: 1, score: 2 };',
    'switch (score) { case 1: break; case 1: break; }',
    'function early() { return 1; print("never"); }',
    'while (true) { work(); }',
    'for (const item of items) { const style = getComputedStyle(item); }',
  ].join('\n');
  const lines = compileScript(source).notices.map(item => item.line);
  for (let expected = 1; expected <= 13; expected++) {
    assert.ok(lines.includes(expected), `expected notice on line ${expected}`);
  }
  assert.equal(compileScript('while (true) { if (done) break; }').notices.length, 0);
});

test('HTML checks flag unsafe links, duplicate ids, missing frame titles, and survive style comments', () => {
  const report = checkPage([
    '<a href="javascript:alert(1)">Bad</a>',
    '<a href="vbscript:msgbox(1)">Also bad</a>',
    '<a href="data:text/html,hi">Data</a>',
    '<a href="https://example.org" target="_blank">Tab</a>',
    '<div id="box"></div><div id="box"></div>',
    '<iframe src="https://example.org"></iframe>',
    '<style><!-- comment -->p { color red; }</style>',
  ].join('\n'));
  const texts = report.notices.map(item => item.text);
  assert.equal(texts.filter(text => text.includes('javascript:')).length, 3);
  assert.ok(texts.some(text => text.includes('noopener')));
  assert.ok(texts.some(text => text.includes('Duplicate id')));
  assert.ok(texts.some(text => text.includes('title attribute')));
});

test('debugger instrumentation captures destructured, default, and catch variables plus arrow names and switch cases', () => {
  const source = [
    'const double = (value = 2, ...extras) => {',
    '  const { first } = { first: value };',
    '  const [second] = extras;',
    '  switch (first) {',
    '    case 2:',
    '      return first + second;',
    '  }',
    '};',
    'try { double(2, 3); } catch (problem) { print(problem); }',
  ].join('\n');
  const report = compileScript(source, true);
  assert.doesNotThrow(() => compileScript(report.code));
  assert.match(report.code, /"double",\[\["value",\(\)=>value\],\["extras",\(\)=>extras\],\["first",\(\)=>first\],\["second",\(\)=>second\]/);
  assert.match(report.code, /lcpcRecordStep\(6,"double"/);
  assert.match(report.code, /\["problem",\(\)=>problem\]/);
});
