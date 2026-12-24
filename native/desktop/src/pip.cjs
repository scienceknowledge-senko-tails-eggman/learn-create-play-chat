/*
 * What it does: Lets Pip run and jump on the desktop with rests between trips.
 * Branch: main
 * Connects to: ./main.cjs, ./pip.html
 */
'use strict';
const { BrowserWindow, screen } = require('electron');
const path = require('node:path');
const { t } = require('./translations.cjs');
const size = 80;
let companion;
let opening = false;

function validFrame(frame) {
  // Only a small PNG data URL can be passed to the local picture window.
  return typeof frame === 'string' && frame.length < 12000 && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(frame);
}

function run(window, owner) {
  const stepTime = 90;
  const steps = 48;
  const pause = 14000;
  let tick = 0;
  let backwards = false;
  let timer;
  function step() {
    const area = screen.getDisplayMatching(owner.getBounds()).workArea;
    const progress = tick / steps;
    const lane = Math.min(480, area.width - size);
    const x = area.x + area.width - size - lane * (backwards ? progress : 1 - progress);
    const jump = Math.sin(Math.PI * progress) * 92;
    window.setPosition(Math.round(x), Math.round(area.y + area.height - size - jump));
    if (tick === steps) {
      backwards = !backwards;
      tick = 0;
      timer = setTimeout(step, pause);
    } else {
      tick++;
      timer = setTimeout(step, stepTime);
    }
  }
  window.once('closed', () => clearTimeout(timer));
  step();
}

async function togglePip(owner, origin) {
  if (companion) return companion.close();
  if (opening || !owner || new URL(owner.webContents.getURL()).origin !== origin) return;
  opening = true;
  try {
    const frames = await owner.webContents.executeJavaScript('window.pipFrames?.()');
    if (owner.isDestroyed() || !Array.isArray(frames) || ![1,4].includes(frames.length) || !frames.every(validFrame)) return;
    const area = screen.getDisplayMatching(owner.getBounds()).workArea;
    const window = new BrowserWindow({
      width: size, height: size, x: area.x + area.width - size, y: area.y + area.height - size,
      transparent: true, frame: false, resizable: false, alwaysOnTop: true,
      skipTaskbar: true, show: false, hasShadow: false,
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        preload: path.join(__dirname, 'pip-window.cjs'),
      },
    });
    companion = window;
    const recall = () => window.close();
    owner.once('closed', recall);
    owner.webContents.once('did-start-navigation', recall);
    window.once('closed', () => {
      companion = null;
      owner.removeListener('closed', recall);
      if (!owner.isDestroyed()) {
        owner.webContents.removeListener('did-start-navigation', recall);
        owner.webContents.executeJavaScript('window.pipAway?.(false)').catch(() => {});
        owner.show();
      }
    });
    await window.loadFile(path.join(__dirname, 'pip.html'));
    if (window.isDestroyed()) return;
    const pictures = frames.map((frame) => Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'));
    window.webContents.send('pip:pictures', pictures, t('Return Pip to the app'));
    await owner.webContents.executeJavaScript('window.pipAway?.(true)');
    if (window.isDestroyed()) return;
    window.showInactive();
    if (frames.length > 1) run(window, owner);
  } catch {
    companion?.close();
  } finally {
    opening = false;
  }
}

module.exports = { togglePip };
