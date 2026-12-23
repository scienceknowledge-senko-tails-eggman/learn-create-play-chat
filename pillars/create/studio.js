/*
 * Create Pillar — Studio
 * What it does: One editor for photos, video, animation, 3D, drawing, music and sound. Everything runs on this device.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./studio-project.js, ./studio-layers.js, ./studio-sound.js, ./studio-fields.js, ./studio-timeline.js, ./studio-music.js, ./studio-idea.js
 */
import { BOARD_HEIGHT, BOARD_WIDTH, createBrushes } from './board.js';
import { fullscreenControl } from './fullscreen.js';
import { createHelperAi } from './helper-ai.js';
import { t } from './i18n.js';
import { makeButton, makeElement, stylePicker } from './learn-stage.js';
import { fileFamily, saveBlob } from './post-files.js';
import { createFields } from './studio-fields.js';
import { planFromWords, projectFromPlan, surprisePlan } from './studio-idea.js';
import { createCompositor } from './studio-layers.js';
import { createMusicGrid } from './studio-music.js';
import { clock, createTransport, recordVideo, savePicture } from './studio-player.js';
import { addLayer, changeLayer, copyLayer, createHistory, isPlaced, isShowing, isSound, LAYERS, layerOf, newLayer, newProject, readProject, removeLayer, reorderLayer, splitLayer } from './studio-project.js';
import { createSoundPlayer, readSound, recordVoice, renderSound } from './studio-sound.js';
import { createTimeline } from './studio-timeline.js';

const LARGEST_SIDE = 1920;
const EDIT_SHARPNESS = 0.75;

/* Very large photos become smaller WebP files, so they save and share quickly. */
export async function shrinkPhoto(file) {
  if (!file.type.startsWith('image/')) return file;
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, LARGEST_SIDE / Math.max(picture.width, picture.height));
  if (scale === 1 && file.size < 900_000 && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return file;
  const canvas = makeElement('canvas');
  Object.assign(canvas, { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.86); });
  // Safari cannot write WebP and gives a PNG instead.
  return new File([blob], file.name.replace(/\.\w+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png'), { type: blob.type });
}

async function lengthOf(file) {
  if (fileFamily(file) === 'audio') return (await readSound(file.blob))?.duration || 0;
  const video = makeElement('video');
  video.preload = 'metadata';
  video.src = URL.createObjectURL(file.blob);
  await new Promise((resolve) => { video.onloadedmetadata = resolve; video.onerror = resolve; });
  if (video.duration === Infinity) {
    // Some recordings hide their length until the player jumps far ahead.
    video.currentTime = 1e6;
    await new Promise((resolve) => { video.onseeked = resolve; setTimeout(resolve, 1500); });
  }
  const { duration } = video;
  URL.revokeObjectURL(video.src);
  return Number.isFinite(duration) ? duration : 5;
}

/*
 * `files` is the post's file list: { add(File) → file, blob(id) }.
 * `onChange(project)` runs after every edit.
 */
export function createStudio(root, { project: first, kind = 'video', files, onChange = () => {} }) {
  const history = createHistory(first ? readProject(first) : newProject(kind));
  let selected = '';
  let recording = null;
  let destroyed = false;
  let transport;
  const work = () => history.now;
  const current = () => layerOf(work(), selected);

  const box = makeElement('section', undefined, 'studio');
  box.setAttribute('aria-label', t('Studio'));
  const status = makeElement('p', undefined, 'studio-status');
  status.setAttribute('role', 'status');
  const say = (text, fields) => { status.textContent = text ? t(text, fields) : ''; };

  // The picture, with a frame around the selected layer.
  const view = makeElement('div', undefined, 'studio-view');
  const canvas = makeElement('canvas');
  const cover = makeElement('div', undefined, 'studio-cover');
  cover.tabIndex = 0;
  cover.setAttribute('role', 'application');
  cover.setAttribute('aria-label', t('Picture. Drag things to move them. Arrow keys move the selected layer, plus and minus change its size.'));
  const frame = makeElement('div', undefined, 'studio-frame');
  const handle = makeElement('i', undefined, 'studio-handle');
  frame.append(handle);
  frame.hidden = true;
  cover.append(frame);
  const paper = makeElement('div', undefined, 'studio-paper');
  paper.append(canvas, cover);
  const empty = makeElement('p', t('Add something to begin, or describe a scene.'), 'studio-empty');
  view.append(paper, empty);

  const compositor = createCompositor(canvas, { getBlob: files.blob, onReady: () => { if (!transport?.playing) repaint(); } });
  const sound = createSoundPlayer(files.blob);

  function showFrame() {
    const place = compositor.places.get(selected);
    const layer = current();
    frame.hidden = !place || !layer || !isPlaced(layer) || drawing();
    if (frame.hidden) return;
    Object.assign(frame.style, { left: `${(place.x - place.width / 2) * 100}%`, top: `${(place.y - place.height / 2) * 100}%`, width: `${place.width * 100}%`, height: `${place.height * 100}%`, rotate: `${place.turn}deg` });
  }
  function repaint() {
    if (destroyed || !transport) return;
    transport.paint();
    showFrame();
  }

  // Playing.
  const play = makeButton('▶', () => togglePlay(), 'scene-play');
  const now = makeElement('span', '0:00', 'studio-clock');
  function showPlay() {
    play.textContent = transport?.playing ? '⏸' : '▶';
    play.setAttribute('aria-label', t(transport?.playing ? 'Pause' : 'Play project'));
  }
  async function togglePlay() {
    if (transport.playing) transport.stop();
    else {
      frame.hidden = true;
      const started = transport.play();
      showPlay();
      await started.catch(() => { transport.stop(); say('This sound could not play.'); });
    }
    showPlay();
  }

  // Changing.
  let replayTimer;
  function change(next, label = '') {
    if (next === work()) return;
    history.change(next, label);
    refresh();
    onChange(work());
    // Sound changes are heard straight away while playing.
    if (transport.playing && isSound(current() || { type: '' })) {
      clearTimeout(replayTimer);
      replayTimer = setTimeout(() => { if (transport.playing) transport.seek(transport.time); }, 220);
    }
  }
  function select(id) {
    if (selected === id) return;
    selected = id;
    history.endStep();
    refresh();
  }
  function add(type, options = {}) {
    const start = work().kind === 'picture' ? 0 : Math.min(transport.time, Math.max(0, work().seconds - 1));
    const whole = ['world', 'particles', 'music', 'drawing'].includes(type);
    const layer = newLayer(type, { start: whole ? 0 : start, length: whole || work().kind === 'picture' ? work().seconds : Math.min(5, work().seconds - start), ...options });
    let next = addLayer(work(), layer);
    // A world is a background, so it goes to the back.
    if (type === 'world') next = { ...next, layers: [layer, ...next.layers.filter((item) => item !== layer)] };
    selected = layer.id;
    change(next);
    return layer;
  }

  const addBar = makeElement('div', undefined, 'studio-add');
  addBar.setAttribute('role', 'group');
  addBar.setAttribute('aria-label', t('Add to this project'));
  const picker = makeElement('input');
  Object.assign(picker, { type: 'file', multiple: true, accept: 'image/*,video/*,audio/*', hidden: true });
  picker.addEventListener('change', () => { void addFiles([...picker.files]); picker.value = ''; });
  async function addFiles(list) {
    for (const file of list) {
      say('Opening {name}…', { name: file.name });
      try {
        const ready = await shrinkPhoto(file);
        const saved = files.add(ready);
        const family = fileFamily(saved);
        if (family === 'image') add('picture', { file: saved.id, name: file.name });
        else if (family === 'video' || family === 'audio') {
          const length = Math.min(120, Math.max(0.2, await lengthOf(saved)));
          add(family === 'video' ? 'video' : 'sound', { file: saved.id, name: file.name, length });
        } else throw new Error('Choose a photo, video or sound.');
        say('');
      } catch (error) { say(error.message?.startsWith('Choose') ? error.message : 'This file could not open. Try JPG, PNG, WebP, MP4, WebM, MP3 or WAV.'); return; }
    }
  }
  const voice = makeButton('🎙️ ' + t('Record'), async () => {
    if (recording) {
      const file = files.add(await recording.stop());
      recording = null;
      voice.textContent = '🎙️ ' + t('Record');
      voice.setAttribute('aria-pressed', 'false');
      add('sound', { file: file.id, name: t('Recording'), length: Math.max(0.2, await lengthOf(file)) });
      say('Recording added.');
      return;
    }
    try {
      recording = await recordVoice();
      voice.textContent = '⏹ ' + t('Stop recording');
      voice.setAttribute('aria-pressed', 'true');
      say('Recording…');
    } catch { say('The microphone is off. Allow it in your browser to record.'); }
  });
  addBar.append(
    makeButton('📂 ' + t('Photo, video or sound'), () => picker.click()),
    ...['text', 'drawing', 'world', 'object', 'shape', 'particles', 'music'].map((type) => makeButton(`${LAYERS[type].icon} ${t(LAYERS[type].name)}`, () => {
      add(type, type === 'text' ? { text: t('Your words') } : {});
      if (type === 'text') fields.focusFirst();
    })),
    voice, picker,
  );

  // Ideas in words.
  const idea = makeElement('form', undefined, 'studio-idea');
  const ideaInput = makeElement('input');
  Object.assign(ideaInput, { maxLength: 400, placeholder: t('A red rocket flying over Mars, pixel art'), dir: 'auto' });
  ideaInput.setAttribute('aria-label', t('Describe a scene'));
  const make = makeElement('button', '🪄 ' + t('Make it'), 'game-button is-main');
  make.type = 'submit';
  const surprise = makeButton('🎲 ' + t('Surprise me'), () => useplan(surprisePlan()), 'game-button');
  const provider = makeButton('', () => {}, 'ai-provider-button');
  const helper = createHelperAi(provider);
  idea.append(ideaInput, make, surprise, provider);
  function useplan(plan) {
    change(projectFromPlan(work(), plan, { sound: work().kind !== 'picture' }));
    style.show(work().style);
    if (!transport.playing) transport.seek(Math.min(1, work().seconds / 2));
  }
  idea.addEventListener('submit', async (event) => {
    event.preventDefault();
    const words = ideaInput.value.trim();
    if (!words || make.disabled) return;
    if (!helper.isConfigured()) {
      useplan(planFromWords(words));
      say('Made from your words on this device. Choose an AI provider for cleverer scenes.');
      return;
    }
    make.disabled = true;
    say('The AI is planning your scene…');
    try {
      const { plan } = await helper.suggest({ instruction: words });
      useplan(plan);
      say('The AI planned this scene. Change anything you like.');
    } catch (error) {
      useplan(planFromWords(words));
      say('The AI did not answer ({reason}). This scene was made from your words on this device.', { reason: t(error.message) });
    } finally { make.disabled = false; }
  });

  // Tools for the selected layer.
  const actions = makeElement('div', undefined, 'studio-actions');
  actions.setAttribute('role', 'toolbar');
  actions.setAttribute('aria-label', t('Selected layer'));
  const makeAction = (icon, name, run) => {
    const action = makeButton(icon, run, 'stage-icon');
    action.title = t(name);
    action.setAttribute('aria-label', t(name));
    actions.append(action);
    return action;
  };
  const undo = makeAction('↶', 'Undo', () => step('undo'));
  const redo = makeAction('↷', 'Redo', () => step('redo'));
  const forLayer = [
    makeAction('⬆', 'Bring forward', () => change(reorderLayer(work(), selected, 1))),
    makeAction('⬇', 'Send back', () => change(reorderLayer(work(), selected, -1))),
    makeAction('⧉', 'Make a copy', () => { change(copyLayer(work(), selected)); select(work().layers.at(-1).id); }),
    makeAction('✂', 'Split at this moment', () => change(splitLayer(work(), selected, transport.time))),
    makeAction('👁', 'Hide or show', () => change(changeLayer(work(), selected, { hidden: !current().hidden }))),
    makeAction('🗑', 'Delete layer', () => { change(removeLayer(work(), selected)); select(''); }),
  ];
  const split = forLayer[3];
  const whole = makeButton('⚙ ' + t('Whole project'), () => select(''), 'chip');
  actions.append(whole);
  function step(way) {
    history[way]();
    if (!current()) selected = '';
    refresh();
    onChange(work());
  }

  // Drawing on the picture.
  const drawing = () => current()?.type === 'drawing';
  let preview = null;
  const brushes = createBrushes({
    surface: cover, extras: false,
    toPoint(event) {
      if (!drawing()) return null;
      const area = cover.getBoundingClientRect();
      return [((event.clientX - area.left) / area.width) * BOARD_WIDTH, ((event.clientY - area.top) / area.height) * BOARD_HEIGHT];
    },
    getMarks: () => current()?.marks || [],
    setMarks: (marks) => { if (drawing()) change(changeLayer(work(), selected, { marks })); },
    onPreview(mark) { preview = mark; if (!transport.playing) repaint(); },
  });

  // Moving and resizing on the picture.
  const spotOf = (event) => {
    const area = cover.getBoundingClientRect();
    return [(event.clientX - area.left) / area.width, (event.clientY - area.top) / area.height];
  };
  cover.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drawing()) return;
    const [x, y] = spotOf(event);
    const resizing = event.target === handle;
    if (!resizing) {
      const hit = [...work().layers].reverse().find((layer) => {
        const place = compositor.places.get(layer.id);
        return isPlaced(layer) && place && isShowing(layer, transport.time) && Math.abs(x - place.x) < Math.max(0.03, place.width / 2) && Math.abs(y - place.y) < Math.max(0.03, place.height / 2);
      });
      select(hit?.id || '');
      if (!hit) return;
    }
    event.preventDefault();
    cover.focus({ preventScroll: true });
    cover.setPointerCapture(event.pointerId);
    const from = current();
    const firstReach = Math.hypot(x - from.x, y - from.y) || 0.01;
    const move = (next) => {
      const [nextX, nextY] = spotOf(next);
      const place = (value) => Math.round(Math.min(1.2, Math.max(-0.2, value)) * 1000) / 1000;
      if (resizing) change(changeLayer(work(), selected, { size: Math.round(Math.min(6, Math.max(0.05, (from.size * Math.hypot(nextX - from.x, nextY - from.y)) / firstReach)) * 1000) / 1000 }), 'drag');
      else change(changeLayer(work(), selected, { x: place(from.x + nextX - x), y: place(from.y + nextY - y) }), 'drag');
    };
    cover.addEventListener('pointermove', move);
    cover.addEventListener('lostpointercapture', () => { cover.removeEventListener('pointermove', move); history.endStep(); }, { once: true });
  });
  box.addEventListener('keydown', (event) => {
    if (event.target.closest('input, textarea, select')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      step(event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (event.key === ' ' && event.target === cover) { event.preventDefault(); void togglePlay(); return; }
    const layer = current();
    if (event.target !== cover || !layer) return;
    if (['Delete', 'Backspace'].includes(event.key)) { event.preventDefault(); change(removeLayer(work(), selected)); select(''); return; }
    const way = { ArrowLeft: { x: layer.x - 0.02 }, ArrowRight: { x: layer.x + 0.02 }, ArrowUp: { y: layer.y - 0.02 }, ArrowDown: { y: layer.y + 0.02 }, '+': { size: layer.size * 1.06 }, '=': { size: layer.size * 1.06 }, '-': { size: layer.size / 1.06 } }[event.key];
    if (!way || !isPlaced(layer)) return;
    event.preventDefault();
    change(changeLayer(work(), selected, way), 'keys');
  });
  view.addEventListener('dragover', (event) => event.preventDefault());
  view.addEventListener('drop', (event) => {
    event.preventDefault();
    if (event.dataTransfer.files.length) void addFiles([...event.dataTransfer.files]);
  });

  // Side panel, timeline and music.
  const side = makeElement('div', undefined, 'studio-side');
  const fields = createFields(side, {
    onChange(part, label) { change(selected ? changeLayer(work(), selected, part) : { ...work(), ...part }, label); },
    onDone: () => history.endStep(),
  });
  const style = stylePicker(work().style, (id) => change({ ...work(), style: id }));
  const bottom = makeElement('div', undefined, 'studio-bottom');
  const timeline = createTimeline(bottom, { getProject: work, change, endStep: () => history.endStep(), select, seek: (time) => transport.seek(time) });
  const music = createMusicGrid(bottom, { getLayer: current, onChange: (part, label) => change(changeLayer(work(), selected, part), label), getContext: () => sound.ready() });

  // Saving copies to this device.
  const saveBox = makeElement('details', undefined, 'studio-save');
  saveBox.append(makeElement('summary', '⬇ ' + t('Save a copy')));
  let saving = null;
  async function saveAs(kindOfFile) {
    if (saving) return;
    transport.stop();
    saveBox.open = false;
    saving = new AbortController();
    const stopSaving = makeButton(t('Stop'), () => saving?.abort());
    try {
      if (kindOfFile === 'picture') saveBlob(await savePicture(work(), files.blob, { time: Math.min(transport.time, work().seconds - 0.01) }), 'picture.png');
      else if (kindOfFile === 'sound') { say('Mixing the sound…'); saveBlob(await renderSound(work(), files.blob), 'sound.wav'); }
      else {
        say('Making the video. Keep this page open.');
        status.after(stopSaving);
        const made = await recordVideo(work(), files.blob, { signal: saving.signal, onProgress: (share) => { say('Making the video: {percent}%. Keep this page open.', { percent: Math.round(share * 100) }); } });
        saveBlob(made, made.name);
      }
      say('Saved to your downloads.');
    } catch (error) { say(error.message || 'This could not be saved.'); }
    stopSaving.remove();
    saving = null;
  }
  const saveList = makeElement('div', undefined, 'studio-save-list');
  saveList.append(makeButton('🖼️ ' + t('Picture (PNG)'), () => saveAs('picture')), makeButton('🎬 ' + t('Video'), () => saveAs('video')), makeButton('🎵 ' + t('Sound (WAV)'), () => saveAs('sound')));
  saveBox.append(saveList);

  const full = makeButton(t('Fill the window'), () => {}, 'stage-icon is-wide');
  const top = makeElement('div', undefined, 'studio-top');
  top.append(style.box, saveBox, full);
  const playBar = makeElement('div', undefined, 'studio-play');
  playBar.append(play, now, actions);
  const main = makeElement('div', undefined, 'studio-main');
  main.append(view, brushes.bar, playBar, status);
  box.append(idea, addBar, top, main, side, bottom);
  root.append(box);
  fullscreenControl(box, full);

  // The line being drawn shows on top of its layer before it is saved.
  const withPreview = () => (preview ? changeLayer(work(), selected, { marks: [...current().marks, preview], reveal: false }) : work());
  transport = createTransport({
    getProject: withPreview, compositor, sound,
    onTime(time) {
      now.textContent = `${clock(time)} / ${clock(work().seconds)}`;
      timeline.mark(time);
      const layer = current();
      if (layer?.type === 'music') music.mark(layer, transport?.playing ? time : null);
    },
    onStop() { showPlay(); repaint(); },
  });

  function refresh() {
    const project = work();
    const layer = current();
    if (!transport.playing) compositor.setShape(project.shape, EDIT_SHARPNESS);
    compositor.tidy(project);
    empty.hidden = project.layers.length > 0;
    paper.dataset.shape = project.shape;
    for (const action of forLayer) action.disabled = !layer;
    split.hidden = project.kind === 'picture';
    whole.setAttribute('aria-pressed', String(!layer));
    undo.disabled = !history.canUndo;
    redo.disabled = !history.canRedo;
    play.hidden = now.hidden = project.kind === 'picture';
    brushes.bar.hidden = !drawing();
    cover.classList.toggle('is-drawing', drawing());
    fields.show(layer, project);
    timeline.show(project, selected);
    music.box.hidden = layer?.type !== 'music';
    if (layer?.type === 'music') music.show(layer);
    style.show(project.style);
    // Music alone needs no picture.
    view.hidden = project.kind === 'music' && project.layers.every(isSound);
    if (!transport.playing) repaint();
  }
  showPlay();
  if (kind === 'music' && !first) add('music');
  refresh();
  history.endStep();

  return {
    get project() { return work(); },
    setProject(next) {
      history.change(readProject(next));
      if (!current()) selected = '';
      refresh();
    },
    stop: () => transport.stop(),
    destroy() {
      destroyed = true;
      saving?.abort();
      recording?.stop();
      transport.stop();
      brushes.stop();
      sound.destroy();
      compositor.destroy();
      box.remove();
    },
  };
}
