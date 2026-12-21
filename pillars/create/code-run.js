/*
 * Create Pillar — Run code safely
 * What it does: Runs Python (Pyodide) and JavaScript in a separate worker, so a stuck loop
 * never freezes the page and Stop always works. Shows HTML & CSS in a sandboxed frame.
 * Code can print words, read answers for input(), and draw shapes and emojis on a canvas.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-studio.js, ./python-worker.js
 */

// Pyodide runs Python in the browser. On Vercel it is served through the same address
// (see vercel.json), because the site only allows scripts from itself.
const PYODIDE_VERSION = '0.29.5';
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const RUN_LIMIT_MS = 20000;

function pyodideAddress() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return local ? PYODIDE_CDN : new URL('/vendor/pyodide/', location.origin).href;
}

// The helpers JavaScript code can use: print(), input(), and draw.*.
function javascriptPrelude(answers) {
  return `
const lcpcAnswers = ${JSON.stringify(answers)};
const lcpcSend = (kind, details) => postMessage({ kind, ...details });
const lcpcFormat = value => typeof value === 'string' ? value : (() => { try { return JSON.stringify(value); } catch { return String(value); } })();
const print = (...values) => lcpcSend('print', { text: values.map(lcpcFormat).join(' ') });
const input = (question = '') => { if (question) print(question); return lcpcAnswers.length ? lcpcAnswers.shift() : ''; };
const prompt = input;
console.log = print;
console.info = print;
console.warn = (...values) => lcpcSend('print', { text: '⚠️ ' + values.map(lcpcFormat).join(' ') });
console.error = (...values) => lcpcSend('error', { text: values.map(lcpcFormat).join(' ') });
const lcpcShape = shape => (...values) => lcpcSend('draw', { shape, values });
const draw = {
  background: lcpcShape('background'), circle: lcpcShape('circle'), rect: lcpcShape('rect'),
  line: lcpcShape('line'), text: lcpcShape('text'), emoji: lcpcShape('emoji'), clear: lcpcShape('clear'),
};
self.addEventListener('unhandledrejection', event => lcpcSend('error', { text: String(event.reason) }));
`;
}

function runJavaScript(code, answers, handlers) {
  const source = `${javascriptPrelude(answers)}\ntry {\n${code}\n} catch (error) { lcpcSend('error', { text: String(error) }); }\nlcpcSend('done', {});`;
  const address = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(address);
  URL.revokeObjectURL(address);
  worker.addEventListener('error', event => {
    event.preventDefault();
    handlers.onError(event.message || 'This code has a mistake the browser could not read.');
    handlers.onDone();
  });
  return worker;
}

let pythonWorker = null;
let pythonReady = null;

function startPython(onStatus) {
  if (pythonWorker) return pythonReady;
  pythonWorker = new Worker('./python-worker.js');
  pythonReady = new Promise((resolve, reject) => {
    const listen = event => {
      if (event.data?.kind === 'ready') {
        pythonWorker.removeEventListener('message', listen);
        resolve(pythonWorker);
      } else if (event.data?.kind === 'load-error') {
        pythonWorker.removeEventListener('message', listen);
        pythonWorker.terminate();
        pythonWorker = null;
        reject(new Error(event.data.text));
      }
    };
    pythonWorker.addEventListener('message', listen);
  });
  onStatus('Getting Python ready. The first time takes a little while…');
  pythonWorker.postMessage({ kind: 'load', address: pyodideAddress() });
  return pythonReady;
}

// Runs code and calls handlers.onPrint, onError, onDraw, and onDone. Returns a stop function.
export function runCode(language, code, answers, handlers) {
  let finished = false;
  let worker = null;
  let timer = 0;

  // The time limit starts when the code starts, not while Python is still loading.
  function startTimer() {
    timer = setTimeout(() => {
      if (finished) return;
      handlers.onError('Stopped after 20 seconds. Is there a loop that never ends?');
      stop();
    }, RUN_LIMIT_MS);
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    // The Python worker stays loaded for the next run, so stop listening to it.
    worker?.removeEventListener('message', listen);
    handlers.onDone();
  }

  function listen(event) {
    const message = event.data || {};
    if (message.kind === 'print') handlers.onPrint(String(message.text));
    else if (message.kind === 'error') handlers.onError(String(message.text));
    else if (message.kind === 'draw') handlers.onDraw(message.shape, message.values);
    else if (message.kind === 'done') finish();
  }

  function stop() {
    if (worker) worker.terminate();
    // A stopped Python worker has to load again next time.
    if (worker && worker === pythonWorker) pythonWorker = null;
    finish();
  }

  const errorHandlers = { ...handlers, onDone: finish };
  if (language === 'javascript') {
    worker = runJavaScript(code, answers, errorHandlers);
    worker.addEventListener('message', listen);
    startTimer();
  } else if (language === 'python') {
    startPython(handlers.onStatus).then(ready => {
      if (finished) return;
      worker = ready;
      worker.addEventListener('message', listen);
      handlers.onStatus('Running…');
      worker.postMessage({ kind: 'run', code, answers });
      startTimer();
    }).catch(error => {
      handlers.onError(error.message);
      finish();
    });
  } else {
    finish();
  }
  return { stop };
}

const CANVAS_WIDTH = 400;
const CANVAS_HEIGHT = 300;

function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function colour(value, fallback) {
  return typeof value === 'string' && value.length < 40 ? value : fallback;
}

// Draws one shape from the code on the output canvas.
export function drawShape(canvas, shape, values = []) {
  const context = canvas.getContext('2d');
  const [first, second, third, fourth, fifth] = values;
  context.save();
  if (shape === 'clear') {
    context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else if (shape === 'background') {
    context.fillStyle = colour(first, '#ffffff');
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else if (shape === 'circle') {
    context.fillStyle = colour(fourth, '#ff5ea8');
    context.beginPath();
    context.arc(number(first, 200), number(second, 150), Math.abs(number(third, 20)), 0, Math.PI * 2);
    context.fill();
  } else if (shape === 'rect') {
    context.fillStyle = colour(fifth, '#5ec8ff');
    context.fillRect(number(first, 0), number(second, 0), number(third, 40), number(fourth, 40));
  } else if (shape === 'line') {
    context.strokeStyle = colour(fifth, '#ffffff');
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(number(first, 0), number(second, 0));
    context.lineTo(number(third, 100), number(fourth, 100));
    context.stroke();
  } else if (shape === 'text' || shape === 'emoji') {
    const size = shape === 'emoji' ? Math.min(200, Math.abs(number(fourth, 32))) : 20;
    context.font = `${size}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = colour(fourth, '#ffffff');
    context.fillText(String(third ?? '').slice(0, 200), number(first, 200), number(second, 150));
  }
  context.restore();
}

export { CANVAS_WIDTH, CANVAS_HEIGHT };
