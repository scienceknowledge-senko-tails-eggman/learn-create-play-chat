/*
 * Create Pillar — Mouse and keyboard for Cloud Apps
 * What it does: Sends clicks, touches and key presses to the cloud computer, and lets go of keys safely.
 * Branch: pillar/create (merges to main)
 * Connects to: ./computer.js, ./remote-desktop.js
 */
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
    // key: [code, isDown] · pointer: [x, y, buttons] · wheel: [direction]
    const [kind, first, second, third] = action;
    if (kind === 'release') {
      release(identity);
    } else if (kind === 'key' && hasKey(first) && typeof second === 'boolean') {
      if (second) {
        if (!held.has(first)) held.set(first, new Set());
        const owners = held.get(first);
        if (!owners.size || owners.has(identity)) desktop.key(first, true);
        owners.add(identity);
      } else {
        const owners = held.get(first);
        if (owners?.delete(identity) && !owners.size) {
          held.delete(first);
          desktop.key(first, false);
        }
      }
    } else if (kind === 'pointer' && normalized(first) && normalized(second) && Number.isInteger(third) && third >= 0 && third <= 7) {
      if (drag && drag !== identity) return;
      desktop.move(first, second);
      drag = third ? identity : undefined;
      mouse(third);
    } else if (kind === 'wheel' && (first === 1 || first === -1) && (!drag || drag === identity)) {
      desktop.wheel(first);
    }
  }

  return { receive, release };
}
