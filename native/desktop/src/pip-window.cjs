/*
 * What it does: Draws Pip from small PNG pictures supplied once by the desktop app.
 * Branch: main
 * Connects to: ./pip.html, ./pip.cjs
 */
'use strict';
const { ipcRenderer } = require('electron');
const stepTime = 90;
const steps = 48;
const restTime = 14000;
const spriteSize = 32;

async function decodePicture(bytes) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Check the PNG width and height before asking the browser to allocate a bitmap.
  if (header.getUint32(16) !== spriteSize || header.getUint32(20) !== spriteSize) {
    throw new Error('Unexpected Pip picture size');
  }
  return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
}

function showPictures(pictures) {
  const canvas = document.querySelector('canvas');
  const context = canvas.getContext('2d');
  function draw(index) {
    context.clearRect(0, 0, spriteSize, spriteSize);
    context.drawImage(pictures[index], 0, 0);
  }

  function walk(backwards) {
    canvas.classList.toggle('backwards', backwards);
    let tick = 0;
    const timer = setInterval(() => {
      tick++;
      if (tick === steps) {
        draw(3);
        clearInterval(timer);
        setTimeout(() => walk(!backwards), restTime);
      } else {
        const jumping = tick > 16 && tick < 32;
        draw(jumping ? 2 : tick % 2);
      }
    }, stepTime);
  }

  draw(0);
  if (pictures.length > 1) walk(false);
}

// The sandboxed preload receives only picture bytes. Page scripts have no access to Electron.
ipcRenderer.once('pip:pictures', async (_event, pictures, buttonLabel) => {
  const button = document.querySelector('button');
  button.setAttribute('aria-label', buttonLabel);
  button.onclick = () => window.close();
  try {
    showPictures(await Promise.all(pictures.map(decodePicture)));
  } catch {
    // Return Pip to the app if a picture cannot be decoded.
    window.close();
  }
});
