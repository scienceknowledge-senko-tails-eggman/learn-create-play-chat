import { hasKey } from './remote-desktop.js';
export { hasKey };
const normalized = value => Number.isFinite(value) && value >= 0 && value <= 1;
export function createComputerInput(desktop) {
  const held = new Map();
  let drag;
  let buttons = 0;

  function mouse(next) {
    if (buttons === next) return;
    buttons = next;
    desktop.buttons(next);
  }

  function release(identity) {
    for (const [code, owners] of held) {
      if (owners.delete(identity) && !owners.size) {
        held.delete(code);
        desktop.key(code, false);
      }
    }
    if (drag === identity) {
      drag = undefined;
      mouse(0);
    }
  }

  function receive(identity, action) {
    if (!Array.isArray(action) || action.length > 4) return;
    const [kind, a, b, c] = action;
    if (kind === 'release') {
      release(identity);
    } else if (kind === 'key' && hasKey(a) && typeof b === 'boolean') {
      if (b) {
        if (!held.has(a)) held.set(a, new Set());
        const owners = held.get(a);
        if (!owners.size || owners.has(identity)) desktop.key(a, true);
        owners.add(identity);
      } else {
        const owners = held.get(a);
        if (owners?.delete(identity) && !owners.size) {
          held.delete(a);
          desktop.key(a, false);
        }
      }
    } else if (kind === 'pointer' && normalized(a) && normalized(b) && Number.isInteger(c) && c >= 0 && c <= 7) {
      if (drag && drag !== identity) return;
      desktop.move(a, b);
      drag = c ? identity : undefined;
      mouse(c);
    } else if (kind === 'wheel' && (a === 1 || a === -1) && (!drag || drag === identity)) {
      desktop.wheel(a);
    }
  }

  return { receive, release };
}
