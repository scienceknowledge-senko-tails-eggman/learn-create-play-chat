/*
 * Shared Core — Art engine
 * What it does: Draws 3D worlds, photos, videos and drawings on the graphics card in any art style.
 * Branch: main
 * Connects to: ./art-styles.js, ./world-kit.js, ../explore/topic-worlds.js, ../workshop/studio.js
 */
import * as THREE from './vendor/three.module.js';
import { artStyle, COLOUR_VISION, PAINT_FRAGMENT, PAINT_VERTEX, PICTURE_SETTINGS } from './art-styles.js';
import { frontViews } from './front-views.js';
import { currentQuality, GRAPHICS_CHANGED, graphicsSettings, stepDownQuality, worldQuality, worldRatio } from './graphics-settings.js';
import { motionIsReduced } from './motion.js';

// Allow a quarter of a frame for normal variation, even on high refresh displays.
const FRAME_TOLERANCE = 1.25;
const SLOW_FRAME_MS = 1000 / 60 * FRAME_TOLERANCE;
const FRAMES_PER_SPEED_CHECK = 40;
const LOWEST_SHARPNESS = 0.5;
// Checks in a row that may be slow before the automatic setting picks a lower level.
const SLOW_CHECKS_ALLOWED = 2;
// While a game or lesson world is on screen, the world behind the page moves this many times a second.
const RESTING_FRAMES = 10;
// When nobody has moved or typed for this long, the world behind the page draws fewer pictures.
const QUIET_AFTER_MS = 4000;
const QUIET_FRAMES = 30;
const SIGNS_OF_USE = ['pointermove', 'pointerdown', 'keydown', 'scroll'];
const HIGHEST_PITCH = 1.35;
const LOWEST_PITCH = 0.04;

/* One graphics-card canvas that can paint a 3D scene or a flat picture in an art style. */
export function createPainter({ canvas, samples = 4 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  // The 3D world is drawn here first with bright light values, then painted in a style.
  const lightTarget = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  const uniforms = {
    simplifiedGlow: { value: false },
    pixelRows: { value: 150 },
    picture: { value: null }, size: { value: new THREE.Vector2(4, 4) }, time: { value: 0 }, strength: { value: 1 },
    style: { value: 0 }, fromLight: { value: true }, flipped: { value: false }, haze: { value: 0 }, vision: { value: 0 },
    keyColour: { value: new THREE.Color() }, keyReach: { value: 0 },
  };
  for (const [name, [, , start]] of Object.entries(PICTURE_SETTINGS)) uniforms[name] = { value: start };
  const paintMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: PAINT_VERTEX, fragmentShader: PAINT_FRAGMENT, uniforms,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const paintScene = new THREE.Scene();
  const paintCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paintMaterial);
  sheet.frustumCulled = false;
  paintScene.add(sheet);
  const pictureTextures = new WeakMap();
  const usedTextures = new Set();

  function setSize(width, height) {
    const wide = Math.max(2, Math.round(width));
    const high = Math.max(2, Math.round(height));
    if (renderer.domElement.width !== wide || renderer.domElement.height !== high) renderer.setSize(wide, high, false);
    uniforms.size.value.set(wide, high);
    return [wide, high];
  }

  function applyLook({ style = 'natural', strength = 1, time = 0, vision = 'full', haze = 0, settings = {}, key } = {}) {
    uniforms.style.value = artStyle(style).code;
    uniforms.strength.value = strength;
    // The map needs finer pixels than the Studio filter so island signs stay readable.
    uniforms.pixelRows.value = settings.pixelRows ?? 150;
    uniforms.time.value = time;
    uniforms.vision.value = COLOUR_VISION[vision] || 0;
    uniforms.haze.value = haze;
    for (const [name, [, , start]] of Object.entries(PICTURE_SETTINGS)) uniforms[name].value = settings[name] ?? start;
    uniforms.keyReach.value = key?.reach || 0;
    if (key?.colour) uniforms.keyColour.value.setStyle(key.colour, THREE.LinearSRGBColorSpace);
  }

  function paintSheet() {
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(paintScene, paintCamera);
    return renderer.domElement;
  }

  return {
    renderer,
    canvas: renderer.domElement,
    setSamples(count) {
      if (lightTarget.samples === count) return;
      lightTarget.dispose();
      lightTarget.samples = count;
    },
    setSimplifiedGlow(enabled) {
      uniforms.simplifiedGlow.value = enabled;
    },
    paintWorld(scene, camera, width, height, look) {
      const [wide, high] = setSize(width, height);
      if (lightTarget.width !== wide || lightTarget.height !== high) lightTarget.setSize(wide, high);
      camera.aspect = wide / high;
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(lightTarget);
      renderer.clear();
      renderer.render(scene, camera);
      applyLook(look);
      uniforms.picture.value = lightTarget.texture;
      uniforms.fromLight.value = true;
      uniforms.flipped.value = false;
      return paintSheet();
    },
    // `source` is an image, a video or another canvas.
    paintPicture(source, width, height, look, changed = false) {
      setSize(width, height);
      let texture = pictureTextures.get(source);
      if (!texture) {
        texture = new THREE.Texture(source);
        texture.colorSpace = THREE.NoColorSpace;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.flipY = false;
        texture.needsUpdate = true;
        pictureTextures.set(source, texture);
        usedTextures.add(texture);
      } else if (changed) texture.needsUpdate = true;
      applyLook(look);
      uniforms.picture.value = texture;
      uniforms.fromLight.value = false;
      uniforms.flipped.value = true;
      return paintSheet();
    },
    forgetPicture(source) {
      const texture = pictureTextures.get(source);
      texture?.dispose();
      usedTextures.delete(texture);
      pictureTextures.delete(source);
    },
    destroy() {
      for (const texture of usedTextures) texture.dispose();
      lightTarget.dispose();
      paintMaterial.dispose();
      sheet.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/* A camera that circles a point. Every change glides unless the person asked for less motion. */
export function createOrbitCamera(view) {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  const goal = { yaw: 0.6, pitch: 0.4, distance: 12, target: [0, 1, 0], ...view };
  const current = { ...goal, target: [...goal.target] };

  function place() {
    const flat = Math.cos(current.pitch) * current.distance;
    // Tall, narrow screens need the camera further back to fit the same scene.
    const room = camera.aspect < 1.2 ? Math.min(1.7, 1.2 / camera.aspect) : 1;
    camera.position.set(
      current.target[0] + Math.sin(current.yaw) * flat * room,
      current.target[1] + Math.sin(current.pitch) * current.distance * room,
      current.target[2] + Math.cos(current.yaw) * flat * room,
    );
    camera.lookAt(...current.target);
  }

  return {
    camera,
    goal,
    move(change) { Object.assign(goal, change); },
    turn(yaw, pitch) {
      goal.yaw += yaw;
      goal.pitch = THREE.MathUtils.clamp(goal.pitch + pitch, LOWEST_PITCH, HIGHEST_PITCH);
    },
    zoom(factor) { goal.distance = THREE.MathUtils.clamp(goal.distance * factor, view.distance * 0.4, view.distance * 1.8); },
    update(seconds, jump = false) {
      const share = jump ? 1 : 1 - Math.exp(-seconds * 3.2);
      for (const name of ['yaw', 'pitch', 'distance']) current[name] += (goal[name] - current[name]) * share;
      for (let i = 0; i < 3; i++) current.target[i] += (goal.target[i] - current.target[i]) * share;
      place();
    },
  };
}

function disposeWorld(root) {
  root.traverse((node) => {
    node.geometry?.dispose();
    for (const material of [node.material].flat()) {
      material?.map?.dispose();
      material?.dispose();
    }
  });
}

/*
 * Puts a living world on the page. `makeWorld` builds it; see ../explore/topic-worlds.js.
 * `backdrop` is for the world behind a page: it rests while another world is on screen.
 */
export function createWorldView(container, { makeWorld, style = 'natural', settings = {}, interactive = true, onPick, onFrame, sway = true, backdrop = false }) {
  const chosenQuality = () => worldQuality(currentQuality(), graphicsSettings().quality === 'auto', backdrop);
  const painter = createPainter({ samples: chosenQuality().samples });
  let quality;
  const world = makeWorld(painter.renderer);
  const orbit = createOrbitCamera(world.camera);
  const { canvas } = painter;
  canvas.className = 'world-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);

  const look = { style, settings, vision: 'full', haze: 0 };
  let sharpness = 1;
  let time = 0;
  let lastFrame = 0;
  let frameRequest = 0;
  let onScreen = true;
  let still = false;
  let paused = false;
  let destroyed = false;
  let slowTotal = 0;
  let framesCounted = 0;
  let slowChecks = 0;
  let touchedAt = -10;
  let usedAt = 0;
  let paintsSinceShadows = 0;
  const viewName = Symbol('world view');

  function applyQuality() {
    const next = chosenQuality();
    // Volume and art changes share this event. Keep the existing shadow textures and materials.
    if (quality?.id === next.id && quality.pixelLimit === next.pixelLimit) return;
    quality = next;
    painter.setSamples(quality.samples);
    painter.setSimplifiedGlow(Boolean(quality.pixelLimit));
    // A lesson or game must always be visible, so only the world behind the page can turn off.
    if (!backdrop && !quality.frames) quality = { ...quality, ratio: Math.max(quality.ratio, 1), frames: 30 };
    painter.renderer.shadowMap.enabled = quality.shadows > 0;
    paintsSinceShadows = 0;
    world.scene.traverse((node) => {
      if (node.isDirectionalLight && quality.shadows) {
        node.shadow.mapSize.set(quality.shadows, quality.shadows);
        node.shadow.map?.dispose();
        node.shadow.map = null;
      }
      for (const material of [node.material].flat()) if (material) material.needsUpdate = true;
    });
    slowTotal = 0;
    framesCounted = 0;
    slowChecks = 0;
    sharpness = 1;
    wake();
  }

  // Shadows behind the page move slowly, so every second picture can use the last ones again.
  function refreshShadows(jump) {
    const { shadowMap } = painter.renderer;
    shadowMap.autoUpdate = false;
    shadowMap.needsUpdate = jump || paintsSinceShadows % 2 === 0;
    paintsSinceShadows += 1;
  }

  function noteUse() { usedAt = performance.now(); }

  function paint(seconds, jump) {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height || destroyed) return;
    const calm = motionIsReduced();
    // A small drift keeps the scene alive until someone takes the camera.
    if (sway && !calm && !paused && time - touchedAt > 4) orbit.goal.yaw += Math.sin(time * 0.25) * 0.0011;
    orbit.update(seconds, jump || calm);
    world.animate(time, seconds, { calm });
    if (backdrop) refreshShadows(jump);
    const ratio = worldRatio(quality, width, height, devicePixelRatio || 1) * sharpness;
    painter.paintWorld(world.scene, orbit.camera, width * ratio, height * ratio, { ...look, time: calm ? 1 : time });
    onFrame?.(time, seconds);
  }

  // Lowers the picture size a little on slower devices so motion stays smooth.
  function keepSmooth(milliseconds) {
    if (milliseconds > 250) return;
    slowTotal += milliseconds;
    framesCounted += 1;
    if (framesCounted < FRAMES_PER_SPEED_CHECK) return;
    const isSlow = slowTotal / framesCounted > Math.max(SLOW_FRAME_MS, 1000 / quality.frames * FRAME_TOLERANCE);
    slowChecks = isSlow ? slowChecks + 1 : 0;
    if (isSlow && sharpness > LOWEST_SHARPNESS) sharpness *= 0.8;
    slowTotal = 0;
    framesCounted = 0;
    if (slowChecks > SLOW_CHECKS_ALLOWED) {
      slowChecks = 0;
      stepDownQuality();
    }
  }

  function frame(now) {
    frameRequest = 0;
    if (destroyed || still || !quality.frames || !onScreen || document.hidden) return;
    const milliseconds = lastFrame ? now - lastFrame : 16;
    const resting = backdrop && frontViews.size > 0;
    const quiet = backdrop && now - usedAt > QUIET_AFTER_MS && !world.isBusy?.();
    let framesWanted = quality.frames;
    if (quiet) framesWanted = Math.min(QUIET_FRAMES, framesWanted);
    if (resting) framesWanted = RESTING_FRAMES;
    // Wait for the next turn when this level asks for fewer pictures. 3 ms allows for uneven screens.
    if (lastFrame && milliseconds < 1000 / framesWanted - 3) {
      schedule();
      return;
    }
    lastFrame = now;
    if (!resting && !quiet) keepSmooth(milliseconds);
    const seconds = Math.min(resting ? 0.12 : 0.05, milliseconds / 1000);
    if (!paused) time += seconds;
    paint(paused ? 0 : seconds, false);
    schedule();
  }
  function schedule() {
    if (!frameRequest && !destroyed && onScreen && !document.hidden && quality.frames && !still) frameRequest = requestAnimationFrame(frame);
  }
  function wake() {
    lastFrame = 0;
    if (!backdrop && onScreen && !document.hidden && !destroyed) frontViews.add(viewName);
    else frontViews.delete(viewName);
    if ((!quality.frames || still) && onScreen) paint(0, true);
    schedule();
  }

  const screenWatcher = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  });
  // The world behind the page always fills the window, so its owner decides when it can be seen.
  if (!backdrop) screenWatcher.observe(container);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener(GRAPHICS_CHANGED, applyQuality);
  if (backdrop) for (const name of SIGNS_OF_USE) window.addEventListener(name, noteUse, { passive: true });

  const ray = new THREE.Raycaster();
  function rayAt(clientX, clientY) {
    const area = canvas.getBoundingClientRect();
    const spot = new THREE.Vector2(((clientX - area.left) / area.width) * 2 - 1, 1 - ((clientY - area.top) / area.height) * 2);
    ray.setFromCamera(spot, orbit.camera);
    return ray.ray;
  }
  function pickAt(clientX, clientY) {
    rayAt(clientX, clientY);
    for (const hit of ray.intersectObject(world.scene, true)) {
      for (let node = hit.object; node; node = node.parent) if (node.userData.pick) return node.userData.pick;
    }
    return null;
  }

  // Finding what is under the mouse is slow work, so it happens at most once per picture.
  let hoverFrame = 0;
  let hoverSpot;
  function showHover() {
    hoverFrame = 0;
    if (!destroyed) canvas.style.cursor = pickAt(hoverSpot.x, hoverSpot.y) ? 'pointer' : 'grab';
  }

  const pointers = new Map();
  let pressStart = null;
  const gap = () => {
    const [first, second] = [...pointers.values()];
    return Math.hypot(first.x - second.x, first.y - second.y);
  };
  if (interactive) {
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      pressStart = pointers.size === 1 ? { x: event.clientX, y: event.clientY } : null;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) {
        if (!onPick) return;
        hoverSpot = { x: event.clientX, y: event.clientY };
        hoverFrame ||= requestAnimationFrame(showHover);
        return;
      }
      touchedAt = time;
      const before = pointers.size === 2 ? gap() : 0;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) orbit.turn((last.x - event.clientX) * 0.007, (event.clientY - last.y) * 0.005);
      else if (before && gap()) orbit.zoom(before / gap());
    });
    canvas.addEventListener('pointerup', (event) => {
      if (pressStart && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) < 8) {
        const picked = pickAt(event.clientX, event.clientY);
        if (picked) onPick?.(picked);
      }
      pressStart = null;
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(name, (event) => pointers.delete(event.pointerId));
    }
  }

  applyQuality();
  if (quality.frames) paint(0, true);

  return {
    world,
    canvas,
    orbit,
    look,
    get time() { return time; },
    get paused() { return paused; },
    setPaused(value) { paused = value; },
    turn(yaw, pitch) { touchedAt = time; orbit.turn(yaw, pitch); },
    zoom(factor) { touchedAt = time; orbit.zoom(factor); },
    moveTo(shot) { touchedAt = time; orbit.move(shot); },
    pickAt,
    rayAt,
    // Stops drawing while nothing of the world can be seen, for example under a full-width page.
    setOnScreen(value) {
      if (value === onScreen) return;
      onScreen = value;
      wake();
    },
    // One painted picture instead of a moving one, for people who asked for less motion.
    setStill(value) {
      if (still === value) return;
      still = value;
      wake();
    },
    paintNow() { paint(0, true); },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frameRequest);
      cancelAnimationFrame(hoverFrame);
      for (const name of SIGNS_OF_USE) window.removeEventListener(name, noteUse);
      screenWatcher.disconnect();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener(GRAPHICS_CHANGED, applyQuality);
      frontViews.delete(viewName);
      disposeWorld(world.scene);
      painter.destroy();
      canvas.remove();
    },
  };
}
