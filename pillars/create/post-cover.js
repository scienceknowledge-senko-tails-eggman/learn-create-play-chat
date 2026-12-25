/*
 * Create Pillar — Post cover
 * What it does: Makes the small picture people see for a post in Explore.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./studio-player.js, ../learn/post-files.js
 */
import { createOrbitCamera, createPainter } from './art-engine.js';
import { paintBoard } from './board.js';
import { buildGameWorld } from './game-maker.js';
import { COVER_NAME, fileFamily } from './post-files.js';
import { savePicture } from './studio-player.js';
import { isSound, newLayer, newProject, readProject } from './studio-project.js';
import { TOPIC_WORLDS } from './topic-worlds.js';

const WIDE = 640;
const HIGH = 360;

function toCover(source, width, height) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: WIDE, height: HIGH });
  // Fills the cover and cuts off what does not fit.
  const scale = Math.max(WIDE / width, HIGH / height);
  canvas.getContext('2d').drawImage(source, (WIDE - width * scale) / 2, (HIGH - height * scale) / 2, width * scale, height * scale);
  return new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.8); });
}
async function pictureOf(blob) {
  const picture = await createImageBitmap(blob);
  try {
    return await toCover(picture, picture.width, picture.height);
  } finally {
    picture.close();
  }
}

/* One moment of a 3D world as a picture. */
function worldCover(makeWorld, style, time = 2.4) {
  const painter = createPainter();
  try {
    const world = makeWorld(painter.renderer);
    const orbit = createOrbitCamera(world.camera);
    // A little closer than the live view, because covers are small.
    orbit.zoom(0.76);
    orbit.update(0, true);
    for (let i = 0; i <= 20; i++) world.animate((time * i) / 20, time / 20, {});
    painter.paintWorld(world.scene, orbit.camera, WIDE * 2, HIGH * 2, { style, time });
    return toCover(painter.canvas, WIDE * 2, HIGH * 2);
  } finally { painter.destroy(); }
}

async function bookCover(book) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: WIDE, height: HIGH });
  const context = canvas.getContext('2d');
  context.fillStyle = book.colour;
  context.fillRect(0, 0, WIDE, HIGH);
  context.fillStyle = '#ffffff30';
  context.fillRect(WIDE * 0.32, 24, 10, HIGH - 48);
  context.fillStyle = '#ffffff';
  context.fillRect(WIDE * 0.35, 40, WIDE * 0.3, HIGH - 80);
  context.fillStyle = book.colour;
  for (let i = 0; i < 6; i++) context.fillRect(WIDE * 0.38, 84 + i * 34, WIDE * (i % 2 ? 0.16 : 0.24), 10);
  return toCover(canvas, WIDE, HIGH);
}

/* Uses the first block that has something to show. Gives null when there is only text. */
export async function makeCover(blocks, files) {
  const blobOf = files.blob;
  for (const block of blocks) {
    try {
      let blob;
      if (block.type === 'scene' && block.project) {
        const project = readProject(block.project);
        if (project.layers.every(isSound)) continue;
        blob = await pictureOf(await savePicture(project, blobOf, { time: Math.min(1.5, project.seconds / 2), sharpness: 0.7 }));
      } else if (block.type === 'world') {
        const project = { ...newProject('picture'), shape: 'wide', style: block.style || TOPIC_WORLDS[block.world]?.style || 'natural', layers: [newLayer('world', { world: block.world, turning: 0 })] };
        blob = await pictureOf(await savePicture(project, blobOf, { time: 0.5, sharpness: 0.8 }));
      } else if (block.type === 'game' && block.game) blob = await worldCover(buildGameWorld(block.game), block.game.style);
      else if (block.type === 'board' && block.marks.length) {
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { width: 1600, height: 1000 });
        paintBoard(canvas, block.marks);
        blob = await toCover(canvas, 1600, 1000);
      } else if (block.type === 'book') blob = await bookCover(block);
      else if (block.type === 'file' && fileFamily(files.get(block.file) || { name: '' }) === 'image') blob = await pictureOf(await blobOf(block.file));
      // Safari cannot write WebP. A post without a cover still shows its icon.
      if (blob?.type === 'image/webp') return new File([blob], COVER_NAME, { type: 'image/webp' });
    } catch { /* A cover is a nice extra, so a problem here never stops saving. */ }
  }
  return null;
}
