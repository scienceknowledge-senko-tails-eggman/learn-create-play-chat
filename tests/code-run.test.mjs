/*
 * Create Pillar — Code runner tests
 * What it does: Runs JavaScript programs in a pretend worker to check timers, promises, Stop and endless printing.
 * Branch: pillar/create (merges to main)
 * Connects to: pillars/create/code-run.js, pillars/create/python-worker.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

let workers = [];

class PretendWorker {
  constructor(address) {
    this.listeners = { message: [], error: [] };
    this.isClosed = false;
    this.timers = [];
    workers.push(this);
    const keepTimer = start => (...values) => { const timer = start(...values); this.timers.push(timer); return timer; };
    const inside = createContext({
      console: {}, performance, setTimeout: keepTimer(setTimeout), setInterval: keepTimer(setInterval), clearTimeout,
      addEventListener() {},
      postMessage: data => { if (!this.isClosed) for (const listener of this.listeners.message) listener({ data }); },
    });
    inside.self = inside;
    setTimeout(async () => runInContext(await address.text(), inside));
  }
  addEventListener(name, listener) { this.listeners[name].push(listener); }
  removeEventListener(name, listener) { this.listeners[name] = this.listeners[name].filter(other => other !== listener); }
  terminate() {
    this.isClosed = true;
    this.timers.forEach(clearTimeout);
  }
}

// The address is the program itself here, because Node has no worker addresses.
globalThis.Worker = PretendWorker;
const realAddress = [URL.createObjectURL, URL.revokeObjectURL];
URL.createObjectURL = blob => blob;
URL.revokeObjectURL = () => {};
test.after(() => { [URL.createObjectURL, URL.revokeObjectURL] = realAddress; });
const { runCode } = await import('../pillars/create/code-run.js');

function run(code, afterStart = () => {}) {
  workers = [];
  const result = { printed: [], errors: [] };
  return new Promise(resolve => {
    const program = runCode('javascript', code, [], {
      onStatus() {}, onDraw() {},
      onPrint: text => result.printed.push(text),
      onError: text => result.errors.push(text),
      onDone: details => resolve({ ...result, ...details, isClosed: workers[0].isClosed }),
    });
    afterStart(program);
  });
}

test('timers and promises finish before the program is done', async () => {
  const result = await run(`
    print('start');
    setTimeout(() => print('timer'), 40);
    const wait = time => new Promise(ready => setTimeout(ready, time));
    (async () => { await wait(30); await wait(30); print('promise'); })();
    let count = 0;
    const repeat = setInterval(() => { print(count); if (++count === 3) clearInterval(repeat); }, 5);
  `);
  assert.deepEqual(result.printed.sort(), ['0', '1', '2', 'promise', 'start', 'timer']);
  assert.equal(result.stopped, false);
  assert.ok(result.isClosed, 'a finished run must not leave a worker behind');
});

test('Stop says that the program was stopped and closes its worker', async () => {
  const result = await run("setInterval(() => print('tick'), 5);", program => setTimeout(program.stop, 60));
  assert.ok(result.printed.length > 1);
  assert.equal(result.stopped, true);
  assert.ok(result.isClosed);
});

test('a program that prints a lot waits between groups and loses no lines', async () => {
  const start = performance.now();
  const { printed } = await run('for (let i = 0; i < 1000; i++) print(i);');
  assert.equal(printed.length, 1000);
  assert.equal(printed.at(-1), '999');
  assert.ok(performance.now() - start > 180, 'the page needs time between groups of lines');
});

test('Python runs as the main program and shows text without a line ending', () => {
  const source = readFileSync(new URL('../pillars/create/python-worker.js', import.meta.url), 'utf8');
  assert.match(source, /namespace\.set\('__name__', '__main__'\)/);
  assert.match(source, /\.finally\(\(\) => python\.runPython\('_lcpc_show_unfinished_lines\(\)'\)\)/);
});

test('debug builds capture arguments and locals without changing branches or output', async () => {
  const { compileScript } = await import('../pillars/create/code-compiler.mjs');
  const { code, hook } = compileScript(`let score = 3
function add(points) {
  if (points) score += points
  else score = 0
  print(score)
}
add(4)`, true);
  const steps = [];
  const output = [];
  await new Promise((resolve, reject) => runCode('javascript', code, [], {
    hook, onStep: step => steps.push(step), onError: reject, onDone: resolve,
    onPrint: text => output.push(text),
  }));
  assert.deepEqual(output, ['7']);
  const frame = steps.find(step => step.line === 5);
  assert.equal(frame.label, 'add');
  assert.equal(new Map(frame.values).get('score'), '7');
  assert.equal(new Map(frame.values).get('points'), '4');
});

test('debug previews show lists and plain objects without calling getters, and name top-level frames main', async () => {
  const { compileScript } = await import('../pillars/create/code-compiler.mjs');
  const { code, hook } = compileScript(`let touched = 0;
const scores = [10, 20, 30];
const hero = { hp: 5, name: "Robin" };
Object.defineProperty(hero, "trap", { enumerable: true, get() { touched++; return 99; } });
print(touched);`, true);
  const steps = [];
  const output = [];
  await new Promise((resolve, reject) => runCode('javascript', code, [], {
    hook, onStep: step => steps.push(step), onError: reject, onDone: resolve,
    onPrint: text => output.push(text),
  }));
  assert.deepEqual(output, ['0'], 'inspecting variables must never run a getter');
  const lastFrame = steps.at(-1);
  const values = new Map(lastFrame.values);
  assert.equal(values.get('scores'), '[10, 20, 30]');
  assert.equal(values.get('hero'), '{hp: 5, name: "Robin"}');

  // Verify the Chrome top-level stack frame format ("at blob:...") maps to "main", not "at".
  const source = readFileSync(new URL('../pillars/create/code-run.js', import.meta.url), 'utf8');
  assert.match(source, /replace\(\/\^at\\\\b\\\\s\*\/, ''\)/);
});
