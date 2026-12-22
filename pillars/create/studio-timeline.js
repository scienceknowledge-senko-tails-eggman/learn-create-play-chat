/*
 * Create Pillar — Studio timeline
 * What it does: Shows each layer as a bar. Drag a bar to move it, drag an end to trim it, or use the arrow keys.
 * Branch: pillar/create (merges to main)
 * Connects to: ./studio.js, ./studio-project.js
 */
import { t } from './i18n.js';
import { makeButton, makeElement } from './learn-stage.js';
import { LAYERS, moveLayer, trimLayer } from './studio-project.js';

export function layerName(layer) {
  if (layer.type === 'text' && layer.text) return layer.text.slice(0, 40);
  return layer.name || t(LAYERS[layer.type].name);
}

export function createTimeline(root, { getProject, change, endStep, select, seek }) {
  const box = makeElement('div', undefined, 'timeline');
  const ruler = makeElement('div', undefined, 'timeline-ruler');
  const line = makeElement('input');
  Object.assign(line, { type: 'range', min: 0, step: 0.05, value: 0 });
  line.setAttribute('aria-label', t('Time'));
  line.addEventListener('input', () => seek(Number(line.value)));
  ruler.append(line);
  const rows = makeElement('div', undefined, 'timeline-rows');
  rows.setAttribute('role', 'group');
  rows.setAttribute('aria-label', t('Layers. The top one is in front.'));
  box.append(ruler, rows);
  root.append(box);
  let shown = new Map();

  function makeRow(id) {
    const row = makeElement('div', undefined, 'timeline-row');
    const name = makeButton('', () => select(id), 'timeline-name');
    const track = makeElement('div', undefined, 'timeline-track');
    const bar = makeElement('div', undefined, 'timeline-bar');
    bar.tabIndex = 0;
    bar.setAttribute('role', 'slider');
    bar.append(makeElement('i', undefined, 'timeline-end is-start'), makeElement('i', undefined, 'timeline-end is-last'));
    track.append(bar);
    row.append(name, track);
    bar.addEventListener('focus', () => select(id));
    bar.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      select(id);
      bar.focus({ preventScroll: true });
      const edge = event.target.classList.contains('is-start') ? 'start' : event.target.classList.contains('is-last') ? 'end' : '';
      const first = getProject();
      const layer = first.layers.find((item) => item.id === id);
      const perPixel = first.seconds / track.clientWidth;
      const from = event.clientX;
      // Right-to-left pages run time the other way.
      const way = getComputedStyle(track).direction === 'rtl' ? -1 : 1;
      bar.setPointerCapture(event.pointerId);
      const move = (next) => {
        const moved = (next.clientX - from) * perPixel * way;
        if (edge) change(trimLayer(first, id, edge, (edge === 'start' ? layer.start : layer.start + layer.length) + moved), 'drag');
        else change(moveLayer(first, id, layer.start + moved), 'drag');
      };
      const stop = () => {
        bar.removeEventListener('pointermove', move);
        endStep();
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', stop, { once: true });
    });
    bar.addEventListener('keydown', (event) => {
      const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!way) return;
      event.preventDefault();
      const project = getProject();
      const layer = project.layers.find((item) => item.id === id);
      if (event.shiftKey) change(trimLayer(project, id, 'end', layer.start + layer.length + way * 0.1), 'keys');
      else change(moveLayer(project, id, layer.start + way * 0.1), 'keys');
    });
    return { row, name, bar };
  }

  return {
    show(project, selected) {
      box.classList.toggle('is-still', project.kind === 'picture');
      line.max = project.seconds;
      const order = [...project.layers].reverse();
      const fresh = new Map(order.map((layer) => [layer.id, shown.get(layer.id) || makeRow(layer.id)]));
      // Moving a row in the page drops its focus, so only do it when the order changed.
      const wanted = [...fresh.values()].map((item) => item.row);
      if (wanted.length !== rows.children.length || wanted.some((row, i) => rows.children[i] !== row)) rows.replaceChildren(...wanted);
      shown = fresh;
      for (const layer of order) {
        const { row, name, bar } = fresh.get(layer.id);
        const label = layerName(layer);
        name.textContent = `${LAYERS[layer.type].icon} ${label}`;
        name.setAttribute('aria-pressed', String(layer.id === selected));
        row.classList.toggle('is-selected', layer.id === selected);
        row.classList.toggle('is-hidden', layer.hidden);
        row.dataset.kind = layer.type;
        bar.style.insetInlineStart = `${(layer.start / project.seconds) * 100}%`;
        bar.style.width = `${(Math.min(layer.length, project.seconds - layer.start) / project.seconds) * 100}%`;
        bar.setAttribute('aria-label', t('{name}: arrow keys move it, Shift and arrow keys change its length', { name: label }));
        bar.setAttribute('aria-valuemin', 0);
        bar.setAttribute('aria-valuemax', project.seconds);
        bar.setAttribute('aria-valuenow', layer.start);
      }
    },
    mark(time) {
      line.value = time;
      box.style.setProperty('--now', time / getProject().seconds);
    },
  };
}
