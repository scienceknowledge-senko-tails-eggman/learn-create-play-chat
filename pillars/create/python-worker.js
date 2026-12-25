/*
 * Create Pillar — Python worker
 * What it does: Loads Pyodide (Python for the browser) once, then runs Code Studio programs.
 * print() output, input() answers, and draw.* shapes go back to the page as messages.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-run.js
 */

// Pyodide runs Python in the browser. On Vercel it is served through the same address
// (see vercel.json), because the site only allows scripts from itself. The worker picks the
// address itself, so a message can never point it somewhere else.
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/';
const PYODIDE_ADDRESS = ['localhost', '127.0.0.1'].includes(self.location.hostname)
  ? PYODIDE_CDN : new URL('/vendor/pyodide/', self.location.origin).href;

let python = null;
let answers = [];

// A program that prints without end waits a little between groups of messages, so the page stays usable.
// code-run.js has the same two numbers.
const GROUP_SIZE = 200;
const GROUP_MS = 50;
let groupStart = 0;
let groupCount = 0;

function send(kind, details = {}) {
  if (performance.now() - groupStart > GROUP_MS) {
    groupStart = performance.now();
    groupCount = 0;
  }
  groupCount += 1;
  if (groupCount > GROUP_SIZE) {
    while (performance.now() - groupStart <= GROUP_MS) { /* Let the page catch up. */ }
    groupStart = performance.now();
    groupCount = 1;
  }
  postMessage({ kind, ...details });
}

function drawing(shape) {
  return (...values) => send('draw', { shape, values: values.map(value => (value?.toJs ? value.toJs() : value)) });
}

async function load() {
  importScripts(PYODIDE_ADDRESS + 'pyodide.js');
  python = await self.loadPyodide({ indexURL: PYODIDE_ADDRESS });
  python.setStdout({ batched: text => send('print', { text }) });
  python.setStderr({ batched: text => send('error', { text }) });
  python.registerJsModule('draw', {
    background: drawing('background'), circle: drawing('circle'), rect: drawing('rect'),
    line: drawing('line'), text: drawing('text'), emoji: drawing('emoji'), clear: drawing('clear'),
  });
  // input() reads the answers typed in the "Answers for input()" box, one per line.
  self.lcpcNextAnswer = () => (answers.length ? answers.shift() : '');
  python.runPython(`
import builtins, draw, js, os, sys
def _lcpc_input(question=""):
    if question:
        print(question)
    return js.lcpcNextAnswer()
builtins.input = _lcpc_input
builtins.draw = draw
def _lcpc_show_unfinished_lines():
    # print("Hi", end="") has no line ending, so it needs a push to show.
    for stream in (sys.stdout, sys.stderr):
        stream.flush()
        os.fsync(stream.fileno())
`);
}

self.addEventListener('message', async event => {
  // Only the page that started this worker can talk to it; a dedicated worker gets an empty origin.
  if (event.origin && event.origin !== self.location.origin) return;
  const message = event.data || {};
  if (message.kind === 'load') {
    try {
      await load();
      send('ready');
    } catch {
      send('load-error', { text: 'Python could not load. Check your internet connection and try again.' });
    }
  } else if (message.kind === 'run' && python) {
    answers = Array.isArray(message.answers) ? message.answers.map(String) : [];
    // Each run starts fresh, so old variables never surprise anyone.
    const namespace = python.globals.get('dict')();
    // So that the common line `if __name__ == "__main__":` works.
    namespace.set('__name__', '__main__');
    try {
      await python.runPythonAsync(String(message.code), { globals: namespace })
        .finally(() => python.runPython('_lcpc_show_unfinished_lines()'));
    } catch (error) {
      // Show only the last, most useful part of a Python error.
      const lines = String(error.message || error).trim().split('\n');
      send('error', { text: lines.slice(-3).join('\n') });
    } finally {
      namespace.destroy();
    }
    send('done');
  }
});
