/*
 * Shared Core — Front views
 * What it does: Lists the 3D views people are using now, so the world behind the page can rest meanwhile.
 * Branch: main
 * Connects to: ./art-engine.js, ./scene.js
 */

// Each running view adds its own unique name here and removes it when it stops.
export const frontViews = new Set();
