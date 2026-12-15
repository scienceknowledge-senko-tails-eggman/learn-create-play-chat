import { t } from '../../pillars/shared/i18n.js';

const CLICK_SELECTORS = {
  '/games.html': '#game-board button, #game-board select, #undo, #hint',
  '/': '#format-buttons button, #lesson-panel button',
};
const MEDIA_FIELDS = 'input[type=number], input[type=checkbox], select';

function openSurface(node) {
  return node && !node.closest('[hidden], dialog:not([open])') && node.getClientRects().length > 0;
}

export function hostControls(page) {
  const root = page === '/uploads.html' ? document.querySelector('#entry-media-dialog[open] [data-controls]')
    : page === '/media.html' ? document.querySelector('[data-controls]') : null;
  const selector = root ? MEDIA_FIELDS : CLICK_SELECTORS[page];
  if (!selector) return [];
  return [...(root || document).querySelectorAll(selector)].filter(openSurface).slice(0, 96);
}

export function describeControls(nodes, page) {
  const game = page === '/games.html';
  const entries = nodes.map((node, id) => {
    const label = (node.getAttribute('aria-label') || node.closest('label')?.querySelector('span')?.textContent
      || node.textContent || node.name || '').trim().slice(0, 86);
    const base = { id, label, disabled: node.matches(':disabled') };
    if (node instanceof HTMLSelectElement) {
      return { ...base, type: 'select', value: node.value,
        choices: [...node.options].map(({ value, text }) => [value, text.slice(0, 50)]) };
    }
    if (node.type === 'checkbox') return { ...base, type: 'checkbox', value: node.checked };
    if (node.type === 'number') {
      return { ...base, type: 'number', value: node.value, min: node.min, max: node.max, step: node.step };
    }
    return { ...base, type: 'button',
      ...(game && { face: node.textContent.trim().slice(0, 20),
        grid: Number.isInteger(Number(node.dataset.cell)),
        selected: node.getAttribute('aria-pressed') === 'true' }) };
  });
  const columns = game && document.querySelector('#game-board .chess-board') ? 8
    : game && document.querySelector('#game-board .sudoku-board') ? 9 : 0;
  const status = game ? document.querySelector('#game-status')?.textContent.slice(0, 180) : '';
  return { columns, entries, status };
}

export function applyControl(node, data) {
  if (!openSurface(node) || node.matches(':disabled')) return;
  if (node instanceof HTMLButtonElement) {
    if (data.value === null) node.click();
    return;
  }
  if (node instanceof HTMLSelectElement) {
    if (![...node.options].some(option => option.value === data.value)) return;
    node.value = data.value;
  } else if (node.type === 'checkbox') {
    if (typeof data.value !== 'boolean') return;
    node.checked = data.value;
  } else if (node.type === 'number') {
    if (typeof data.value !== 'string' || !data.value.trim() || data.value.length > 20) return;
    const value = Number(data.value);
    if (!Number.isFinite(value) || value < Number(node.min) || value > Number(node.max)) return;
    const previous = node.value;
    node.value = data.value;
    if (!node.checkValidity()) {
      node.value = previous;
      return;
    }
  } else return;
  node.dispatchEvent(new Event('input', { bubbles: true }));
  node.dispatchEvent(new Event('change', { bubbles: true }));
}

export function renderControls(container, state, send) {
  const activeId = document.activeElement?.dataset.activityControl;
  const heading = document.createElement('p');
  heading.textContent = state.status || '';
  const grid = document.createElement('div');
  const tools = document.createElement('div');
  grid.className = 'activity-controls-grid';
  tools.className = 'activity-controls-tools';
  if ([8, 9].includes(state.columns)) grid.style.setProperty('--activity-columns', state.columns);

  for (const entry of state.entries) {
    const { id, label, type } = entry;
    if (!Number.isInteger(id) || typeof label !== 'string') continue;
    const element = document.createElement(type === 'button' ? 'button' : type === 'select' ? 'select' : 'input');
    element.dataset.activityControl = id;
    element.setAttribute('aria-label', label);
    element.disabled = Boolean(entry.disabled);
    if (type === 'button') {
      element.type = 'button';
      element.title = label;
      element.textContent = entry.face || (entry.grid ? '·' : label);
      if (entry.grid) element.setAttribute('aria-pressed', String(Boolean(entry.selected)));
      element.addEventListener('click', () => send(id, null));
      (entry.grid ? grid : tools).append(element);
    } else {
      const wrapper = document.createElement('label');
      wrapper.append(label, element);
      if (type === 'select') {
        for (const [value, text] of entry.choices || []) element.add(new Option(text, value));
        element.value = entry.value;
      } else if (type === 'checkbox') {
        element.type = 'checkbox';
        element.checked = Boolean(entry.value);
      } else {
        element.type = 'number';
        Object.assign(element, { value: entry.value, min: entry.min, max: entry.max, step: entry.step });
      }
      element.addEventListener('change', () => send(id, type === 'checkbox' ? element.checked : element.value));
      tools.append(wrapper);
    }
  }
  if (!grid.childElementCount) grid.hidden = true;
  container.replaceChildren(heading, grid, tools);
  if (activeId) {
    [...container.querySelectorAll('[data-activity-control]')].find(node => node.dataset.activityControl === activeId)
      ?.focus({ preventScroll: true });
  }
}

export function directionalControls(container, button) {
  let frame;
  let previous = [];
  let selected = 0;
  function act(direction) {
    const grid = [...container.querySelectorAll('.activity-controls-grid button')];
    const buttons = grid.length ? grid : [...container.querySelectorAll('.activity-controls-tools button')];
    if (!buttons.length) return;
    const columns = Number(container.querySelector('.activity-controls-grid')?.style.getPropertyValue('--activity-columns')) || 4;
    const movement = { left: -1, up: -columns, right: 1, down: columns };
    if (direction === 'select') {
      const target = buttons[selected]?.disabled ? buttons.find(node => !node.disabled) : buttons[selected];
      target?.click();
      return;
    }
    const step = movement[direction];
    if (!step) return;
    for (let next = selected + step; next >= 0 && next < buttons.length; next += step) {
      if (grid.length && Math.abs(step) === 1 && Math.floor(next / columns) !== Math.floor(selected / columns)) return;
      if (buttons[next].disabled) continue;
      selected = next;
      buttons[next].focus({ preventScroll: true });
      return;
    }
  }
  function poll() {
    const device = Array.from(navigator.getGamepads?.() || []).find(Boolean);
    const pressed = device?.buttons.map(entry => entry.pressed) || [];
    for (const [index, direction] of [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'select']]) {
      if (pressed[index] && !previous[index] && !document.hidden) act(direction);
    }
    previous = pressed;
    frame = requestAnimationFrame(poll);
  }
  button.addEventListener('click', () => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = undefined;
    } else {
      previous = [];
      button.setAttribute('aria-pressed', 'true');
      frame = requestAnimationFrame(poll);
    }
    if (!frame) button.setAttribute('aria-pressed', 'false');
    button.textContent = t(frame ? 'Stop using controller' : 'Use controller');
  });
  container.addEventListener('keydown', event => {
    const match = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[event.key];
    if (!match || !event.target.closest('button')) return;
    const controls = [...container.querySelectorAll('.activity-controls-grid button, .activity-controls-tools button')];
    selected = Math.max(0, controls.indexOf(event.target));
    event.preventDefault();
    act(match);
  });
  return () => {
    if (frame) button.click();
  };
}
