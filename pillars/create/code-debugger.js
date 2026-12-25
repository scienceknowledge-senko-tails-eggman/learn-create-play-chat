/**
 * What it does: Shows local diagnostics, recorded steps, watches and breakpoint controls.
 * Branch: pillar/create
 * Connects to: ./terminal.html, ./code-inspection.js, ./code-studio.js
 */
import { inspectProgram, nextFrame, nextStop } from './code-inspection.js';
import { reviewCode } from './code-coach.mjs';
import { t } from './i18n.js';

function entries(field) {
  return field.value.split(',').map(value => value.trim()).filter(Boolean);
}

function lineStops(field) {
  return new Set(entries(field).map(Number).filter(line => Number.isInteger(line) && line > 0));
}

const lineLabel = line => t('Line {number}', { number: line });

// A hint like "Quality · Duplicate key" is translated part by part.
function hintText({ text, fields, fromProgram }) {
  return fromProgram ? text : text.split(' · ').map(part => t(part, fields)).join(' · ');
}

export function createDebugger(byName, getLanguage, positionOf) {
  const panel = document.getElementById('debug');
  const input = byName('input');
  const status = byName('debug-status');
  const breakpoints = byName('breakpoints');
  const watches = byName('watches');
  const slider = byName('position');
  const diagnostics = byName('diagnostics');
  let source;
  let report;
  let cancel;
  let position = 0;
  let language;

  function show() {
    panel.open = true;
    panel.scrollIntoView({ block: 'start' });
  }

  function buttons() {
    const page = getLanguage() === 'html';
    byName('compile').disabled = Boolean(cancel);
    byName('debug').disabled = Boolean(cancel) || page;
    byName('cancel-debug').disabled = !cancel;
    byName('ask-debug').disabled = !report;
    byName('replay').hidden = page;
    byName('build').hidden = !report?.listing;
    byName('listing').textContent = report?.listing || '';
    byName('timeline').hidden = !report?.steps.length;
  }

  function reset() {
    const changed = language !== getLanguage();
    if (!changed && (source === undefined || source === input.value)) return;
    if (changed) breakpoints.value = watches.value = '';
    language = getLanguage();
    source = undefined;
    cancel?.();
    cancel = report = null;
    diagnostics.replaceChildren();
    byName('debug-output').hidden = true;
    byName('frame').textContent = '';
    status.textContent = language === 'html' ? t('Compile checks markup and styles. Use Run for a preview.') : '';
    buttons();
  }

  function jump(line) {
    const lines = input.value.split('\n');
    if (!Number.isInteger(line) || line < 1 || line > lines.length) return;
    const start = lines.slice(0, line - 1).reduce((total, text) => total + text.length + 1, 0);
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, start + lines[line - 1].length);
    const editor = byName('editor');
    editor.scrollTop = positionOf(start).top - editor.clientHeight / 3;
    editor.scrollIntoView({ block: 'nearest' });
  }

  function replay(index) {
    if (!report?.steps.length) return;
    const steps = report.steps;
    position = Math.max(0, Math.min(index, steps.length - 1));
    slider.max = steps.length - 1;
    slider.value = position;
    byName('back').disabled = position === 0;
    byName('continue').disabled = byName('step').disabled = position === steps.length - 1;
    const { line, label, stack, values, outputEnd } = steps[position];
    byName('over').disabled = !stack.length || position === steps.length - 1;
    byName('out').disabled = stack.length < 2 || position === steps.length - 1;
    const callers = [label, ...stack.slice(1)].reverse().join(' → ');
    const locals = new Map(values);
    const selected = entries(watches);
    const names = selected.length ? selected : [...locals.keys()];
    const rows = names.map(name => name + ' = ' + (locals.get(name) ?? t('unavailable')));
    const code = source.split('\n')[line - 1] || '';
    byName('frame').textContent = [
      (position + 1) + ' / ' + steps.length + '  ·  ' + callers + '  ·  ' + lineLabel(line),
      code, ...rows, report.output.slice(0, outputEnd),
    ].join('\n');
  }

  function advance(from) {
    replay(nextStop(report.steps, from, lineStops(breakpoints)));
  }

  function display(result) {
    if (source === undefined) return;
    report = result;
    cancel = null;
    buttons();
    const titles = new Map([['python', 'Python bytecode'], ['javascript', 'JavaScript statement map'], ['html', 'Page elements']]);
    byName('build-title').textContent = t(titles.get(language)) + ' · ' + t('up to 500 entries');
    const failed = result.notices.some(notice => notice.error);
    const summary = [failed ? t('Check the messages below.') : t('Compiled'),
      result.elapsed + ' ms ' + t('including startup')];
    if (result.compileTime !== undefined && result.steps.length) {
      summary.push((result.elapsed - result.compileTime) + ' ms ' + t('recording'));
    }
    if (result.units !== undefined) summary.push(result.units + ' ' + t(language === 'html' ? 'elements' : 'statements'));
    if (result.steps.length) {
      const counts = new Map();
      for (const step of result.steps) counts.set(step.line, (counts.get(step.line) || 0) + 1);
      const [line, visits] = [...counts].sort((left, right) => right[1] - left[1])[0];
      summary.push(t('Most visits') + ' · ' + lineLabel(line) + ' × ' + visits);
      if (lineStops(breakpoints).size) advance(-1);
      else replay(0);
    }
    if (result.truncated) summary.push(t('Only the first 500 steps were recorded.'));
    if (result.drew) summary.push(t('Use Run to see drawings.'));
    status.textContent = summary.join(' · ');
    showMessages(result);
  }

  function showMessages(result) {
    const tips = reviewCode(source, language).tips;
    for (const notice of [...result.notices, ...tips]) {
      const item = document.createElement(notice.line ? 'button' : 'p');
      item.textContent = hintText(notice);
      if (notice.line) {
        item.type = 'button';
        item.className = 'tool-button';
        item.textContent = lineLabel(notice.line) + ' · ' + item.textContent;
        item.onclick = () => jump(notice.line);
      }
      diagnostics.append(item);
    }
    const output = byName('debug-output');
    output.hidden = !result.output;
    output.textContent = t('Final output') + '\n' + result.output + (result.outputClipped ? '…' : '');
  }

  function start(debug) {
    if (cancel) return;
    reset();
    if (language === 'html') debug = false;
    report = null;
    source = input.value;
    diagnostics.replaceChildren();
    byName('debug-output').hidden = true;
    status.textContent = t(debug ? 'Recording steps…' : 'Compiling…');
    const answers = byName('answers').value.split('\n').filter(Boolean);
    cancel = inspectProgram({ code: source, language, debug, answers }, display);
    buttons();
  }

  function toggle() {
    const line = input.value.slice(0, input.selectionStart).split('\n').length;
    const stops = lineStops(breakpoints);
    if (stops.has(line)) stops.delete(line);
    else stops.add(line);
    breakpoints.value = [...stops].sort((left, right) => left - right).join(', ');
  }

  byName('compile').onclick = () => start(false);
  byName('debug').onclick = () => start(true);
  byName('cancel-debug').onclick = () => cancel?.();
  byName('toggle-break').onclick = toggle;
  byName('jump').onclick = () => {
    const current = report?.steps?.[position];
    if (current) jump(current.line);
  };
  byName('back').onclick = () => replay(position - 1);
  byName('step').onclick = () => replay(position + 1);
  byName('over').onclick = () => replay(nextFrame(report.steps, position, false));
  byName('out').onclick = () => replay(nextFrame(report.steps, position, true));
  byName('continue').onclick = () => advance(position);
  slider.oninput = () => replay(Number(slider.value));
  watches.oninput = () => replay(position);
  byName('ask-debug').onclick = () => {
    const first = report?.notices?.[0];
    const message = first ? (first.line ? `Line ${first.line} · ${first.text}` : first.text) : status.textContent;
    const task = document.getElementById('task');
    const question = 'Help me understand this ' + language + ' result: ' + message;
    task.value = [task.value, question].filter(Boolean).join('\n').slice(0, task.maxLength);
    globalThis.dispatchEvent(new Event('lcpc:debug-question'));
    task.focus();
  };
  input.addEventListener('input', reset);
  reset();
  return { show, reset, start };
}
