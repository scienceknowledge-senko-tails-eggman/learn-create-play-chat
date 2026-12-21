/*
 * Create Pillar — Python worker
 * What it does: Loads Pyodide (Python for the browser) once, then runs Code Studio programs.
 * print() output, input() answers, and draw.* shapes go back to the page as messages.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-run.js
 */

let python = null;
let answers = [];

const send = (kind, details = {}) => postMessage({ kind, ...details });

function drawing(shape) {
  return (...values) => send('draw', { shape, values: values.map(value => (value?.toJs ? value.toJs() : value)) });
}

async function load(address) {
  importScripts(address + 'pyodide.js');
  python = await self.loadPyodide({ indexURL: address });
  python.setStdout({ batched: text => send('print', { text }) });
  python.setStderr({ batched: text => send('error', { text }) });
  python.registerJsModule('draw', {
    background: drawing('background'), circle: drawing('circle'), rect: drawing('rect'),
    line: drawing('line'), text: drawing('text'), emoji: drawing('emoji'), clear: drawing('clear'),
  });
  // input() reads the answers typed in the "Answers for input()" box, one per line.
  self.lcpcNextAnswer = () => (answers.length ? answers.shift() : '');
  python.runPython(`
import builtins, draw, js
def _lcpc_input(question=""):
    if question:
        print(question)
    return js.lcpcNextAnswer()
builtins.input = _lcpc_input
builtins.draw = draw
`);
}

self.addEventListener('message', async event => {
  const message = event.data || {};
  if (message.kind === 'load') {
    try {
      await load(String(message.address));
      send('ready');
    } catch {
      send('load-error', { text: 'Python could not load. Check your internet connection and try again.' });
    }
  } else if (message.kind === 'run' && python) {
    answers = Array.isArray(message.answers) ? message.answers.map(String) : [];
    // Each run starts fresh, so old variables never surprise anyone.
    const namespace = python.globals.get('dict')();
    try {
      await python.runPythonAsync(String(message.code), { globals: namespace });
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
