/*
 * Shared Core — Living background
 * What it does: Puts the moving 3D world of each area behind the page, and rests it when nobody can see it.
 * Branch: main
 * Connects to: ./art-engine.js, ./game-worlds.js, ./graphics-settings.js, ../home/world-map.js
 */
import { currentQuality, graphicsSettings, GRAPHICS_CHANGED } from './graphics-settings.js';
import { motionIsReduced } from './motion.js';
import { inSpace } from './pane.js';

const root = document.documentElement;
const layer = document.getElementById('site-wallpaper-layer');
// How far the camera follows the pointer, and how far it sinks while the page scrolls.
const POINTER_TURN = 0.12;
const SCROLL_TILT = 0.16;
// 1 is a plain picture. A little more makes the worlds as bright as a game.
const RICH_COLOURS = { saturation: 1.38, contrast: 1.06 };
const PIXEL_COLOURS = { saturation: 1.04, contrast: 1, pixelRows: 340 };
// Below this width the page's panel covers everything under the first screen.
const PANEL_FILLS_WIDTH = 900;

let view;
let starting = false;
let isMap = false;

function worldIsWanted() {
  // Inside the space only the island needs its world. One moving background is enough.
  if (inSpace && !document.getElementById('world-map')) return false;
  return Boolean(layer) && root.dataset.siteWallpaper === 'living'
    && !root.hasAttribute('data-high-contrast') && !root.hasAttribute('data-calm-view') && !root.hasAttribute('data-focus-mode')
    && currentQuality().id !== 'off';
}

function worldCanBeSeen() {
  if (root.hasAttribute('data-space-open')) return false;
  if (innerWidth > PANEL_FILLS_WIDTH) return true;
  const top = document.querySelector('.world-map');
  return !top || top.getBoundingClientRect().bottom > 0;
}

function stop() {
  view?.destroy();
  view = undefined;
  delete root.dataset.livingWorld;
  // The home page keeps an empty space for its map until this says that no map will come.
  root.dataset.noWorld = '';
}

async function start() {
  starting = true;
  try {
    const { createWorldView } = await import('./art-engine.js');
    const map = document.getElementById('world-map') ? await import('./world-map.js') : null;
    const makeWorld = map ? map.makeMap : (await import('./game-worlds.js')).gameWorldFor(root.dataset.area);
    if (!worldIsWanted() || view) return;
    const style = graphicsSettings().style;
    const settings = style === 'pixel' ? PIXEL_COLOURS : RICH_COLOURS;
    view = createWorldView(layer, { makeWorld, style, settings, interactive: false, sway: !map, backdrop: true, onFrame: map?.followPlayer });
    isMap = Boolean(map);
    map?.connectMap(view);
    root.dataset.livingWorld = 'on';
    delete root.dataset.noWorld;
    view.setStill(motionIsReduced() && !isMap);
    follow();
  } catch {
    // Without a graphics card the page keeps its painted sky from game-look.css.
    stop();
  } finally {
    starting = false;
  }
}

function update() {
  if (!worldIsWanted()) {
    stop();
    return;
  }
  if (!view) {
    if (!starting) void start();
    return;
  }
  const style = graphicsSettings().style;
  const changed = view.look.style !== style;
  view.look.style = style;
  view.look.settings = style === 'pixel' ? PIXEL_COLOURS : RICH_COLOURS;
  // The map is a game, so it keeps moving when the player moves it. Its idle parts hold still.
  const still = motionIsReduced() && !isMap;
  view.setStill(still);
  view.setOnScreen(worldCanBeSeen());
  if (changed && (still || !currentQuality().frames)) view.paintNow();
}

let pointerShare = 0;
let followFrame;
function queueFollow() {
  if (view) followFrame ||= requestAnimationFrame(follow);
}

function follow() {
  followFrame = 0;
  if (!view) return;
  view.setOnScreen(worldCanBeSeen());
  if (motionIsReduced() || isMap) return;
  const { yaw, pitch } = view.world.camera;
  const scrolled = Math.min(1, scrollY / (innerHeight || 1));
  view.orbit.move({ yaw: yaw - pointerShare * POINTER_TURN, pitch: pitch + scrolled * SCROLL_TILT });
}

if (layer) {
  if (!worldIsWanted()) root.dataset.noWorld = '';
  addEventListener('pointermove', (event) => {
    if (!view || isMap || event.pointerType !== 'mouse') return;
    pointerShare = event.clientX / innerWidth - 0.5;
    queueFollow();
  }, { passive: true });
  addEventListener('scroll', queueFollow, { passive: true });
  addEventListener('resize', () => {
    follow();
    if (view && (motionIsReduced() || !currentQuality().frames)) view.paintNow();
  });
  addEventListener(GRAPHICS_CHANGED, update);
  new MutationObserver(update).observe(root, {
    attributeFilter: ['data-site-wallpaper', 'data-high-contrast', 'data-calm-view', 'data-focus-mode', 'data-reduced-motion', 'data-site-motion', 'data-space-open'],
  });
  // The page's own words and buttons come first; the world is built when the browser has a free moment.
  if ('requestIdleCallback' in window) requestIdleCallback(update, { timeout: 700 });
  else setTimeout(update, 200);
}
