/*
 * Create Pillar — Run code safely
 * What it does: Runs Python (Pyodide) and JavaScript in a separate worker, so a stuck loop
 * never freezes the page and Stop always works. Shows HTML & CSS in a sandboxed frame.
 * Code can print words, read answers for input(), and draw shapes and emojis on a canvas.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-studio.js, ./python-worker.js
 */

const RUN_LIMIT_MS = 20000;
// How long to wait after the last line or timer, so finished promises and their errors still arrive.
const QUIET_MS = 20;
// A program that prints without end waits a little between groups of messages, so the page stays usable.
// python-worker.js has the same two numbers.
const GROUP_SIZE = 200;
const GROUP_MS = 50;

// The helpers JavaScript code can use: print(), input(), and draw.*.
function javascriptPrelude(answers) {
  return `
const lcpcAnswers = ${JSON.stringify(answers)};
let lcpcGroupStart = 0;
let lcpcGroupCount = 0;
const lcpcSend = (kind, details) => {
  if (performance.now() - lcpcGroupStart > ${GROUP_MS}) { lcpcGroupStart = performance.now(); lcpcGroupCount = 0; }
  if (++lcpcGroupCount > ${GROUP_SIZE}) {
    while (performance.now() - lcpcGroupStart <= ${GROUP_MS}) { /* Let the page catch up. */ }
    lcpcGroupStart = performance.now();
    lcpcGroupCount = 1;
  }
  postMessage({ kind, ...details });
};
// The program is finished when its code has run and no timers are left.
const lcpcTimers = new Set();
const lcpcWait = self.setTimeout.bind(self);
const lcpcRepeat = self.setInterval.bind(self);
const lcpcStopTimer = self.clearTimeout.bind(self);
const lcpcFinishWhenQuiet = () => lcpcWait(() => { if (!lcpcTimers.size) lcpcSend('done', {}); }, ${QUIET_MS});
self.setTimeout = (action, wait, ...values) => {
  const timer = lcpcWait(() => {
    lcpcTimers.delete(timer);
    lcpcFinishWhenQuiet();
    action(...values);
  }, wait);
  lcpcTimers.add(timer);
  return timer;
};
self.setInterval = (action, wait, ...values) => {
  const timer = lcpcRepeat(() => action(...values), wait);
  lcpcTimers.add(timer);
  return timer;
};
self.clearTimeout = self.clearInterval = timer => {
  lcpcStopTimer(timer);
  if (lcpcTimers.delete(timer)) lcpcFinishWhenQuiet();
};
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

// Read simple values only. Inspecting an object must never call its getters or toString.
function recorder(hook) {
  if (!hook) return '';
  return `
const ${hook} = (() => {
  let count = 0;
  const formatLeaf = value => {
    const kind = typeof value;
    if (kind === 'string') return JSON.stringify(value.slice(0, 60));
    if (value === null || ['boolean', 'number', 'undefined'].includes(kind)) return String(value);
    return '[' + kind + ']';
  };
  const formatValue = value => {
    const kind = typeof value;
    if (kind === 'string') return JSON.stringify(value.slice(0, 100));
    if (value === null || ['boolean', 'number', 'undefined'].includes(kind)) return String(value);
    if (Array.isArray(value)) {
      const items = [];
      for (let i = 0; i < Math.min(value.length, 6); i++) {
        const entry = Object.getOwnPropertyDescriptor(value, i);
        items.push(entry && 'value' in entry ? formatLeaf(entry.value) : '[empty]');
      }
      if (value.length > 6) items.push('…');
      return ('[' + items.join(', ') + ']').slice(0, 100);
    }
    if (kind === 'object') {
      const maker = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(value) || {}, 'constructor')?.value;
      const name = typeof maker === 'function' && maker !== Object
        ? String(Object.getOwnPropertyDescriptor(maker, 'name')?.value || 'object').slice(0, 40) : '';
      const keys = Object.keys(value);
      if (name && !keys.length) return '[' + name + ']';
      const pairs = [];
      for (const key of keys.slice(0, 5)) {
        const entry = Object.getOwnPropertyDescriptor(value, key);
        if (entry && 'value' in entry) pairs.push(key + ': ' + formatLeaf(entry.value));
      }
      if (keys.length > 5) pairs.push('…');
      return ((name && name + ' ') + '{' + pairs.join(', ') + '}').slice(0, 100);
    }
    return '[' + kind + ']';
  };
  return (line, label, readers) => {
    if (++count > 500) {
      if (count === 501) lcpcSend('truncated', {});
      return;
    }
    const values = [];
    for (const [name, read] of readers) {
      try {
        values.push([name, formatValue(read())]);
      } catch { /* This variable has not been assigned yet. */ }
    }
    // Browsers format stack frames differently. Keep only function names from this worker.
    const frames = String(new Error().stack || '').split('\\n').filter(frame => frame.includes('blob:'));
    const stack = frames.slice(1, 21).map(frame => {
      const prefix = frame.slice(0, frame.indexOf('blob:')).trim();
      return prefix.replace(/^at\\b\\s*/, '').replace(/\\s*\\($/, '').replace(/@$/, '').trim() || 'main';
    });
    lcpcSend('step', { line, label, values, stack });
  };
})();`;
}

function runJavaScript(code, answers, handlers) {
  const source = `${javascriptPrelude(answers)}${recorder(handlers.hook)}\ntry {\n${code}\n} catch (error) { lcpcSend('error', { text: String(error) }); }\nlcpcFinishWhenQuiet();`;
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
  pythonWorker.postMessage({ kind: 'load' });
  return pythonReady;
}

// Runs code and calls handlers.onPrint, onError, onDraw, and onDone. Returns a stop function.
// onDone gets { stopped: true } when the code was stopped before it finished.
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

  function finish(stopped = false) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    // The Python worker stays loaded for the next run, so stop listening to it.
    worker?.removeEventListener('message', listen);
    // Each JavaScript run has its own worker, so close it instead of leaving it running.
    if (language === 'javascript') worker?.terminate();
    handlers.onDone({ stopped });
  }

  function listen(event) {
    const message = event.data || {};
    if (message.kind === 'step') handlers.onStep?.(message);
    else if (message.kind === 'truncated') handlers.onTruncated?.();
    else if (message.kind === 'print') handlers.onPrint(String(message.text));
    else if (message.kind === 'error') handlers.onError(String(message.text));
    else if (message.kind === 'draw') handlers.onDraw(message.shape, message.values);
    else if (message.kind === 'done') finish();
  }

  function stop() {
    if (worker) worker.terminate();
    // A stopped Python worker has to load again next time.
    if (worker && worker === pythonWorker) pythonWorker = null;
    finish(true);
  }

  const errorHandlers = { ...handlers, onDone: () => finish() };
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
