/*
 * Create Pillar — Whiteboard
 * What it does: A drawing board with brushes, shapes, sticky notes and text. Also paints strokes for the Studio.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./studio-layers.js, ../learn/post-viewer.js
 */
import { t } from './i18n.js';

export const BOARD_WIDTH = 1600;
export const BOARD_HEIGHT = 1000;
const MAX_MARKS = 1500;
const MAX_POINTS = 600;

const BRUSHES = {
  pen: { name: 'Pen', icon: '✒️' },
  marker: { name: 'Marker', icon: '🖍️' },
  spray: { name: 'Spray', icon: '💨' },
  pixel: { name: 'Pixels', icon: '🟦' },
  glow: { name: 'Glow', icon: '✨' },
};
const SHAPES = {
  line: { name: 'Line', icon: '╱' }, arrow: { name: 'Arrow', icon: '➜' }, box: { name: 'Rectangle', icon: '▭' }, circle: { name: 'Circle', icon: '◯' },
};
const COLOURS = ['#1b1b2f', '#ff4d6d', '#ff9f1c', '#ffd23f', '#2ec27e', '#2f8dff', '#8b5cf6', '#ffffff'];

const steady = (seed) => {
  const wave = Math.sin(seed * 127.1) * 43758.5453;
  return wave - Math.floor(wave);
};

/* Draws one stroke. `share` from 0 to 1 draws only the first part, to show it being drawn. */
export function paintMark(context, mark, share = 1) {
  const { points, colour, size } = mark;
  if (!points?.length) return;
  const count = Math.max(1, Math.ceil((points.length / 2) * share));
  const pointAt = (i) => [points[i * 2], points[i * 2 + 1]];
  context.save();
  context.strokeStyle = context.fillStyle = colour;
  context.lineWidth = size;
  context.lineCap = context.lineJoin = 'round';
  if (mark.tool === 'note') {
    const [x, y] = pointAt(0);
    context.shadowColor = '#00000040';
    context.shadowBlur = 18;
    context.shadowOffsetY = 8;
    context.fillRect(x, y, 240, 190);
    context.shadowColor = 'transparent';
    context.fillStyle = '#1b1b2f';
    context.font = '600 25px system-ui, sans-serif';
    wrapText(context, mark.text, 206).slice(0, 5).forEach((line, i) => context.fillText(line, x + 17, y + 42 + i * 32));
  } else if (mark.tool === 'words') {
    const [x, y] = pointAt(0);
    context.font = `700 ${size * 6 + 16}px system-ui, sans-serif`;
    mark.text.split('\n').forEach((line, i) => context.fillText(line, x, y + i * (size * 7 + 18)));
  } else if (mark.tool === 'spray') {
    for (let i = 0; i < count; i++) {
      const [x, y] = pointAt(i);
      for (let j = 0; j < 14; j++) {
        const angle = steady(i * 31 + j) * Math.PI * 2;
        const reach = Math.sqrt(steady(i * 17 + j * 3)) * size * 2.2;
        context.globalAlpha = 0.45;
        context.fillRect(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, 2.4, 2.4);
      }
    }
  } else if (mark.tool === 'pixel') {
    const block = Math.max(6, size * 1.6);
    for (let i = 0; i < count; i++) {
      const [x, y] = pointAt(i);
      context.fillRect(Math.floor(x / block) * block, Math.floor(y / block) * block, block, block);
    }
  } else if (Object.hasOwn(SHAPES, mark.tool)) {
    const [x, y] = pointAt(0);
    const [endX, endY] = [x + (points.at(-2) - x) * share, y + (points.at(-1) - y) * share];
    context.beginPath();
    if (mark.tool === 'box') context.roundRect(Math.min(x, endX), Math.min(y, endY), Math.abs(endX - x), Math.abs(endY - y), 10);
    else if (mark.tool === 'circle') context.ellipse((x + endX) / 2, (y + endY) / 2, Math.abs(endX - x) / 2, Math.abs(endY - y) / 2, 0, 0, Math.PI * 2);
    else {
      context.moveTo(x, y);
      context.lineTo(endX, endY);
      if (mark.tool === 'arrow') {
        const angle = Math.atan2(endY - y, endX - x);
        const head = size * 3 + 14;
        for (const side of [-0.5, 0.5]) {
          context.moveTo(endX, endY);
          context.lineTo(endX - Math.cos(angle + side) * head, endY - Math.sin(angle + side) * head);
        }
      }
    }
    context.stroke();
  } else {
    if (mark.tool === 'marker') { context.globalAlpha = 0.45; context.lineWidth = size * 3; }
    if (mark.tool === 'glow') { context.shadowColor = colour; context.shadowBlur = size * 4; }
    context.beginPath();
    context.moveTo(...pointAt(0));
    // Curves through the middle of each pair of points give a smooth line.
    for (let i = 1; i < count; i++) {
      const [x, y] = pointAt(i - 1);
      const [nextX, nextY] = pointAt(i);
      context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    if (count === 1) context.lineTo(pointAt(0)[0] + 0.1, pointAt(0)[1]);
    context.stroke();
    if (mark.tool === 'glow') { context.strokeStyle = '#ffffff'; context.lineWidth = size * 0.4; context.shadowBlur = 0; context.stroke(); }
  }
  context.restore();
}

export function wrapText(context, text, width) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line ? line + ' ' + word : word;
      if (line && context.measureText(longer).width > width) { lines.push(line); line = word; }
      else line = longer;
    }
    lines.push(line);
  }
  return lines;
}

export function paintBoard(canvas, marks) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / BOARD_WIDTH, 0, 0, canvas.height / BOARD_HEIGHT, 0, 0);
  context.fillStyle = '#fffdf8';
  context.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
  context.fillStyle = '#d9d6e8';
  for (let x = 40; x < BOARD_WIDTH; x += 40) for (let y = 40; y < BOARD_HEIGHT; y += 40) context.fillRect(x - 1, y - 1, 2.4, 2.4);
  for (const mark of marks) paintMark(context, mark);
}

const boardWords = (marks) => marks.filter((mark) => mark.text).map((mark) => mark.text).join('. ');

export function createBoardView(root, marks) {
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_WIDTH;
  canvas.height = BOARD_HEIGHT;
  canvas.className = 'board-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('Whiteboard') + '. ' + boardWords(marks));
  paintBoard(canvas, marks);
  root.append(canvas);
  return { destroy: () => canvas.remove() };
}

/*
 * The drawing tools. `surface` receives pointer events, `toPoint` turns an event into drawing coordinates.
 * The whiteboard and the Studio both use this.
 */
export function createBrushes({ surface, toPoint, getMarks, setMarks, onPreview, extras = true }) {
  let tool = 'pen';
  let colour = COLOURS[0];
  let size = 6;
  let current = null;
  let undone = [];
  const bar = document.createElement('div');
  bar.className = 'brush-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', t('Drawing tools'));
  const makeTool = (id, { name, icon }) => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'brush-tool';
    choice.textContent = icon;
    choice.title = t(name);
    choice.setAttribute('aria-label', t(name));
    choice.dataset.tool = id;
    choice.addEventListener('click', () => { tool = id; showTool(); });
    return choice;
  };
  const tools = [...Object.entries(BRUSHES), ...Object.entries(SHAPES), ...(extras ? [['note', { name: 'Sticky note', icon: '🗒️' }], ['words', { name: 'Text', icon: 'T' }]] : []), ['erase', { name: 'Eraser', icon: '🧽' }]].map(([id, details]) => makeTool(id, details));
  const colours = COLOURS.map((value) => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'brush-colour';
    choice.style.setProperty('--brush-colour', value);
    choice.setAttribute('aria-label', t('Colour {colour}', { colour: value }));
    choice.addEventListener('click', () => { colour = value; showTool(); });
    return choice;
  });
  const anyColour = document.createElement('input');
  anyColour.type = 'color';
  anyColour.setAttribute('aria-label', t('Any colour'));
  anyColour.addEventListener('input', () => { colour = anyColour.value; showTool(); });
  const sizeLabel = document.createElement('label');
  sizeLabel.className = 'brush-size';
  const sizeInput = document.createElement('input');
  Object.assign(sizeInput, { type: 'range', min: 2, max: 40, value: size });
  sizeInput.addEventListener('input', () => { size = Number(sizeInput.value); });
  sizeLabel.append(t('Size'), sizeInput);
  const undo = document.createElement('button');
  const redo = document.createElement('button');
  undo.type = redo.type = 'button';
  undo.className = redo.className = 'brush-tool';
  undo.textContent = '↶';
  redo.textContent = '↷';
  undo.setAttribute('aria-label', t('Undo'));
  redo.setAttribute('aria-label', t('Redo'));
  undo.addEventListener('click', () => {
    const marks = getMarks();
    if (!marks.length) return;
    undone.push(marks.at(-1));
    setMarks(marks.slice(0, -1));
  });
  redo.addEventListener('click', () => { if (undone.length) setMarks([...getMarks(), undone.pop()]); });
  bar.append(...tools, ...colours, anyColour, sizeLabel, undo, redo);

  function showTool() {
    for (const choice of tools) choice.setAttribute('aria-pressed', String(choice.dataset.tool === tool));
    for (const choice of colours) choice.setAttribute('aria-pressed', String(choice.style.getPropertyValue('--brush-colour') === colour));
    anyColour.value = colour;
  }
  showTool();

  function add(mark) {
    undone = [];
    setMarks([...getMarks(), { id: crypto.randomUUID(), ...mark }].slice(-MAX_MARKS));
  }
  function eraseAt([x, y]) {
    const near = getMarks().findLast((mark) => {
      if (mark.tool === 'note') return x > mark.points[0] && x < mark.points[0] + 240 && y > mark.points[1] && y < mark.points[1] + 190;
      for (let i = 0; i < mark.points.length; i += 2) if (Math.hypot(mark.points[i] - x, mark.points[i + 1] - y) < 26 + mark.size) return true;
      return false;
    });
    if (near) setMarks(getMarks().filter((mark) => mark !== near));
  }
  function askWords(point) {
    const text = window.prompt(t(tool === 'note' ? 'What should the note say?' : 'What should the text say?'));
    if (!text?.trim()) return;
    add({ tool, colour: tool === 'note' ? (colour === COLOURS[0] ? '#ffe58a' : colour) : colour, size, text: text.trim().slice(0, 300), points: point.map(Math.round) });
  }
  const down = (event) => {
    if (event.button !== 0) return;
    const point = toPoint(event);
    if (!point) return;
    event.preventDefault();
    if (tool === 'note' || tool === 'words') { askWords(point); return; }
    surface.setPointerCapture(event.pointerId);
    if (tool === 'erase') { current = { erasing: true }; eraseAt(point); return; }
    current = { tool, colour, size, points: point.map(Math.round) };
    onPreview(current);
  };
  const move = (event) => {
    if (!current) return;
    const point = toPoint(event);
    if (!point) return;
    if (current.erasing) { eraseAt(point); return; }
    const [x, y] = point.map(Math.round);
    if (Object.hasOwn(SHAPES, current.tool)) current.points = [...current.points.slice(0, 2), x, y];
    else {
      const far = Math.hypot(current.points.at(-2) - x, current.points.at(-1) - y);
      if (far < 4 || current.points.length >= MAX_POINTS * 2) return;
      current.points.push(x, y);
    }
    onPreview(current);
  };
  const up = () => {
    const finished = current;
    current = null;
    if (finished && !finished.erasing) add(finished);
    onPreview(null);
  };
  surface.addEventListener('pointerdown', down);
  surface.addEventListener('pointermove', move);
  surface.addEventListener('pointerup', up);
  surface.addEventListener('pointercancel', up);
  return {
    bar,
    stamp(point) { if (tool === 'note' || tool === 'words') askWords(point); else add({ tool: Object.hasOwn(SHAPES, tool) || tool === 'erase' ? 'pen' : tool, colour, size, points: [...point, ...point].map(Math.round) }); },
    startLine(point) { current = { tool: tool === 'erase' ? 'pen' : tool, colour, size, points: point.map(Math.round) }; onPreview(current); },
    get drawing() { return Boolean(current); },
    follow(point) { if (current) { const [x, y] = point.map(Math.round); current.points = Object.hasOwn(SHAPES, current.tool) ? [...current.points.slice(0, 2), x, y] : [...current.points, x, y]; onPreview(current); } },
    finish: up,
    stop() {
      surface.removeEventListener('pointerdown', down);
      surface.removeEventListener('pointermove', move);
      surface.removeEventListener('pointerup', up);
      surface.removeEventListener('pointercancel', up);
    },
  };
}

/* A full whiteboard editor. Draw with a mouse, finger, pen or the keyboard. */
export function createBoardEditor(root, { marks = [], onChange }) {
  let saved = marks;
  let preview = null;
  let spot = [BOARD_WIDTH / 2, BOARD_HEIGHT / 2];
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_WIDTH;
  canvas.height = BOARD_HEIGHT;
  canvas.className = 'board-canvas is-editing';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', t('Whiteboard. Draw here, or move with the arrow keys and press Enter to start and finish a line.'));
  let showSpot = false;
  // Finished marks stay on their own picture, so drawing a new line does not draw all the old ones again.
  const finished = document.createElement('canvas');
  finished.width = BOARD_WIDTH;
  finished.height = BOARD_HEIGHT;
  let finishedMarks = null;
  function paintFinished() {
    if (finishedMarks === saved) return;
    const hasOneMore = finishedMarks?.length === saved.length - 1 && finishedMarks.every((mark, i) => mark === saved[i]);
    if (hasOneMore) paintMark(finished.getContext('2d'), saved.at(-1));
    else paintBoard(finished, saved);
    finishedMarks = saved;
  }
  function paintNow() {
    paintFinished();
    const context = canvas.getContext('2d');
    context.drawImage(finished, 0, 0);
    if (preview) paintMark(context, preview);
    if (!showSpot) return;
    context.strokeStyle = '#2f5bff';
    context.lineWidth = 4;
    context.beginPath();
    context.arc(...spot, 14, 0, Math.PI * 2);
    context.stroke();
  }
  function change(next) {
    saved = next;
    paintNow();
    onChange(saved);
  }
  const brushes = createBrushes({
    surface: canvas,
    toPoint(event) {
      const area = canvas.getBoundingClientRect();
      return [((event.clientX - area.left) / area.width) * BOARD_WIDTH, ((event.clientY - area.top) / area.height) * BOARD_HEIGHT];
    },
    getMarks: () => saved,
    setMarks: change,
    onPreview(mark) { preview = mark; paintNow(); },
  });
  canvas.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 60 : 20;
    const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (way) {
      event.preventDefault();
      showSpot = true;
      spot = [Math.min(BOARD_WIDTH, Math.max(0, spot[0] + way[0])), Math.min(BOARD_HEIGHT, Math.max(0, spot[1] + way[1]))];
      brushes.follow(spot);
      paintNow();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const words = ['note', 'words'].includes(brushes.bar.querySelector('[data-tool][aria-pressed="true"]')?.dataset.tool);
      if (words) brushes.stamp(spot);
      else if (brushes.drawing) brushes.finish();
      else brushes.startLine(spot);
    }
  });
  canvas.addEventListener('blur', () => { showSpot = false; paintNow(); });
  root.append(brushes.bar, canvas);
  paintNow();
  return {
    setMarks(next) { saved = next; paintNow(); },
    toPicture: () => new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); }),
    destroy() { brushes.stop(); root.replaceChildren(); },
  };
}
