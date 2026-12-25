/**
 * What it does: Owns one private compile or debug session and closes all its workers.
 * Branch: pillar/create
 * Connects to: ./code-debugger.js, ./compiler-worker.js, ./python-worker.js, ./code-run.js
 */
import { runCode } from './code-run.js';

const LOAD_LIMIT = 60000;
const RUN_LIMIT = 20000;
const MAX_STEPS = 500;
const MAX_OUTPUT = 12000;
const MAX_PROBLEMS = 40;
// The last place Python names in an error, for example: File "main.py", line 3
const PYTHON_LINE = /File "main\.py", line (\d+)/g;

export function inspectProgram(program, complete) {
  const { code, language, answers, debug } = program;
  const started = performance.now();
  const report = { notices: [], steps: [], output: '', truncated: false };
  let worker;
  let runner;
  let timer;
  let finished = false;

  function finish(problem) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    worker?.terminate();
    runner?.stop();
    if (problem) report.notices.push({ error: true, text: problem });
    report.elapsed = Math.round(performance.now() - started);
    complete(report);
  }

  function limit(milliseconds) {
    clearTimeout(timer);
    timer = setTimeout(() => finish('Time limit reached. Showing the partial recording.'), milliseconds);
  }

  function record(step) {
    if (report.steps.length >= MAX_STEPS || !Number.isInteger(step.line)) return;
    const values = Array.isArray(step.values) ? step.values.slice(0, 20).filter(pair =>
      Array.isArray(pair) && typeof pair[0] === 'string' && typeof pair[1] === 'string') : [];
    const stack = Array.isArray(step.stack) ? step.stack.slice(0, 20).filter(name => typeof name === 'string') : [];
    report.steps.push({ line: step.line, stack, label: String(step.label).slice(0, 100), values,
      outputEnd: report.output.length });
  }

  // A program can print an error and continue, so an error message does not end the recording.
  function addProblem(text) {
    if (report.notices.length >= MAX_PROBLEMS) return;
    // The program's own words are shown as they are, never translated.
    const notice = { error: true, text: String(text), fromProgram: true };
    const pythonLine = [...notice.text.matchAll(PYTHON_LINE)].at(-1)?.[1];
    // After 500 steps the last recorded line is no longer where the program is.
    const lastLine = report.truncated ? undefined : report.steps.at(-1)?.line;
    const line = pythonLine ? Number(pythonLine) : lastLine;
    if (line) notice.line = line;
    report.notices.push(notice);
  }

  function print(text) {
    const remaining = MAX_OUTPUT - report.output.length;
    const line = String(text) + '\n';
    if (line.length > remaining) report.outputClipped = true;
    if (remaining) report.output += line.slice(0, remaining);
  }

  function compiled(result) {
    report.notices = result.notices;
    report.listing = result.listing;
    report.compileTime = Math.round(performance.now() - started);
    report.units = result.statements ?? result.elements;
    if (!debug || report.notices.some(notice => notice.error) || language === 'html') {
      finish();
      return;
    }
    limit(RUN_LIMIT);
    if (language === 'javascript') {
      worker.terminate();
      runner = runCode(language, result.code, answers, {
        hook: result.hook, onStep: record, onPrint: print,
        onError: addProblem, onDone: () => finish(),
        onTruncated: () => { report.truncated = true; },
        onDraw: () => { report.drew = true; },
      });
    }
  }

  function receivePython(message) {
    switch (message.kind) {
      case 'ready': worker.postMessage({ kind: 'inspect', code, answers, debug }); break;
      case 'compiled': compiled(message); break;
      case 'step': record(message); break;
      case 'print': print(message.text); break;
      case 'draw': report.drew = true; break;
      case 'truncated': report.truncated = true; break;
      case 'load-error': finish(message.text); break;
      case 'error': addProblem(message.text); break;
      case 'done': finish(); break;
    }
  }

  try {
    const python = language === 'python';
    worker = new Worker(python ? './python-worker.js' : './compiler-worker.js');
    worker.onerror = event => finish(event.message || 'Could not start the compiler.');
    worker.onmessage = event => {
      try {
        if (python) receivePython(event.data);
        else compiled(event.data);
      } catch (error) { finish(error.message); }
    };
    limit(python ? LOAD_LIMIT : RUN_LIMIT);
    worker.postMessage(python ? { kind: 'load' } : { code, language, debug });
  } catch (error) {
    queueMicrotask(() => finish(error.message));
  }
  return () => finish('Stopped. Showing the partial recording.');
}

export function nextStop(steps, position, breakpoints) {
  const found = steps.findIndex((step, index) => index > position && breakpoints.has(step.line));
  return found < 0 ? steps.length - 1 : found;
}

// Over skips calls on this line. Out waits for the recorded caller to resume.
export function nextFrame(steps, position, leave) {
  const target = steps[position].stack.length - (leave ? 1 : 0);
  for (let i = position + 1; i < steps.length; i++) {
    if (steps[i].stack.length <= target) return i;
  }
  return steps.length - 1;
}
