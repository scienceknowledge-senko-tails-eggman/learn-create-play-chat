// v86 accepts PC keyboard scan codes (set 1), with an E0 prefix for extended keys.
const rows = [
  [0x01, 'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace'],
  [0x0f, 'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft'],
  [0x1e, 'KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash'],
  [0x2c, 'KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock'],
  [0x3b, 'F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 NumLock ScrollLock Numpad7 Numpad8 Numpad9 NumpadSubtract Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal'],
  [0x56, 'IntlBackslash F11 F12'],
  [0x11c, 'NumpadEnter ControlRight'],
  [0x135, 'NumpadDivide'],
  [0x138, 'AltRight'],
  [0x147, 'Home ArrowUp PageUp'],
  [0x14b, 'ArrowLeft'],
  [0x14d, 'ArrowRight'],
  [0x14f, 'End ArrowDown PageDown Insert Delete'],
  [0x15b, 'MetaLeft MetaRight ContextMenu'],
];
const keys = new Map(rows.flatMap(([first, names]) => names.split(' ').map((code, offset) => [code, first + offset])));
export const hasKey = code => keys.has(code);
const normalized = value => Number.isFinite(value) && value >= 0 && value <= 1;
const clamp = value => Math.min(96, Math.max(-96, value));

export function createComputerInput(machine, canvas, desktop) {
  const held = new Map();
  const pointers = new Map();
  let drag;
  let buttons = 0;

  function key(code, down) {
    if (desktop) return desktop.key(code, down);
    const scan = keys.get(code);
    machine.keyboard_send_scancodes([...(scan >= 0x100 ? [0xe0] : []), (scan & 0x7f) | (down ? 0 : 0x80)]);
  }

  // Mouse events from the pinned v86 adapter use this bus and the emulated PS/2 controller.
  function mouse(next) {
    if (buttons === next) return;
    buttons = next;
    if (desktop) return desktop.buttons(next);
    machine.bus.send('mouse-click', [!!(next & 1), !!(next & 4), !!(next & 2)]);
  }

  function release(identity) {
    for (const [code, owners] of held) {
      if (owners.delete(identity) && !owners.size) {
        held.delete(code);
        key(code, false);
      }
    }
    if (drag === identity) {
      drag = undefined;
      mouse(0);
    }
    pointers.delete(identity);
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
        if (!owners.size || owners.has(identity)) key(a, true);
        owners.add(identity);
      } else {
        const owners = held.get(a);
        if (owners?.delete(identity) && !owners.size) {
          held.delete(a);
          key(a, false);
        }
      }
    } else if (kind === 'pointer' && normalized(a) && normalized(b) && Number.isInteger(c) && c >= 0 && c <= 7) {
      const previous = pointers.get(identity);
      pointers.set(identity, [a, b]);
      if (drag && drag !== identity) return;
      const { width, height } = canvas;
      if (desktop) {
        desktop.move(a, b);
      } else if (machine.absolute_pointer_enabled) {
        machine.bus.send('mouse-absolute', [a * width, b * height, width, height]);
      } else if (previous) {
        machine.bus.send('mouse-delta', [clamp((a - previous[0]) * width), clamp((previous[1] - b) * height)]);
      }
      drag = c ? identity : undefined;
      mouse(c);
    } else if (kind === 'wheel' && (a === 1 || a === -1) && (!drag || drag === identity)) {
      if (desktop) return desktop.wheel(a);
      machine.bus.send('mouse-wheel', [a, 0]);
    }
  }

  return { receive, release };
}
