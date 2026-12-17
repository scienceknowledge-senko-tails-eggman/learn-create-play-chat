/*
 * Create Pillar — Media Studio blank projects
 * What it does: Starts new drawings, music and sound, or video storyboards from scratch.
 * Branch: pillar/create (merges to main)
 * Connects to: ./media-editor.js, ./i18n.js
 */
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const colors = ['#e9defc', '#a5e6c7', '#f6d588', '#ffd8d2', '#6950a8'];
function makeElement(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = t(text);
  return node;
}
function button(text, handler) {
  const action = makeElement('button', text);
  action.type = 'button';
  action.className = 'tool-button';
  action.addEventListener('click', handler);
  return action;
}
function field(title, type, value) {
  const label = makeElement('label', title);
  const input = makeElement('input');
  input.type = type;
  input.value = value;
  label.append(input);
  return [label, input];
}
function swatches() {
  const label = makeElement('label', 'Scene color'),
    input = makeElement('select');
  for (const [i, name] of ['Purple', 'Green', 'Yellow', 'Pink', 'Deep violet'].entries())
    input.add(new Option(t(name), colors[i]));
  label.append(input);
  return [label, input];
}
function canvas(root, width, height, label) {
  const screen = makeElement('canvas');
  screen.width = width;
  screen.height = height;
  screen.setAttribute('aria-label', t(label));
  root.append(screen);
  return [screen, screen.getContext('2d')];
}
function toFile(blob, name) {
  if (!blob?.size) throw new Error(t('This project could not be exported.'));
  return new File([blob], name, { type: blob.type });
}

function drawing(root, finish) {
  const controls = makeElement('div');
  controls.className = 'media-creator-tools';
  const [background, colorPicker] = swatches();
  const [ink, pen] = field('Pen color', 'color', '#3b2961');
  const [width, stroke] = field('Pen width', 'range', 6);
  stroke.min = 1;
  stroke.max = 38;
  const [label, title] = field('Text to add', 'text', '');
  title.maxLength = 42;
  controls.append(background, ink, width, label);
  root.append(controls);
  const [screen, context] = canvas(root, 640, 400, 'Drawing canvas');
  const undo = [];
  const backdrop = () => {
    context.fillStyle = colorPicker.value;
    context.fillRect(0, 0, screen.width, screen.height);
  };
  backdrop();
  function checkpoint() {
    undo.push(context.getImageData(0, 0, screen.width, screen.height));
    if (undo.length > 12) undo.shift();
  }
  let previous;
  function point(event) {
    const bounds = screen.getBoundingClientRect();
    return [
      ((event.clientX - bounds.left) * screen.width) / bounds.width,
      ((event.clientY - bounds.top) * screen.height) / bounds.height,
    ];
  }
  screen.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    checkpoint();
    previous = point(event);
    screen.setPointerCapture(event.pointerId);
  });
  screen.addEventListener('pointermove', (event) => {
    if (!previous) return;
    const next = point(event);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = pen.value;
    context.lineWidth = Number(stroke.value);
    context.beginPath();
    context.moveTo(...previous);
    context.lineTo(...next);
    context.stroke();
    previous = next;
  });
  screen.addEventListener('lostpointercapture', () => {
    previous = undefined;
  });
  controls.append(
    button('Fill canvas', () => {
      checkpoint();
      backdrop();
    }),
    button('Add text', () => {
      if (!title.value) return;
      checkpoint();
      context.fillStyle = pen.value;
      context.font = 'bold 50px system-ui';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(title.value, screen.width / 2, screen.height / 2, screen.width - 40);
    }),
    button('Undo drawing', () => {
      if (undo.length) context.putImageData(undo.pop(), 0, 0);
    }),
    button('Use drawing in editor', () =>
      screen.toBlob((blob) => finish(toFile(blob, 'playground-drawing.png'))),
    ),
  );
}

let audio;
const beats = ['Kick', 'Snare', 'Hi-hat', 'Bass'];
function beatSample(track, i, count, rate) {
  const time = i / rate,
    envelope = Math.pow(1 - i / count, 3);
  const seed = Math.sin(i * 77.36 + count) * 17293;
  const noise = (seed - Math.floor(seed)) * 2 - 1;
  if (track === 0) return Math.sin(2 * Math.PI * (110 * time - 75 * time * time)) * envelope;
  if (track === 1) return (0.38 * Math.sin(2 * Math.PI * 188 * time) + noise * 0.28) * envelope;
  if (track === 2) return (noise * 0.43 + (i % 2 ? -0.15 : 0.15)) * envelope ** 3;
  return (Math.sin(2 * Math.PI * 82.4 * time) + 0.26 * Math.sin(2 * Math.PI * 164.8 * time)) * envelope * 0.62;
}
function waveform(samples, rate) {
  const data = new ArrayBuffer(44 + 2 * samples.length),
    view = new DataView(data);
  function stamp(offset, value) {
    for (const [i, letter] of [...value].entries()) view.setUint8(offset + i, letter.charCodeAt(0));
  }
  stamp(0, 'RIFF');
  view.setUint32(4, data.byteLength - 8, true);
  stamp(8, 'WAVE');
  stamp(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, 2 * rate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  stamp(36, 'data');
  view.setUint32(40, 2 * samples.length, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true));
  return new Blob([data], { type: 'audio/wav' });
}
function sequencer(root, finish) {
  const [tempo, bpm] = field('Tempo (bpm)', 'number', 105);
  bpm.min = 50;
  bpm.max = 190;
  const tools = makeElement('div');
  tools.className = 'media-creator-tools';
  const grid = makeElement('div');
  grid.className = 'beat-grid';
  const pattern = beats.map(() => Array(16).fill(false));
  const defaults = [
    [0, 8],
    [4, 12],
    [2, 6, 10, 14],
    [0, 6, 8, 14],
  ];
  const gain = [];
  for (const [row, name] of beats.entries()) {
    const [volume, slider] = field(name + ' volume', 'range', 62);
    slider.min = 0;
    slider.max = 100;
    tools.append(volume);
    gain.push(slider);
    grid.append(makeElement('strong', name));
    for (let step = 0; step < 16; step++) {
      const hit = button(String(step + 1), () => {
        pattern[row][step] = !pattern[row][step];
        hit.setAttribute('aria-pressed', String(pattern[row][step]));
      });
      hit.setAttribute('aria-label', t('{track} beat {number}', { track: t(name), number: step + 1 }));
      hit.dataset.column = String(step);
      hit.setAttribute('aria-pressed', 'false');
      grid.append(hit);
    }
  }
  tools.prepend(tempo);
  let playback;
  let playhead;
  let column = -1;
  function markStep(step) {
    if (column === step) return;
    for (const pad of grid.querySelectorAll('[data-playing]')) pad.removeAttribute('data-playing');
    if (step >= 0) {
      for (const pad of grid.querySelectorAll('[data-column="' + step + '"]')) pad.setAttribute('data-playing', '');
    }
    column = step;
  }
  function samples() {
    const rate = 24000;
    const step = Math.round((rate * 60) / Math.max(50, Math.min(190, Number(bpm.value) || 105)) / 4);
    const floats = new Float32Array(step * 16);
    for (const [row, hits] of pattern.entries())
      for (const [index, isHit] of hits.entries()) {
        if (!isHit) continue;
        const count = Math.min(Math.round(rate * [0.23, 0.18, 0.12, 0.25][row]), floats.length - step * index);
        for (let i = 0; i < count; i++)
          floats[step * index + i] += ((beatSample(row, i, count, rate) * Number(gain[row].value)) / 100) * 0.7;
      }
    return [floats, rate];
  }
  tools.append(
    button('Load starter beat', () => {
      [...grid.querySelectorAll('button')].forEach((hit, index) => {
        const row = Math.floor(index / 16),
          column = index % 16;
        pattern[row][column] = defaults[row].includes(column);
        hit.setAttribute('aria-pressed', String(pattern[row][column]));
      });
    }),
    button('Play beat', async () => {
      try {
        playback?.stop();
      } catch {
        /* Previous beat finished. */
      }
      const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioContextClass) return;
      audio ||= new AudioContextClass();
      await audio.resume();
      const [values, rate] = samples();
      const buffer = audio.createBuffer(1, values.length, rate);
      buffer.copyToChannel(values, 0);
      const source = audio.createBufferSource();
      playback = source;
      source.buffer = buffer;
      source.connect(audio.destination);
      const started = audio.currentTime;
      source.start(started);
      source.addEventListener('ended', () => {
        if (playback !== source) return;
        cancelAnimationFrame(playhead);
        markStep(-1);
        playback = undefined;
      }, { once:true });
      cancelAnimationFrame(playhead);
      function followBeat() {
        if (playback !== source) return;
        if (root.hidden) {
          source.stop();
          return;
        }
        markStep(Math.min(15, Math.floor(16 * (audio.currentTime - started) / buffer.duration)));
        playhead = requestAnimationFrame(followBeat);
      }
      followBeat();
    }),
    button('Stop playback', () => {
      try {
        playback?.stop();
      } catch {
        /* Already stopped. */
      }
    }),
    button('Use beat in editor', () => finish(toFile(waveform(...samples()), 'playground-beat.wav'))),
  );
  const view = makeElement('div');
  view.className = 'beat-grid-wrap';
  view.append(grid);
  root.append(tools, view);
}

function video(root, finish, status) {
  const [screen, context] = canvas(root, 480, 270, 'Storyboard preview');
  const timeline = makeElement('ol');
  timeline.className = 'media-timeline';
  const tools = makeElement('div');
  tools.className = 'media-creator-tools';
  let scenes = [];
  let busy = false;
  let demo;
  function draw(scene, progress = 0) {
    context.fillStyle = scene.color;
    context.fillRect(0, 0, screen.width, screen.height);
    if (scene.photo) {
      const ratio = Math.min(screen.width / scene.photo.width, screen.height / scene.photo.height);
      const photoWidth = scene.photo.width * ratio,
        photoHeight = scene.photo.height * ratio;
      context.drawImage(scene.photo, (screen.width - photoWidth) / 2, (screen.height - photoHeight) / 2, photoWidth, photoHeight);
    }
    context.fillStyle = '#b48eda';
    context.beginPath();
    const shift = motionIsReduced() ? 0 : progress * 122;
    context.arc(43 + shift, 46, 24, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = '#3d2956';
    context.fillRect(16, 178, 448, 65);
    context.fillStyle = '#fff8ed';
    context.font = 'bold 24px system-ui';
    context.textAlign = 'center';
    context.fillText(scene.text, screen.width / 2, 219, screen.width - 54);
  }
  function update() {
    draw(scenes[0] || { text: '', color: colors[0] });
  }
  function render() {
    timeline.replaceChildren(
      ...scenes.map((scene, index) => {
        const row = makeElement('li');
        const [title, text] = field('Title or caption', 'text', scene.text);
        text.maxLength = 52;
        text.addEventListener('input', () => {
          scene.text = text.value;
          draw(scene);
        });
        const [length, seconds] = field('Seconds', 'number', scene.seconds);
        seconds.min = 1;
        seconds.max = 4;
        seconds.addEventListener('change', () => {
          scene.seconds = Math.max(1, Math.min(4, Number(seconds.value) || 1));
        });
        const [color, swatch] = swatches();
        swatch.value = scene.color;
        swatch.addEventListener('change', () => {
          scene.color = swatch.value;
          draw(scene);
        });
        const [picture, photo] = field('Scene image (optional)', 'file', '');
        photo.accept = 'image/*';
        photo.addEventListener('change', async () => {
          const file = photo.files[0];
          if (!file || file.size > 4 * 1024 * 1024) return;
          try {
            scene.photo?.close();
            scene.photo = await createImageBitmap(file);
            draw(scene);
          } catch {
            status.textContent = t('Choose a supported photo, audio file, or video.');
          }
        });
        row.append(
          title,
          length,
          color,
          picture,
          button('Preview scene', () => draw(scene)),
          button('Move scene earlier', () => {
            if (index > 0) {
              [scenes[index - 1], scenes[index]] = [scene, scenes[index - 1]];
              render();
            }
          }),
          button('Remove scene', () => {
            if (scenes.length > 1) {
              scene.photo?.close();
              scenes = scenes.filter((item) => item !== scene);
              render();
            }
          }),
        );
        return row;
      }),
    );
    update();
  }
  function add() {
    if (scenes.length >= 5) return;
    scenes.push({
      text: t(scenes.length ? 'Next scene' : 'My first video'),
      color: colors[scenes.length],
      seconds: 2,
    });
    render();
  }
  const create = button('Use video in editor', () => {
    if (busy) return;
    if (!screen.captureStream || !window.MediaRecorder) {
      status.textContent = t('Video export is unavailable in this browser.');
      return;
    }
    let stream, recording;
    try {
      stream = screen.captureStream(25);
      const types = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type));
      recording = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 740000 });
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      status.textContent = t('Video export is unavailable in this browser.');
      return;
    }
    busy = true;
    create.disabled = true;
    status.textContent = t('Building your video…');
    const copy = scenes.map((scene) => ({ ...scene })),
      buffers = [];
    const total = copy.reduce((sum, scene) => sum + scene.seconds, 0);
    let start;
    function paint(now) {
      start ??= now;
      let seconds = (now - start) / 1000;
      let i = 0;
      while (i < copy.length - 1 && seconds >= copy[i].seconds) seconds -= copy[i++].seconds;
      draw(copy[i], Math.min(1, seconds / copy[i].seconds));
      if (now - start < total * 1000 && recording.state === 'recording') demo = requestAnimationFrame(paint);
      else if (recording.state === 'recording') recording.stop();
    }
    const cleanup = () => {
      busy = false;
      create.disabled = false;
      cancelAnimationFrame(demo);
      stream.getTracks().forEach((track) => track.stop());
    };
    recording.addEventListener('dataavailable', (event) => {
      if (event.data.size) buffers.push(event.data);
    });
    recording.addEventListener('error', () => {
      cleanup();
      status.textContent = t('This project could not be exported.');
    });
    recording.addEventListener('stop', async () => {
      cleanup();
      if (!buffers.length) return;
      const type = recording.mimeType.split(';')[0] || buffers[0].type;
      let blob = new Blob(buffers, { type });
      try {
        if (type.includes('webm')) {
          await import('./vendor/fix-webm-duration.js');
          blob = await window.ysFixWebmDuration(blob, total * 1000, { logger: false });
        }
        finish(toFile(blob, 'playground-video.' + (type.includes('mp4') ? 'mp4' : 'webm')));
      } catch (error) {
        status.textContent = t(error.message);
      }
    });
    recording.start();
    demo = requestAnimationFrame(paint);
  });
  tools.append(button('Add scene', add), create);
  root.prepend(tools, timeline);
  add();
}

export function createBlankProjects(root, onFile) {
  const nav = makeElement('div');
  nav.className = 'tool-actions';
  const panels = makeElement('div');
  const status = makeElement('p');
  status.setAttribute('role', 'status');
  const back = button('Back to studio', () => {
    const current = nav.querySelector('[aria-pressed="true"]');
    close();
    current?.focus();
  });
  back.hidden = true;
  function close() {
    for (const panel of panels.children) panel.hidden = true;
    for (const control of nav.children) control.setAttribute('aria-pressed', 'false');
    delete root.dataset.project;
    back.hidden = true;
  }
  const finish = (file) => {
    status.textContent = t('Your project is ready in the editor.');
    onFile(file);
  };
  for (const [kind, name, build] of [
    ['drawing', 'Drawing', drawing],
    ['music', 'Music and sound', sequencer],
    ['storyboard', 'Video storyboard', video],
  ]) {
    const panel = makeElement('section');
    panel.hidden = true;
    panel.className = 'media-creator-panel';
    const toggle = button(name, () => {
      const open = panel.hidden;
      close();
      if (!open) return;
      if (!panel.childElementCount) build(panel, finish, status);
      panel.hidden = false;
      toggle.setAttribute('aria-pressed', 'true');
      root.dataset.project = kind;
      back.hidden = false;
    });
    toggle.setAttribute('aria-pressed', 'false');
    nav.append(toggle);
    panels.append(panel);
  }
  root.append(nav, back, panels, status);
  return close;
}
