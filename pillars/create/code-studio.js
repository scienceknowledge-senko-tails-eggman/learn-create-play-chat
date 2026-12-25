/*
 * Create Pillar — Code Studio
 * What it does: A beginner-friendly code editor next to the terminal and the AI helper.
 * Write Python, JavaScript, or HTML & CSS; run it; draw with code; paint and add emojis on
 * the code page; earn XP; and change fonts, colours, effects, and sounds. A friendly coach
 * suggests clear names and tidy code, and the AI can suggest clearer names (optional).
 * In a "Work together" room, everyone sees the same code, cursors, paint, and terminal live.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-languages.mjs, ./code-coach.mjs, ./code-run.js, ./helper-ai.js,
 *   ./terminal.js (shared terminal), deploy/vercel/activity.js (live rooms)
 */

import { createDebugger } from './code-debugger.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';
import { createHelperAi } from './helper-ai.js';
import { LANGUAGES, highlightTokens } from './code-languages.mjs';
import { reviewCode } from './code-coach.mjs';
import { CANVAS_HEIGHT, CANVAS_WIDTH, drawShape, runCode } from './code-run.js';

const SETTINGS_KEY = 'lcpc:code-studio-settings';
const FILES_KEY = 'lcpc:code-studio-files';
const PROGRESS_KEY = 'lcpc:code-studio-progress';
const MAX_CODE = 20000;
const INDENT = '    ';
const EMOJIS = ['⭐', '✨', '🎮', '🐍', '🚀', '🌈', '🎨', '🎵', '🏆', '💡', '❤️', '🔥', '😄', '🐱', '🐶', '🌟', '✅', '⚠️', '🧠', '🍕'];
const CURSOR_COLOURS = ['#ff5ea8', '#5ec8ff', '#ffd84d', '#7be07b', '#a78bfa', '#ffb347'];
const DEFAULT_SETTINGS = {
  fontSize: 18, font: 'mono', lineSpacing: 1.6, theme: 'arcade', cursorColour: '#ff5ea8',
  sparkles: true, combo: true, sounds: false, soundVolume: 0.3, coachLive: true,
};
const ACHIEVEMENTS = {
  firstRun: ['First run!', 'You ran your first program.'],
  tenRuns: ['Ten runs', 'You ran code 10 times.'],
  firstFix: ['Bug squasher', 'Your code worked after an error.'],
  artist: ['Code artist', 'You drew on the canvas with code.'],
  painter: ['Page painter', 'You painted on the code page.'],
  emoji: ['Emoji coder', 'You added an emoji to your code.'],
  beautiful: ['Beautiful code', 'Your code earned 5 stars from the coach.'],
  polyglot: ['Many languages', 'You ran code in 3 languages.'],
  together: ['Team coder', 'You coded together with someone.'],
};

// Plain-English help for the errors beginners meet most.
const FRIENDLY_ERRORS = [
  ['NameError', 'Python does not know this name yet. Check the spelling, or create it before you use it.'],
  ['SyntaxError', 'Something is written in a way the computer cannot read. Look for a missing bracket, quote, or colon.'],
  ['IndentationError', 'The spaces at the start of a line do not line up. Lines inside the same block need the same spaces.'],
  ['TypeError', 'Two kinds of values were mixed, like words and numbers. Try str() or int() to change one.'],
  ['ReferenceError', 'JavaScript does not know this name yet. Check the spelling, or create it with let or const.'],
  ['ZeroDivisionError', 'Dividing by zero is not possible. Check the number you divide by.'],
];

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Keep it for this visit. */ }
}

function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const root = document.querySelector('[data-code-studio]');
const settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY, {}) };
const files = readJson(FILES_KEY, {});
const progress = { xp: 0, runs: 0, languages: [], earned: [], ...readJson(PROGRESS_KEY, {}) };
const byName = name => root.querySelector(`[data-code="${name}"]`);

const editor = byName('editor');
const highlight = byName('highlight');
const input = byName('input');
const gutter = byName('gutter');
const paintCanvas = byName('paint');
const cursorLayer = byName('cursors');
const effectsLayer = byName('effects');
const output = byName('output');
const drawCanvas = byName('canvas');
const preview = byName('preview');
const answers = byName('answers');
const status = byName('status');
const languageSelect = byName('language');
const runButton = byName('run');
const stopButton = byName('stop');
const paintButton = byName('paint-toggle');
const coachList = byName('coach');
const starsNode = byName('stars');

// Rooms and saved settings can hold any text, so only a name from our own list is used.
const knownLanguage = name => Object.keys(LANGUAGES).find(key => key === name);

let language = knownLanguage(files.language) || 'python';
// False until the first program is in the editor, so the empty box is never saved over it.
let codeLoaded = false;
let running = null;
let lastRunFailed = false;
let combo = 0;
let comboTimer = 0;
let audio = null;
let together = null;
let painting = false;
let paintStroke = null;
const remoteCursors = new Map();

function say(message) {
  status.textContent = t(message);
}

/* ---------- Settings: fonts, colours, effects, and sounds ---------- */

function applySettings() {
  root.dataset.codeTheme = settings.theme;
  root.dataset.codeFont = settings.font;
  root.style.setProperty('--code-size', `${settings.fontSize}px`);
  root.style.setProperty('--code-line', String(settings.lineSpacing));
  root.style.setProperty('--code-caret', settings.cursorColour);
  for (const field of root.querySelectorAll('[data-setting]')) {
    const value = settings[field.dataset.setting];
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = String(value);
  }
  writeJson(SETTINGS_KEY, settings);
  refreshEditor();
}

for (const field of root.querySelectorAll('[data-setting]')) {
  field.addEventListener('input', () => {
    const key = field.dataset.setting;
    if (field.type === 'checkbox') settings[key] = field.checked;
    else if (field.type === 'range') settings[key] = Number(field.value);
    else settings[key] = field.value;
    applySettings();
    if (key === 'sounds' && settings.sounds) playSound('chime');
  });
}

function playSound(kind) {
  if (!settings.sounds) return;
  try {
    audio ??= new AudioContext();
    const now = audio.currentTime;
    const notes = {
      type: [[520 + Math.random() * 180, 0.03]],
      run: [[523, 0.08], [659, 0.08], [784, 0.12]],
      chime: [[880, 0.1], [1175, 0.14]],
      error: [[220, 0.15], [196, 0.2]],
      level: [[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.2]],
    }[kind] || [];
    let start = now;
    for (const [pitch, length] of notes) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = kind === 'error' ? 'triangle' : 'square';
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(settings.soundVolume * (kind === 'type' ? 0.25 : 0.5), start);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + length);
      start += length;
    }
  } catch {
    // Sound is optional; some browsers block it until the first tap.
  }
}

/* ---------- XP, levels, and achievements ---------- */

function levelFor(points) {
  return Math.floor(Math.sqrt(points / 25)) + 1;
}

function renderProgress() {
  const level = levelFor(progress.xp);
  const floor = (level - 1) ** 2 * 25;
  const next = level ** 2 * 25;
  byName('level').textContent = t('Level {level}', { level });
  byName('xp').textContent = t('{xp} XP', { xp: progress.xp });
  const bar = byName('xp-bar');
  bar.value = progress.xp - floor;
  bar.max = next - floor;
  byName('badges').textContent = progress.earned.map(key => ACHIEVEMENTS[key]?.[0]).filter(Boolean).join(' · ') || t('No badges yet. Run some code!');
}

function toast(title, detail) {
  const note = makeElement('div', 'code-toast');
  note.setAttribute('role', 'status');
  note.append(makeElement('strong', '', `🏅 ${t(title)}`), makeElement('span', '', t(detail)));
  root.append(note);
  setTimeout(() => note.remove(), 4200);
}

function gainXp(amount) {
  const before = levelFor(progress.xp);
  progress.xp += amount;
  if (levelFor(progress.xp) > before) {
    toast('Level up!', `You reached level ${levelFor(progress.xp)}.`);
    playSound('level');
    celebrate(40);
  }
  writeJson(PROGRESS_KEY, progress);
  renderProgress();
}

function earn(key) {
  if (progress.earned.includes(key)) return;
  progress.earned.push(key);
  toast(...ACHIEVEMENTS[key]);
  gainXp(15);
}

/* ---------- Editor ---------- */

function currentCode() {
  return input.value;
}

const SAVE_DELAY_MS = 300;
let pendingSave;
let pendingRefresh;
let acceptedCode = '';

function flushSave() {
  clearTimeout(pendingSave);
  pendingSave = undefined;
  writeJson(FILES_KEY, files);
}

globalThis.addEventListener('pagehide', () => {
  if (pendingSave !== undefined) flushSave();
});

function saveFile(defer = false) {
  if (!codeLoaded || (together && !together.host)) return;
  files[language] = input.value;
  files.language = language;
  clearTimeout(pendingSave);
  if (defer) pendingSave = setTimeout(flushSave, SAVE_DELAY_MS);
  else flushSave();
}

function measureFont() {
  const style = getComputedStyle(input);
  return `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

const measureContext = document.createElement('canvas').getContext('2d');

// Pixel position of a character index inside the code, for cursors and sparkles.
function positionOf(index) {
  const style = getComputedStyle(input);
  measureContext.font = measureFont();
  const before = input.value.slice(0, index).split('\n');
  const lineHeight = Number.parseFloat(style.lineHeight) || settings.fontSize * settings.lineSpacing;
  return {
    left: Number.parseFloat(style.paddingLeft) + measureContext.measureText(before.at(-1)).width,
    top: Number.parseFloat(style.paddingTop) + (before.length - 1) * lineHeight,
    height: lineHeight,
  };
}

let measuredFont;
let lineWidths = new Map();

function widestLine(lines) {
  const font = measureFont();
  if (font !== measuredFont) lineWidths.clear();
  measuredFont = font;
  measureContext.font = font;
  // Retain only lines still in the document.
  const currentWidths = new Map();
  let widest = 0;
  for (const line of lines) {
    const width = currentWidths.get(line) ?? lineWidths.get(line) ?? measureContext.measureText(line).width;
    currentWidths.set(line, width);
    widest = Math.max(widest, width);
  }
  lineWidths = currentWidths;
  return widest;
}

function sizeEditor() {
  const lines = input.value.split('\n');
  const widest = widestLine(lines);
  const style = getComputedStyle(input);
  const lineHeight = Number.parseFloat(style.lineHeight) || 28;
  const width = Math.max(editor.clientWidth - gutter.offsetWidth, widest + 80);
  const height = Math.max(editor.clientHeight, (lines.length + 2) * lineHeight + 24);
  for (const layer of [input.parentElement, input, highlight, cursorLayer, effectsLayer]) {
    layer.style.width = `${width}px`;
    layer.style.height = `${height}px`;
  }
  if (paintCanvas.width !== Math.ceil(width) || paintCanvas.height !== Math.ceil(height)) {
    paintCanvas.width = Math.ceil(width);
    paintCanvas.height = Math.ceil(height);
    renderPaint();
  }
  gutter.textContent = lines.map((_, index) => index + 1).join('\n');
}

export const debuggerPanel = createDebugger(byName, () => language, positionOf);

function refreshEditor() {
  debuggerPanel.reset();
  if (pendingRefresh !== undefined) cancelAnimationFrame(pendingRefresh);
  pendingRefresh = undefined;
  // Built from text nodes, so typed code can never become HTML.
  highlight.replaceChildren(...highlightTokens(input.value, language).map(token => (token.kind
    ? makeElement('span', `code-token-${token.kind}`, token.text)
    : document.createTextNode(token.text))));
  sizeEditor();
  renderRemoteCursors();
  if (settings.coachLive) renderCoach();
}

function setCode(code, { keepSelection = false } = {}) {
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = code;
  acceptedCode = input.value;
  if (keepSelection) input.setSelectionRange(Math.min(start, input.value.length), Math.min(end, input.value.length));
  refreshEditor();
}

function sparkle() {
  if (!settings.sparkles || motionIsReduced()) return;
  const spot = positionOf(input.selectionStart);
  const colours = CURSOR_COLOURS;
  for (let count = 0; count < 5; count += 1) {
    const dot = makeElement('span', 'code-spark');
    dot.style.left = `${spot.left}px`;
    dot.style.top = `${spot.top + spot.height / 2}px`;
    dot.style.setProperty('--spark-x', `${(Math.random() - 0.5) * 60}px`);
    dot.style.setProperty('--spark-y', `${(Math.random() - 0.8) * 50}px`);
    dot.style.background = colours[(combo + count) % colours.length];
    effectsLayer.append(dot);
    setTimeout(() => dot.remove(), 650);
  }
}

function bumpCombo() {
  if (!settings.combo) return;
  combo += 1;
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => {
    combo = 0;
    byName('combo').textContent = '';
  }, 1200);
  if (combo >= 5) byName('combo').textContent = `${t('Combo')} ×${combo}${combo >= 30 ? ' 🔥' : ''}`;
  if (combo % 50 === 0) gainXp(2);
}

input.addEventListener('input', () => {
  // Allow edits that shorten a larger program received from a room.
  if (input.value.length > MAX_CODE && input.value.length >= acceptedCode.length) {
    input.value = acceptedCode;
    say('Edit cancelled. Keep your program within 20,000 characters. Your previous code is unchanged.');
    return;
  }
  acceptedCode = input.value;
  if (pendingRefresh === undefined) pendingRefresh = requestAnimationFrame(refreshEditor);
  saveFile(true);
  together?.pushCode(input.value);
  sparkle();
  bumpCombo();
  playSound('type');
  if (/\p{Extended_Pictographic}/u.test(input.value)) earn('emoji');
});

function insertText(text) {
  if (input.readOnly) return;
  input.focus();
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
  input.dispatchEvent(new Event('input'));
}

input.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    startRun();
    return;
  }
  if (event.key === 'Escape') {
    // After Escape, Tab moves focus out of the editor instead of adding spaces.
    input.dataset.leave = '1';
    return;
  }
  if (event.key === 'Tab' && !input.dataset.leave && !input.readOnly) {
    event.preventDefault();
    insertText(INDENT);
    return;
  }
  delete input.dataset.leave;
  if (event.key === 'Enter' && !input.readOnly) {
    // Keep the same indentation on the new line, and add one level after ":" or "{".
    const lineStart = input.value.lastIndexOf('\n', input.selectionStart - 1) + 1;
    const line = input.value.slice(lineStart, input.selectionStart);
    const indent = line.match(/^ */)[0];
    const extra = /[:{[(]\s*$/.test(line) ? INDENT : '';
    event.preventDefault();
    insertText('\n' + indent + extra);
  }
});

for (const eventName of ['keyup', 'click', 'select']) {
  input.addEventListener(eventName, () => together?.pushCursor(input.selectionStart, input.selectionEnd));
}

/* ---------- Paint on the code page ---------- */

function paintStrokes() {
  if (together) return together.strokes();
  files.paint ??= {};
  files.paint[language] ??= [];
  return files.paint[language];
}

function renderPaint() {
  const context = paintCanvas.getContext('2d');
  context.clearRect(0, 0, paintCanvas.width, paintCanvas.height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of [...paintStrokes(), ...(paintStroke ? [paintStroke] : [])]) {
    if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) continue;
    context.strokeStyle = validColour(stroke.colour);
    const size = Number(stroke.size);
    context.lineWidth = Number.isFinite(size) ? Math.min(40, Math.max(1, size)) : 6;
    context.globalCompositeOperation = stroke.erase === true ? 'destination-out' : 'source-over';
    context.beginPath();
    let started = false;
    for (const point of stroke.points) {
      if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      if (started) context.lineTo(point[0], point[1]);
      else {
        context.moveTo(point[0], point[1]);
        started = true;
      }
    }
    if (started) context.stroke();
  }
  context.globalCompositeOperation = 'source-over';
}

function setPainting(turnOn) {
  painting = turnOn && !input.readOnly;
  root.classList.toggle('is-painting', painting);
  paintButton.setAttribute('aria-pressed', String(painting));
  byName('paint-tools').hidden = !painting;
  say(painting ? 'Paint mode: draw on the code page. Your code still runs. Press Paint again to type.' : '');
}

paintButton.addEventListener('click', () => setPainting(!painting));

paintCanvas.addEventListener('pointerdown', event => {
  if (!painting) return;
  paintCanvas.setPointerCapture(event.pointerId);
  paintStroke = {
    colour: byName('paint-colour').value,
    size: Number(byName('paint-size').value),
    erase: byName('paint-erase').checked,
    points: [[event.offsetX, event.offsetY]],
  };
});
paintCanvas.addEventListener('pointermove', event => {
  if (!paintStroke) return;
  paintStroke.points.push([Math.round(event.offsetX), Math.round(event.offsetY)]);
  if (paintStroke.points.length > 400) paintStroke.points.shift();
  renderPaint();
});
paintCanvas.addEventListener('pointerup', () => {
  if (!paintStroke) return;
  const stroke = paintStroke;
  paintStroke = null;
  if (together) together.addStroke(stroke);
  else {
    const strokes = paintStrokes();
    strokes.push(stroke);
    if (strokes.length > 200) strokes.shift();
    writeJson(FILES_KEY, files);
  }
  renderPaint();
  earn('painter');
});
byName('paint-clear').addEventListener('click', () => {
  if (together) together.clearStrokes();
  else {
    paintStrokes().length = 0;
    writeJson(FILES_KEY, files);
  }
  renderPaint();
});

/* ---------- Emojis ---------- */

const emojiTray = byName('emoji-tray');
for (const emoji of EMOJIS) {
  const button = makeElement('button', 'code-emoji', emoji);
  button.type = 'button';
  button.setAttribute('aria-label', t('Insert {emoji}', { emoji }));
  button.addEventListener('click', () => insertText(emoji));
  emojiTray.append(button);
}

/* ---------- Coach and AI names ---------- */

function renderCoach() {
  const review = reviewCode(input.value, language);
  starsNode.textContent = '★'.repeat(review.stars) + '☆'.repeat(5 - review.stars);
  starsNode.setAttribute('aria-label', t('{stars} out of 5 stars', { stars: review.stars }));
  coachList.replaceChildren(...(review.tips.length
    ? review.tips.map(tip => makeElement('li', '', t(tip.text, tip.fields)))
    : [makeElement('li', '', t('Beautiful! Clear names, tidy lines, and helpful comments. ✨'))]));
  return review;
}

const askAi = createHelperAi(byName('ai-provider'));
byName('ai-names').addEventListener('click', async () => {
  const button = byName('ai-names');
  const answer = byName('ai-answer');
  button.disabled = true;
  answer.textContent = t('Asking the AI…');
  try {
    const result = await askAi(input.value.slice(0, 1500) || '(empty)', 'names');
    answer.textContent = result.reply;
  } catch (error) {
    answer.textContent = t(error.message);
  } finally {
    button.disabled = false;
  }
});

/* ---------- Running code ---------- */

function friendly(text) {
  const match = FRIENDLY_ERRORS.find(([name]) => text.includes(name));
  return match ? `${text}\n💡 ${t(match[1])}` : text;
}

const MAX_OUTPUT_LINES = 300;
// The room shows at most 4,000 characters of one message (see receive below).
const MAX_SHARED_TEXT = 3000;
const SHARE_DELAY_MS = 50;
let pendingScroll;
let unsharedLines = null;
let shareTimer;

function logLine(text, kind = 'print', { share = true } = {}) {
  const line = makeElement('pre', `code-output-line is-${kind}`, text);
  line.dir = 'auto';
  output.append(line);
  while (output.childElementCount > MAX_OUTPUT_LINES) output.firstElementChild.remove();
  // Measuring the page is slow, so scroll once per frame instead of once per line.
  pendingScroll ??= requestAnimationFrame(() => {
    pendingScroll = undefined;
    output.scrollTop = output.scrollHeight;
  });
  if (share && together) shareLine(text, kind);
}

// Lines printed close together go to the room as one message.
function shareLine(text, kind) {
  const isSameGroup = unsharedLines?.kind === kind && unsharedLines.text.length + text.length < MAX_SHARED_TEXT;
  if (isSameGroup) {
    unsharedLines.text += '\n' + text;
    return;
  }
  shareLinesNow();
  unsharedLines = { type: 'line', kind, text };
  shareTimer = setTimeout(shareLinesNow, SHARE_DELAY_MS);
}

function shareLinesNow() {
  clearTimeout(shareTimer);
  if (unsharedLines) together?.shareOutput(unsharedLines);
  unsharedLines = null;
}

function shapeOnCanvas(shape, values, { share = true } = {}) {
  drawShape(drawCanvas, shape, values);
  if (share) together?.shareOutput({ type: 'draw', shape, values });
}

function finishRun({ failed = false, stopped = false } = {}) {
  running = null;
  runButton.disabled = false;
  stopButton.disabled = true;
  root.classList.remove('is-running');
  if (failed) {
    playSound('error');
    if (!motionIsReduced()) {
      editor.classList.remove('is-shaking');
      void editor.offsetWidth;
      editor.classList.add('is-shaking');
    }
    lastRunFailed = true;
    say('The code stopped with a message. Read the tip in the output.');
    return;
  }
  // Only a program that reached its end earns XP.
  if (stopped) {
    say('Stopped.');
    return;
  }
  playSound('run');
  celebrate(18);
  gainXp(10);
  progress.runs += 1;
  if (!progress.languages.includes(language)) progress.languages.push(language);
  earn('firstRun');
  if (progress.runs >= 10) earn('tenRuns');
  if (progress.languages.length >= 3) earn('polyglot');
  if (lastRunFailed) earn('firstFix');
  if (renderCoach().stars === 5 && input.value.trim()) earn('beautiful');
  lastRunFailed = false;
  writeJson(PROGRESS_KEY, progress);
  say('Done! ✨');
}

function startRun() {
  if (running) return;
  const code = currentCode();
  output.replaceChildren();
  shareLinesNow();
  together?.shareOutput({ type: 'reset' });
  drawShape(drawCanvas, 'clear');
  preview.hidden = language !== 'html';
  drawCanvas.hidden = language === 'html';
  if (language === 'html') {
    preview.srcdoc = code;
    together?.shareOutput({ type: 'html', code });
    logLine(t('Your page is showing below. Scripts do not run here, so the page stays safe.'), 'info');
    finishRun();
    return;
  }
  runButton.disabled = true;
  stopButton.disabled = false;
  root.classList.add('is-running');
  say('Running…');
  let failed = false;
  let drew = false;
  const answerList = answers.value.split('\n').filter(line => line.length);
  running = runCode(language, code, answerList, {
    onStatus: message => say(message),
    onPrint: text => logLine(text),
    onError: text => {
      failed = true;
      logLine(friendly(text), 'error');
    },
    onDraw: (shape, values) => {
      drew = true;
      shapeOnCanvas(shape, values);
    },
    onDone: ({ stopped }) => {
      if (drew && !stopped) earn('artist');
      finishRun({ failed, stopped });
    },
  });
}

runButton.addEventListener('click', startRun);
stopButton.addEventListener('click', () => {
  running?.stop();
  logLine(t('Stopped.'), 'info');
});

function celebrate(pieces) {
  if (!settings.sparkles || motionIsReduced()) return;
  const area = byName('celebration');
  for (let count = 0; count < pieces; count += 1) {
    const piece = makeElement('span', 'code-confetti');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = CURSOR_COLOURS[count % CURSOR_COLOURS.length];
    piece.style.animationDelay = `${Math.random() * 0.3}s`;
    area.append(piece);
    setTimeout(() => piece.remove(), 1600);
  }
}

/* ---------- Languages and starters ---------- */

function chooseLanguage(wanted, { fromRoom = false } = {}) {
  const next = knownLanguage(wanted);
  if (!next) return;
  // While watching a room, the language follows the others.
  if (together && input.readOnly && !fromRoom) return;
  // The old language's code is saved first, so it never lands in the new language's file.
  saveFile();
  const isOtherLanguage = next !== language;
  language = next;
  languageSelect.value = next;
  byName('language-hint').textContent = t(LANGUAGES[next].hint);
  byName('file-name').textContent = LANGUAGES[next].file;
  preview.hidden = next !== 'html';
  drawCanvas.hidden = next === 'html';
  if (!together) {
    setCode(files[next] ?? LANGUAGES[next].starter);
    codeLoaded = true;
    files.language = next;
    writeJson(FILES_KEY, files);
  } else {
    if (!fromRoom) together.setLanguage(next);
    // The host has the saved programs, so the host opens the new language's program for everyone.
    if (together.host && isOtherLanguage) {
      setCode(files[next] ?? LANGUAGES[next].starter);
      together.pushCode(input.value);
      saveFile();
    }
  }
  refreshEditor();
  renderPaint();
}

for (const [key, details] of Object.entries(LANGUAGES)) languageSelect.add(new Option(details.label, key));
languageSelect.addEventListener('change', () => chooseLanguage(languageSelect.value));
byName('starter').addEventListener('click', () => {
  if (input.value.trim() && !window.confirm(t('Replace your code with the starter example?'))) return;
  setCode(LANGUAGES[language].starter);
  input.dispatchEvent(new Event('input'));
});

/* ---------- Live collaboration (used by the Work together room) ---------- */

function renderRemoteCursors() {
  cursorLayer.replaceChildren();
  for (const cursor of remoteCursors.values()) {
    const length = input.value.length;
    const start = positionOf(Math.min(cursor.start, length));
    const caret = makeElement('span', 'code-remote-caret');
    caret.style.left = `${start.left}px`;
    caret.style.top = `${start.top}px`;
    caret.style.height = `${start.height}px`;
    caret.style.setProperty('--peer-colour', cursor.colour);
    const label = makeElement('span', 'code-remote-name', cursor.name);
    caret.append(label);
    cursorLayer.append(caret);
    if (cursor.end > cursor.start && cursor.end <= length) {
      const end = positionOf(cursor.end);
      if (end.top === start.top) {
        const mark = makeElement('span', 'code-remote-selection');
        mark.style.left = `${start.left}px`;
        mark.style.top = `${start.top}px`;
        mark.style.width = `${Math.max(2, end.left - start.left)}px`;
        mark.style.height = `${start.height}px`;
        mark.style.setProperty('--peer-colour', cursor.colour);
        cursorLayer.append(mark);
      }
    }
  }
}

function validColour(value) {
  // A colour like "#ff5ea8".
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : CURSOR_COLOURS[0];
}

const WATCHING = 'Watching: you can see the code and cursors. The host can let you type.';

function setEditable(allowed) {
  input.readOnly = !allowed;
  languageSelect.disabled = !allowed;
  byName('starter').disabled = !allowed;
  paintButton.disabled = !allowed;
  root.classList.toggle('is-watching', !allowed);
  if (!allowed) setPainting(false);
  byName('room-mode').textContent = together
    ? t(allowed ? 'Coding together: everyone can type. Coloured cursors show who is where.' : WATCHING)
    : '';
}

// Called by deploy/vercel/activity.js when someone joins or creates a room on this page.
export const codeStudio = {
  connect({ doc, host, send }) {
    const code = doc.getText('code');
    const meta = doc.getMap('meta');
    const paint = doc.getArray('paint');
    const terminalLine = doc.getText('terminal');
    // Everyone's own program is saved before the room's code takes its place.
    saveFile();
    const ownLanguage = language;
    const ownStrokes = paintStrokes().slice(-200);
    let pushing = false;

    function writeText(text, value) {
      const previous = text.toString();
      let start = 0;
      while (start < value.length && previous[start] === value[start]) start += 1;
      let oldEnd = previous.length;
      let newEnd = value.length;
      while (oldEnd > start && newEnd > start && previous[oldEnd - 1] === value[newEnd - 1]) {
        oldEnd -= 1;
        newEnd -= 1;
      }
      doc.transact(() => {
        if (oldEnd > start) text.delete(start, oldEnd - start);
        if (newEnd > start) text.insert(start, value.slice(start, newEnd));
      });
    }

    together = {
      host,
      pushCode(value) {
        if (input.readOnly) return;
        pushing = true;
        writeText(code, value);
        pushing = false;
      },
      pushCursor(start, end) {
        send({ kind: 'code-cursor', start, end, colour: settings.cursorColour }, false);
      },
      strokes: () => paint.toArray(),
      addStroke(stroke) {
        paint.push([stroke]);
        while (paint.length > 200) paint.delete(0, 1);
      },
      clearStrokes() { paint.delete(0, paint.length); },
      setLanguage(next) { meta.set('language', next); },
      shareOutput(entry) {
        if (!input.readOnly || host) send({ kind: 'code-output', entry }, true);
      },
      shareTerminal(entry) { send({ kind: 'code-terminal', entry }, true); },
      writeTerminal(value) { writeText(terminalLine, value); },
    };

    code.observe(event => {
      if (pushing) return;
      // Keep my own cursor in the same place while others type.
      const selection = [input.selectionStart, input.selectionEnd];
      let shift = 0;
      let index = 0;
      for (const change of event.changes.delta) {
        if (change.retain) index += change.retain;
        if (change.insert) {
          if (index < selection[0]) shift += change.insert.length;
          index += change.insert.length;
        }
        if (change.delete && index < selection[0]) shift -= Math.min(change.delete, selection[0] - index);
      }
      input.value = code.toString();
      acceptedCode = input.value;
      input.setSelectionRange(Math.max(0, selection[0] + shift), Math.max(0, selection[1] + shift));
      refreshEditor();
    });
    meta.observe(() => {
      const next = meta.get('language');
      if (next && next !== language) chooseLanguage(next, { fromRoom: true });
    });
    paint.observe(() => renderPaint());
    terminalLine.observe(() => {
      const field = document.getElementById('terminal-command');
      if (field && field.value !== terminalLine.toString()) field.value = terminalLine.toString();
    });

    if (host) {
      doc.transact(() => {
        meta.set('language', language);
        writeText(code, input.value);
        paint.push(ownStrokes);
      });
    } else {
      input.value = '';
      acceptedCode = '';
    }
    setEditable(host);
    refreshEditor();
    earn('together');
    this.restore = () => {
      together = null;
      remoteCursors.clear();
      setEditable(true);
      if (host) {
        saveFile();
        refreshEditor();
        renderPaint();
      } else {
        // The editor still shows the room's code, so do not save it as this person's own program.
        codeLoaded = false;
        chooseLanguage(ownLanguage);
      }
      this.restore = null;
    };
  },
  setEditable(allowed) {
    if (together && !together.host) setEditable(allowed);
  },
  receive(packet, peerId, peerName) {
    if (!together) return;
    if (packet.kind === 'code-cursor' && Number.isInteger(packet.start) && Number.isInteger(packet.end)) {
      let colour = validColour(packet.colour);
      // Two people with the same caret colour would look alike, so give the other person a different one.
      if (colour.toLowerCase() === settings.cursorColour.toLowerCase()) {
        const number = [...peerId].reduce((total, letter) => total + letter.charCodeAt(0), 0);
        colour = CURSOR_COLOURS.filter(choice => choice !== colour)[number % (CURSOR_COLOURS.length - 1)];
      }
      remoteCursors.set(peerId, { start: packet.start, end: packet.end, colour, name: peerName });
      renderRemoteCursors();
    } else if (packet.kind === 'code-output' && packet.entry && typeof packet.entry === 'object') {
      const entry = packet.entry;
      if (entry.type === 'reset') {
        output.replaceChildren();
        drawShape(drawCanvas, 'clear');
      } else if (entry.type === 'line' && typeof entry.text === 'string') {
        logLine(entry.text.slice(0, 4000), ['print', 'error', 'info'].includes(entry.kind) ? entry.kind : 'print', { share: false });
      } else if (entry.type === 'draw' && typeof entry.shape === 'string' && Array.isArray(entry.values)) {
        shapeOnCanvas(entry.shape, entry.values.slice(0, 6), { share: false });
      } else if (entry.type === 'html' && typeof entry.code === 'string') {
        preview.srcdoc = entry.code.slice(0, MAX_CODE);
      }
    } else if (packet.kind === 'code-terminal' && packet.entry && typeof packet.entry.text === 'string') {
      globalThis.dispatchEvent(new CustomEvent('lcpc:terminal-remote', {
        detail: { text: packet.entry.text.slice(0, 6000), echo: packet.entry.echo === true, name: peerName },
      }));
    }
  },
  removePeer(peerId) {
    remoteCursors.delete(peerId);
    renderRemoteCursors();
  },
  disconnect() {
    this.restore?.();
  },
};

// The terminal tells the room what ran, so everyone sees the same terminal.
globalThis.addEventListener('lcpc:terminal-output', event => {
  if (!together || event.detail?.remote) return;
  together.shareTerminal({ text: String(event.detail.text), echo: Boolean(event.detail.echo) });
});
document.getElementById('terminal-command')?.addEventListener('input', event => {
  together?.writeTerminal(event.target.value);
});

// Terminal commands for the code: run, lang, coach, starter.
export function codeCommand(command, argument) {
  if (command === 'run') {
    startRun();
    return t('Running your {language} code…', { language: LANGUAGES[language].label });
  }
  if (command === 'lang') {
    const next = Object.keys(LANGUAGES).find(key => key === argument.trim().toLowerCase() || LANGUAGES[key].label.toLowerCase() === argument.trim().toLowerCase());
    if (!next) return t('Choose one: python, javascript, html');
    if (input.readOnly) return t(WATCHING);
    chooseLanguage(next);
    return t('Now writing {language}.', { language: LANGUAGES[next].label });
  }
  if (command === 'coach') {
    const review = renderCoach();
    return `${'★'.repeat(review.stars)}${'☆'.repeat(5 - review.stars)}\n${review.tips.map(tip => '• ' + t(tip.text, tip.fields)).join('\n') || t('Beautiful code! ✨')}`;
  }
  if (command === 'starter') {
    if (input.readOnly) return t(WATCHING);
    setCode(LANGUAGES[language].starter);
    input.dispatchEvent(new Event('input'));
    return t('Loaded the starter example.');
  }
  return null;
}

drawCanvas.width = CANVAS_WIDTH;
drawCanvas.height = CANVAS_HEIGHT;
applySettings();
chooseLanguage(language);
renderProgress();
globalThis.addEventListener('resize', () => sizeEditor());
