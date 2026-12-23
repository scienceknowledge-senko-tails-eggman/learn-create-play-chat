/*
 * Create Pillar — Screen of the cloud computer
 * What it does: Connects to the cloud computer with noVNC (a remote screen library) and passes on keys and the mouse.
 * Branch: pillar/create (merges to main)
 * Connects to: ./computer.js, ./computer-input.js
 */
import RFB from '@novnc/novnc';

const symbols = {
  Escape: 0xff1b, Enter: 0xff0d, Backspace: 0xff08, Tab: 0xff09, Delete: 0xffff,
  Home: 0xff50, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53,
  ArrowDown: 0xff54, PageUp: 0xff55, PageDown: 0xff56, End: 0xff57, Insert: 0xff63,
  ShiftLeft: 0xffe1, ShiftRight: 0xffe2, ControlLeft: 0xffe3, ControlRight: 0xffe4,
  CapsLock: 0xffe5, AltLeft: 0xffe9, AltRight: 0xffea, MetaLeft: 0xffeb, MetaRight: 0xffec,
  NumLock: 0xff7f, ScrollLock: 0xff14, ContextMenu: 0xff67, NumpadEnter: 0xff8d,
  NumpadAdd: 0xffab, NumpadSubtract: 0xffad, NumpadMultiply: 0xffaa,
  NumpadDecimal: 0xffae, NumpadDivide: 0xffaf,
  Space: 32, Minus: 45, Equal: 61, BracketLeft: 91, BracketRight: 93, Backslash: 92,
  Semicolon: 59, Quote: 39, Backquote: 96, Comma: 44, Period: 46, Slash: 47, IntlBackslash: 60,
};
for (let i = 1; i <= 12; i++) symbols['F' + i] = 0xffbd + i;
for (let i = 0; i < 10; i++) {
  symbols['Digit' + i] = 48 + i;
  symbols['Numpad' + i] = 0xffb0 + i;
}
for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') symbols['Key' + letter] = letter.toLowerCase().charCodeAt(0);

export const hasKey = code => typeof code === "string" && Object.hasOwn(symbols, code);

export function connectDesktop(target, url, token, disconnected) {
  const socket = new WebSocket(url);
  socket.addEventListener('open', () => socket.send(token), { once: true });
  const client = new RFB(target, socket);
  client.focusOnClick = false;
  let x = 0;
  let y = 0;
  let mask = 0;
  let closed = false;
  const connected = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Desktop connection timed out.')), 90000);
    client.addEventListener('connect', () => {
      clearTimeout(timer);
      resolve(target.querySelector('canvas'));
    });
    client.addEventListener('credentialsrequired', () => {
      clearTimeout(timer);
      reject(new Error('Desktop credentials required.'));
    });
    client.addEventListener('disconnect', () => {
      clearTimeout(timer);
      reject(new Error('Desktop disconnected.'));
      if (!closed) disconnected();
    });
  });
  // noVNC 1.7 exposes keyboard input publicly but only has an internal pointer sender.
  const pointer = buttons => client._sendMouse(x, y, buttons);
  return {
    connected,
    key(code, down) { client.sendKey(symbols[code], code, down); },
    move(fractionX, fractionY) {
      const canvas = target.querySelector('canvas');
      x = Math.round(fractionX * (canvas.width - 1));
      y = Math.round(fractionY * (canvas.height - 1));
      pointer(mask);
    },
    buttons(buttons) {
      mask = (buttons & 1) | ((buttons & 2) << 1) | ((buttons & 4) >> 1);
      pointer(mask);
    },
    wheel(direction) {
      pointer(mask | (direction > 0 ? 8 : 16));
      pointer(mask);
    },
    async destroy() {
      closed = true;
      client.disconnect();
    },
  };
}
