/*
 * Create Pillar — Media Studio editor
 * What it does: Edits uploaded or blank media (trim, resize, convert) and saves work offline.
 * Branch: pillar/create (merges to main)
 * Connects to: ./api.js, ./helper-ai.js, ./offline-sync.js, ./file-download.js
 */
import { request } from './api.js';
import { downloadLink } from './file-download.js';
import { createHelperAi } from './helper-ai.js';
import { appLanguage, t } from './i18n.js';
import { savedWork, keepWork, supportsSync } from './offline-sync.js';

const onVercel = document.documentElement.hasAttribute('data-vercel');
const MB = 1024 * 1024;
const sections = {
  time: [
    ['start', 'Start time (seconds)', 0, 300, 0, 'any'],
    ['end', 'End time (seconds, 0 means full length)', 0, 300, 0, 'any'],
  ],
  picture: [
    ['rotation', 'Rotate clockwise (degrees)', [0, 90, 180, 270]],
    ['crop', 'Center crop (%)', 50, 100, 100, 'any'],
    ['brightness', 'Brightness', -35, 35, 0, 'any'],
    ['contrast', 'Contrast (%)', 50, 150, 100, 'any'],
    ['saturation', 'Saturation (%)', 0, 200, 100, 'any'],
  ],
  sound: [
    ['volume', 'Volume (%)', 0, 200, 100, 'any'],
    ['fade', 'Fade in and out (seconds)', 0, 5, 0, 'any'],
    ['noise', 'Reduce background noise', 'checkbox'],
  ],
};
const extensions = {
  photo: /\.(jpe?g|png|webp|gif)$/i,
  audio: /\.(mp3|wav|flac|ogg|oga|opus|aac|m4a)$/i,
  video: /\.(mp4|webm|mov|mkv|m4v|3gp)$/i,
};

export function asBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, content: reader.result.split(',')[1] });
    reader.onerror = () => reject(new Error('A file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function mediaKind(file) {
  if (file.type.startsWith('image/')) return 'photo';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('video/')) return 'video';
  return Object.keys(extensions).find((kind) => extensions[kind].test(file.name));
}

function control([name, text, low, high, initial, step]) {
  const label = document.createElement('label');
  const caption = document.createElement('span');
  caption.textContent = t(text);
  if (Array.isArray(low)) {
    const input = document.createElement('select');
    input.name = name;
    for (const option of low) input.add(new Option(String(option), option));
    label.append(caption, input);
  } else {
    const input = document.createElement('input');
    input.name = name;
    if (low === 'checkbox') {
      input.type = 'checkbox';
      label.className = 'studio-check';
      label.append(input, caption);
    } else {
      Object.assign(input, { type: 'number', min: low, max: high, step, value: initial });
      input.required = true;
      label.append(caption, input);
    }
  }
  return label;
}

function renderLocally(file, kind, settings, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/media-render-worker.js');
    function finish(error, result) {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
      if (error) reject(new Error(error));
      else resolve(result);
    }
    const cancel = () => finish('Media rendering was canceled.');
    worker.onmessage = ({ data }) => finish(data.error, data.file);
    worker.onerror = () => finish(
      navigator.onLine
        ? 'Could not load the browser media engine. Refresh and try again.'
        : 'Download the offline media tools before editing without a connection.',
    );
    signal.addEventListener('abort', cancel, { once: true });
    worker.postMessage({ file, kind, settings });
  });
}

export function createMediaEditor(root, { getSession, onUse } = {}) {
  root.innerHTML = `
    <div class="studio-shell">
      <form>
        <label><span data-msg>Choose a media file</span><input name="source" type="file" accept="image/*,audio/*,video/*,.mkv,.m4a,.flac,.opus"></label>
        <p class="studio-hint" data-msg>${onVercel ? 'Up to 3 MiB per source file. Audio and video can be up to 5 minutes long.'
          : 'Up to 10 MB per file. Audio and video can be up to 5 minutes long.'}</p>
        <p class="studio-hint" data-msg>Learn Create Play Chat processes files for preview. Your edits are saved to the library when you attach them and save the entry.</p>
        <div data-work hidden>
          <div class="studio-sample">
            <section>
              <h3 data-msg>Original</h3>
              <div class="studio-preview" data-original></div>
              <p class="studio-hint" data-duration></p>
            </section>
            <section>
              <h3 data-msg>Edited preview</h3>
              <div class="studio-preview" data-preview><p data-msg>Apply edits to preview the result.</p></div>
            </section>
          </div>
          <fieldset data-controls>
            <legend data-msg>Manual controls</legend>
            <div data-time class="studio-control-grid"></div>
            <div data-picture class="studio-control-grid"></div>
            <div data-sound class="studio-control-grid"></div>
          </fieldset>
          <details class="studio-section">
            <summary data-msg>AI-assisted edits</summary>
            <p class="studio-hint" data-msg>Your selected AI uses the edit instructions, settings, and clip duration to suggest changes.</p>
            <label><span data-msg>Describe the edit</span><textarea name="instruction" maxlength="500" rows="2"></textarea></label>
            <div class="tool-actions"><button type="button" class="ai-provider-button" data-ai-provider data-msg>AI provider</button><button type="button" class="tool-button" data-ai data-msg>Suggest edits</button></div>
          </details>
          <div class="tool-actions">
            <button type="submit" class="primary" data-apply data-msg>Apply edits</button>
            <span data-export hidden></span>
            <button type="button" class="tool-button" data-use hidden data-msg>Attach edited file</button>
            <button type="button" class="tool-button" data-save-library hidden data-msg>Save edited file to My library</button>
          </div>
        </div>
      </form>
      <p class="studio-status" role="status" aria-atomic="true"></p>
    </div>`;
  for (const node of root.querySelectorAll('[data-msg]')) node.textContent = t(node.textContent);
  const form = root.querySelector('form');
  const sourceInput = form.elements.source;
  const work = root.querySelector('[data-work]');
  const original = root.querySelector('[data-original]');
  const output = root.querySelector('[data-preview]');
  const durationLabel = root.querySelector('[data-duration]');
  const status = root.querySelector('[role="status"]');
  const apply = root.querySelector('[data-apply]');
  const ai = root.querySelector('[data-ai]');
  const assistant = createHelperAi(root.querySelector('[data-ai-provider]'));
  const download = root.querySelector('[data-export]');
  const use = root.querySelector('[data-use]');
  const fields = root.querySelector('[data-controls]');
  const saveLibrary = root.querySelector('[data-save-library]');
  const groups = Object.keys(sections).map((name) => [name, root.querySelector(`[data-${name}]`)]);
  const formats = new Intl.NumberFormat(appLanguage, { maximumFractionDigits: 2 });
  let current = null;
  let rendered = null;
  let generation = 0;
  let activeFetch;
  let localSession;

  const announce = (message = '') => { status.textContent = t(message); };
  const ready = getSession || (() => {
    localSession ??= request('/api/session', {}).catch((error) => {
      localSession = null;
      throw error;
    });
    return localSession;
  });

  function showSample(panel, url, kind, title) {
    const sample = document.createElement(kind === 'photo' ? 'img' : kind);
    sample.src = url;
    if (kind === 'photo') sample.alt = title;
    else {
      sample.setAttribute('aria-label', title);
      sample.controls = true;
      sample.preload = 'metadata';
      if (kind === 'video') sample.playsInline = true;
    }
    panel.replaceChildren(sample);
    return sample;
  }

  function clearOutput() {
    if (rendered) URL.revokeObjectURL(rendered.url);
    rendered = null;
    download.hidden = use.hidden = saveLibrary.hidden = true;
    download.replaceChildren();
    const instruction = document.createElement('p');
    instruction.textContent = t('Apply edits to preview the result.');
    output.replaceChildren(instruction);
  }

  function reset() {
    generation += 1;
    activeFetch?.abort();
    if (current) URL.revokeObjectURL(current.url);
    current = null;
    clearOutput();
    work.hidden = true;
    original.replaceChildren();
    form.reset();
    ai.disabled = apply.disabled = fields.disabled = false;
    durationLabel.textContent = '';
    announce();
  }

  function loadFile(file, preserveInput = false) {
    const note = form.elements.instruction.value;
    if (!preserveInput) sourceInput.value = '';
    generation += 1;
    activeFetch?.abort();
    if (current) URL.revokeObjectURL(current.url);
    current = null;
    clearOutput();
    original.replaceChildren();
    durationLabel.textContent = '';
    work.hidden = true;
    ai.disabled = apply.disabled = fields.disabled = false;
    form.elements.instruction.value = note;
    announce();
    if (!file) return;
    const kind = mediaKind(file);
    if (!kind) return announce('Choose a supported photo, audio file, or video.');
    if (!file.size) return announce('Choose a file that is not empty.');
    if (onVercel && file.size > 3 * MB) return announce('The source file must be 3 MiB or smaller.');
    if (!onVercel && file.size > 10 * MB) return announce('Each file must be 10 MB or smaller.');
    current = { file, kind, url: URL.createObjectURL(file), duration: null };
    work.hidden = false;
    const currentSource = current;
    for (const [name, group] of groups) {
      group.hidden = (kind === 'photo' && name !== 'picture') || (kind === 'audio' && name === 'picture');
      group.replaceChildren(...(group.hidden ? [] : sections[name].map(control)));
    }
    const sample = showSample(original, current.url, kind, t('Original') + ' · ' + file.name);
    sample.addEventListener('loadedmetadata', () => {
      if (current === currentSource && Number.isFinite(sample.duration) && sample.duration > 0) {
        current.duration = sample.duration;
        durationLabel.textContent = t('Duration: {time} seconds', { time: formats.format(sample.duration) });
      }
    });
    sample.addEventListener('error', () => {
      if (current === currentSource) durationLabel.textContent = t('The original preview is unavailable in this browser.');
    });
  }

  function settings() {
    return Object.fromEntries([...fields.querySelectorAll('input, select')].map((input) =>
      [input.name, input.type === 'checkbox' ? Number(input.checked) : Number(input.value)]));
  }

  function keepProject() {
    if (onUse || !supportsSync || !current) return;
    keepWork('media-draft', { file: current.file, edits: settings() }).catch(() => {});
  }

  function showOutput(selected, file) {
    rendered = { file, url: URL.createObjectURL(file) };
    showSample(output, rendered.url, selected.kind, t('Edited preview'));
    download.replaceChildren(downloadLink(rendered.url, t('Download edited file'), file.name));
    download.hidden = false;
    use.hidden = !onUse;
    saveLibrary.hidden = !!onUse || !supportsSync;
    announce('Your edited file is ready.');
  }

  async function perform(message, action, local = false) {
    if (!current || apply.disabled) return;
    const version = generation;
    const controller = new AbortController();
    activeFetch = controller;
    apply.disabled = ai.disabled = fields.disabled = true;
    announce(message);
    try {
      if (!local) await ready();
      if (version !== generation) return;
      const result = await action(controller.signal);
      if (version === generation) result();
    } catch (error) {
      if (version === generation) announce(error.message || 'The media editor is temporarily unavailable.');
    } finally {
      if (version === generation) {
        activeFetch = null;
        apply.disabled = ai.disabled = fields.disabled = false;
      }
    }
  }

  sourceInput.addEventListener('change', async () => {
    loadFile(sourceInput.files[0], true);
    if (supportsSync && !onUse) {
      await ready().catch(() => {});
      keepProject();
    }
  });
  fields.addEventListener('input', () => { clearOutput(); announce(); keepProject(); });
  ai.addEventListener('click', async () => {
    const instruction = form.elements.instruction.value.trim();
    if (!current || !instruction) {
      announce('Describe the edits you want first.');
      form.elements.instruction.focus();
      return;
    }
    const data = { kind: current.kind, instruction, settings: settings(), duration: current.duration };
    await perform('AI is suggesting edits…', async (signal) => {
      const result = await assistant.suggest(data, signal);
      return () => {
        const changes = Object.entries(result.settings);
        if (!changes.length) return announce('The suggested settings already match your controls.');
        clearOutput();
        for (const [name, value] of changes) {
          const input = form.elements.namedItem(name);
          if (!input) continue;
          if (input.type === 'checkbox') input.checked = Boolean(value);
          else input.value = value;
        }
        announce('AI settings are ready to review. Apply edits to see the result.');
      };
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current || !form.reportValidity()) return;
    const selected = current;
    const data = { kind: selected.kind, settings: settings() };
    clearOutput();
    if (onVercel || (supportsSync && !navigator.onLine)) {
      await perform('Rendering your edited file…', async signal => {
        const renderedFile = await renderLocally(selected.file, selected.kind, data.settings, signal);
        return () => showOutput(selected, renderedFile);
      }, true);
      return;
    }
    await perform('Rendering your edited file…', async (signal) => {
      data.file = await asBase64(selected.file);
      let response;
      try {
        response = await fetch('/api/media/render', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data), signal,
        });
      } catch (error) {
        if (!supportsSync || signal.aborted) throw error;
        const file = await renderLocally(selected.file, selected.kind, data.settings, signal);
        return () => showOutput(selected, file);
      }
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'The media editor is temporarily unavailable.');
      }
      const blob = await response.blob();
      const mime = response.headers.get('Content-Type');
      const disposition = response.headers.get('Content-Disposition') || '';
      const name = disposition.split("filename*=UTF-8''")[1];
      const file = new File([blob], name ? decodeURIComponent(name) : 'edited-media', { type: mime });
      return () => showOutput(selected, file);
    });
  });
  use.addEventListener('click', () => { if (rendered) onUse(rendered.file); });
  saveLibrary.addEventListener('click', async () => {
    const file = rendered?.file;
    if (!file || saveLibrary.disabled) return;
    saveLibrary.disabled = true;
    try {
      await ready();
      const result = await request('/api/uploads/save', {
        kind: 'topic', subject: t('Edited media'), topic: file.name.slice(0, 120),
        content: '', public: false, files: [await asBase64(file)],
      });
      announce(result.pending ? 'Saved on this device. Changes sync when you reconnect.' : 'Edited file saved to My library.');
      if (rendered?.file === file) saveLibrary.hidden = true;
    } catch (error) { announce(error.message); }
    finally { saveLibrary.disabled = false; }
  });

  if (supportsSync && !onUse) {
    savedWork('media-draft').then(project => {
      if (!project || current) return;
      loadFile(project.file);
      for (const [name, value] of Object.entries(project.edits)) {
        const input = form.elements.namedItem(name);
        if (!input) continue;
        if (input.type === 'checkbox') input.checked = !!value;
        else input.value = value;
      }
    }).catch(() => {});
  }

  return { loadFile, reset };
}
