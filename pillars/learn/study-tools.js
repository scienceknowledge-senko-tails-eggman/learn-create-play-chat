import { t } from './i18n.js';
import { downloadLink } from './file-download.js';

const SVG = 'http://www.w3.org/2000/svg';
const W = 1000,
  H = 660;
function svg(tag, fields = {}) {
  const element = document.createElementNS(SVG, tag);
  for (const [key, val] of Object.entries(fields)) element.setAttribute(key, val);
  return element;
}
function button(label, handler) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'tool-button';
  control.textContent = t(label);
  control.addEventListener('click', handler);
  return control;
}
export function notebookTools(input) {
  const toolbar = document.createElement('div');
  toolbar.className = 'tool-actions notebook-format';
  const preview = document.createElement('div');
  preview.className = 'notebook-preview';
  preview.hidden = true;
  const insert = (before, after = '') => {
    const { selectionStart: start, selectionEnd: end, value } = input;
    const text = before + value.slice(start, end) + after;
    if (value.length - (end - start) + text.length > input.maxLength) return;
    input.setRangeText(text, start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  };
  function format() {
    if (preview.hidden) return;
    preview.replaceChildren(
      ...input.value.split('\n').map((line, index) => {
        const heading = /^(#{1,3})\s/.exec(line);
        const task = /^- \[([ xX])\]/.exec(line);
        const row = document.createElement(heading ? 'h' + (heading[1].length + 2) : 'p');
        if (heading) row.textContent = line.slice(heading[0].length).trimStart();
        else if (task) {
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = task[1] !== ' ';
          checkbox.addEventListener('change', () => {
            const lines = input.value.split('\n');
            lines[index] = lines[index].replace(/^(- \[)[ xX]/, '$1' + (checkbox.checked ? 'x' : ' '));
            input.value = lines.join('\n');
            input.dispatchEvent(new Event('input', { bubbles: true }));
          });
          label.append(checkbox, document.createTextNode(line.slice(task[0].length).trimStart()));
          row.append(label);
        } else {
          const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/);
          for (const part of parts) {
            const bold = part.startsWith('**') && part.endsWith('**');
            const emphasis = part.startsWith('*') && part.endsWith('*') && part.length > 2;
            if (bold || emphasis) {
              const mark = document.createElement(bold ? 'strong' : 'em');
              mark.textContent = part.slice(bold ? 2 : 1, bold ? -2 : -1);
              row.append(mark);
            } else row.append(document.createTextNode(part));
          }
        }
        return row;
      }),
    );
  }
  const show = button('Preview entry', () => {
    preview.hidden = !preview.hidden;
    show.setAttribute('aria-pressed', String(!preview.hidden));
    format();
  });
  show.setAttribute('aria-pressed', 'false');
  toolbar.append(
    button('Heading', () => insert('## ')),
    button('Bold', () => insert('**', '**')),
    button('Italic', () => insert('*', '*')),
    button('List', () => insert('- ')),
    button('Task', () => insert('- [ ] ')),
    show,
  );
  input.addEventListener('input', format);
  return { toolbar, preview, format };
}

function shape(mark) {
  const { points, color, id } = mark;
  const first = points[0].map((v, i) => v * (i ? H : W));
  const last = points.at(-1).map((v, i) => v * (i ? H : W));
  const dx = last[0] - first[0],
    dy = last[1] - first[1];
  const properties = {
    stroke: color,
    'stroke-width': 3.4,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    fill: 'none',
  };
  let node;
  if (mark.shape === 'box') {
    node = svg('rect', {
      ...properties,
      x: Math.min(first[0], last[0]),
      y: Math.min(first[1], last[1]),
      width: Math.abs(dx),
      height: Math.abs(dy),
      rx: 7,
    });
  } else if (mark.shape === 'ellipse') {
    node = svg('ellipse', {
      ...properties,
      cx: first[0] + dx / 2,
      cy: first[1] + dy / 2,
      rx: Math.abs(dx) / 2,
      ry: Math.abs(dy) / 2,
    });
  } else if (mark.shape === 'arrow') {
    const angle = Math.atan2(dy, dx),
      end = last.join(',');
    const tip = (offset) =>
      [last[0] - 17 * Math.cos(angle + offset), last[1] - 17 * Math.sin(angle + offset)].join(',');
    node = svg('path', {
      ...properties,
      d: 'M' + first.join(',') + ' L' + end + ' M' + tip(0.5) + ' L' + end + ' L' + tip(-0.5),
    });
  } else {
    node = svg('polyline', { ...properties, points: points.map(([x, y]) => x * W + ',' + y * H).join(' ') });
  }
  if (id) node.dataset.mark = id;
  return node;
}

export function whiteboard(root, editor, update) {
  const image = svg('svg', {
    viewBox: '0 0 ' + W + ' ' + H,
    preserveAspectRatio: 'none',
    tabindex: '0',
    role: 'img',
    'aria-label': t('Drawing area. Move with arrows and press Enter to start or finish a mark.'),
  });
  image.classList.add('study-drawing');
  const saved = svg('g');
  const preview = svg('g');
  const cursor = svg('circle', { r: 7, fill: '#2c1c4b', hidden: '' });
  cursor.style.display = 'none';
  image.append(saved, preview, cursor);
  root.prepend(image);
  let mode = 'pen',
    color = '#5133a0',
    zoom = 1;
  let points;
  let position = [0.5, 0.5];
  let drawings = [];
  let signature;
  let drawPending = false;
  let active;
  const added = [];
  const bar = document.createElement('div');
  bar.className = 'tool-actions board-tools';
  function tool(label, key) {
    const item = button(label, () => {
      points = undefined;
      preview.replaceChildren();
      mode = key;
      image.dataset.tool = key;
      for (const control of bar.querySelectorAll('[data-tool]'))
        control.setAttribute('aria-pressed', String(control === item));
    });
    item.dataset.tool = key;
    item.setAttribute('aria-pressed', String(mode === key));
    return item;
  }
  const colorPicker = document.createElement('input');
  colorPicker.type = 'color';
  colorPicker.value = color;
  colorPicker.setAttribute('aria-label', t('Drawing color'));
  colorPicker.addEventListener('input', () => {
    color = colorPicker.value;
  });
  const magnify = button('Zoom in', () => resize(1.25)),
    shrink = button('Zoom out', () => resize(0.8));
  const undo = button('Undo my drawing', () => {
    const mark = added.at(-1);
    if (mark) void erase(mark);
  });
  undo.disabled = true;
  bar.append(
    ...[
      ['Pen', 'pen'],
      ['Rectangle', 'box'],
      ['Ellipse', 'ellipse'],
      ['Arrow', 'arrow'],
      ['Erase', 'erase'],
    ].map(([label, key]) => tool(label, key)),
    colorPicker,
    magnify,
    shrink,
    undo,
  );
  editor.append(bar);
  function resize(scale) {
    zoom = Math.max(1, Math.min(2.5, zoom * scale));
    root.style.setProperty('--board-zoom', zoom.toFixed(2));
  }
  function point(e) {
    const bounds = image.getBoundingClientRect();
    return [(e.clientX - bounds.left) / bounds.width, (e.clientY - bounds.top) / bounds.height].map((p) =>
      Math.max(0, Math.min(1, p)),
    );
  }
  function advance(p) {
    if (!points) return;
    if (mode === 'pen' && points.length < 200) points.push(p);
    else points[points.length - 1] = p;
    if (points.length > 1) preview.replaceChildren(shape({ shape: mode, color, points }));
  }
  async function finish() {
    const stroke = points;
    points = undefined;
    if (!stroke || stroke.length < 2 || drawPending) return;
    drawPending = true;
    try {
      const result = await update({ shape: mode, color, points: stroke });
      if (result?.drawing) {
        added.push(result.drawing.id);
        undo.disabled = false;
        render([...drawings, result.drawing]);
      }
    } finally {
      drawPending = false;
      preview.replaceChildren();
    }
  }
  async function erase(mark) {
    if (!await update({ shape: 'erase', mark })) return;
    const index = added.indexOf(mark);
    if (index !== -1) added.splice(index, 1);
    undo.disabled = !added.length;
    render(drawings.filter((item) => item.id !== mark));
  }
  image.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drawPending) return;
    if (mode === 'erase') {
      if (e.target.dataset.mark) void erase(e.target.dataset.mark);
      return;
    }
    image.focus({ preventScroll: true });
    active = e.pointerId;
    const start = point(e);
    points = mode === 'pen' ? [start] : [start, start];
    image.setPointerCapture(active);
  });
  image.addEventListener('pointermove', (e) => {
    if (e.pointerId === active) advance(point(e));
  });
  image.addEventListener('pointerup', (e) => {
    if (e.pointerId !== active) return;
    active = undefined;
    advance(point(e));
    void finish();
  });
  image.addEventListener('lostpointercapture', () => {
    if (active === undefined) return;
    active = undefined;
    points = undefined;
    preview.replaceChildren();
  });
  image.addEventListener('focus', () => {
    cursor.style.display = '';
  });
  image.addEventListener('blur', () => {
    cursor.style.display = 'none';
  });
  image.addEventListener('keydown', (e) => {
    const motion = {
      ArrowLeft: [-0.025, 0],
      ArrowRight: [0.025, 0],
      ArrowUp: [0, -0.025],
      ArrowDown: [0, 0.025],
    }[e.key];
    if (motion) {
      e.preventDefault();
      position = position.map((value, i) => Math.max(0, Math.min(1, value + motion[i])));
      cursor.setAttribute('cx', position[0] * W);
      cursor.setAttribute('cy', position[1] * H);
      advance(position);
    } else if (e.key === 'Enter' && mode !== 'erase') {
      e.preventDefault();
      if (points) {
        advance(position);
        void finish();
      } else points = [position, position];
    } else if (e.key === 'Escape') {
      points = undefined;
      preview.replaceChildren();
    }
  });
  function render(next) {
    const key = JSON.stringify(next);
    if (key === signature) return;
    signature = key;
    drawings = next;
    saved.replaceChildren(...drawings.map(shape));
  }
  return {
    render,
    export(doc) {
      const output = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H });
      output.append(svg('rect', { width: W, height: H, fill: '#faf7ff' }), ...drawings.map(shape));
      for (const item of doc.items) {
        const x = item.x * (W - 230) + 8,
          y = item.y * (H - 154) + 8;
        output.append(svg('rect', { x, y, width: 210, height: 134, rx: 9, fill: '#fff3c7' }));
        const lines = item.body.match(/.{1,27}(?:\s|$)|.{1,27}/gu) || [];
        lines.slice(0, 6).forEach((line, index) => {
          const text = svg('text', { x: x + 10, y: y + 20 + 17 * index, fill: '#34234c', 'font-size': 13 });
          text.textContent = line.trimEnd();
          output.append(text);
        });
      }
      saveFile(
        new Blob([new XMLSerializer().serializeToString(output)], { type: 'image/svg+xml' }),
        doc.name + '.svg',
      );
    },
  };
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = downloadLink(url, t('Download'), name.replace(/[\\/]/g, '-'));
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
