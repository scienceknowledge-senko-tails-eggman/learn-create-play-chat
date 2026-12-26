/*
 * Create Pillar — Composer
 * What it does: One place to build any post from blocks: text, games, worlds, Studio scenes, books, boards, quizzes and files.
 * Branch: pillar/create (merges to main)
 * Connects to: ./media.js, ./block-editors.js, ./composer-room.js, ./post-cover.js, ../learn/post-format.js, ../learn/post-viewer.js, /api/uploads
 */
import { request } from './api.js';
import { BIG_EDITORS, openEditor } from './block-editors.js';
import { postChanged } from './composer-room.js';
import { t } from './i18n.js';
import { makeButton, makeElement } from './learn-stage.js';
import { makeCover } from './post-cover.js';
import { saveDraft } from './post-drafts.js';
import { asBase64, COVER_NAME, fileBlob, fileFamily, MAX_FILES, MAX_POST_BYTES, MAX_SAVE_BYTES } from './post-files.js';
import { blockFiles, blockIsEmpty, BLOCKS, MAX_BLOCKS, MAX_CONTENT, newBlock, POST_KINDS, postKind, writePost } from './post-format.js';
import { showPost } from './post-viewer.js';
import { recordVideo } from './studio-player.js';
import { isSound, newLayer, newProject, readProject } from './studio-project.js';

const DRAFT_WAIT_MS = 1200;
const SUBJECTS = ['Technology', 'Robotics', 'Engineering', 'Math', 'Science', 'Farming', 'Autism', 'ADHD', 'Healthcare', 'Philosophy', 'Education', 'Color vision', 'Hearing access', 'Vision access', 'Art', 'Music', 'Stories', 'Fun'];

// Only base64 raster image previews are safe to decode locally; never fetch arbitrary URLs.
const SAFE_PREVIEW_ADDRESS = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const LARGEST_PREVIEW = 40_000;

/* The photos, videos and sounds of one post. */
function createFiles(saved = []) {
  const list = new Map(saved.map((file) => [file.id, file]));
  const get = (id) => list.get(id);
  return {
    all: () => [...list.values()],
    get,
    add(blob) {
      const file = { id: crypto.randomUUID(), name: blob.name || 'file', size: blob.size, mediaType: blob.type.split(';')[0], blob };
      list.set(file.id, file);
      return file;
    },
    async addPreview(id, name, address) {
      if (list.has(id) || typeof address !== 'string') return;
      if (address.length > LARGEST_PREVIEW || !SAFE_PREVIEW_ADDRESS.test(address)) return;
      const blob = await (await fetch(address)).blob();
      list.set(id, { id, name: String(name || 'photo').slice(0, 120), size: blob.size, mediaType: blob.type, blob, preview: true });
    },
    async blob(id) {
      const file = get(id);
      if (!file) throw new Error('This file is unavailable.');
      return fileBlob(file);
    },
  };
}

// How small a video must be to fit in one save, from its length.
export const bitsToFit = (seconds) => Math.min(2_600_000, Math.floor((MAX_SAVE_BYTES * 0.86 * 8) / seconds / 1.15));

/* Splits files into groups that each fit in one save. */
export function groupFiles(files, limit = MAX_SAVE_BYTES) {
  const groups = [[]];
  let size = 0;
  for (const file of files) {
    if (size + file.size > limit && groups.at(-1).length) { groups.push([]); size = 0; }
    groups.at(-1).push(file);
    size += file.size;
  }
  return groups;
}

/*
 * `start` is { id, revision, kind, subject, topic, public, blocks, files }.
 * `onSaved(entry, pending)` runs after a save, `onClose` when leaving.
 */
export function createComposer(root, start, { draftKey, onSaved, onClose }) {
  let post = { kind: start.kind, subject: start.subject || '', topic: start.topic || '', blocks: start.blocks };
  let { id: entryId, revision } = start;
  let onServer = new Set((start.files || []).filter((file) => !file.blob).map((file) => file.id));
  let wantsPublic = Boolean(start.public);
  let isPublic = Boolean(start.public && entryId);
  let room = null;
  let saving = false;
  // Opening an editor is not a change, so it does not make a draft.
  let started = false;
  let destroyed = false;
  let showing = null;
  let draftTimer;
  const files = createFiles(start.files);
  const editors = new Map();

  const box = makeElement('article', undefined, 'composer');
  const status = makeElement('p', undefined, 'composer-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  const say = (text, fields) => { status.textContent = text ? t(text, fields) : ''; };

  const top = makeElement('header', undefined, 'composer-top');
  const back = makeButton('← ' + t('Workshop'), onClose, 'chip');
  const heading = makeElement('h1');
  heading.tabIndex = -1;
  const saved = makeElement('small', undefined, 'composer-saved');
  const look = makeButton('👁 ' + t('Preview'), () => togglePreview(), 'game-button');
  top.append(back, heading, saved, look);

  const details = makeElement('div', undefined, 'post-row composer-details');
  const field = (label, input) => { const holder = makeElement('label', t(label), 'post-field'); holder.append(input); details.append(holder); return input; };
  const title = field('Title', makeElement('input'));
  Object.assign(title, { maxLength: 120, dir: 'auto', value: post.topic, placeholder: t('Give it a name') });
  title.addEventListener('input', () => change({ topic: title.value }));
  const kind = field('Shows in Explore as', makeElement('select'));
  for (const item of POST_KINDS) kind.add(new Option(`${item.icon} ${t(item.name)}`, item.id));
  kind.value = post.kind;
  kind.addEventListener('change', () => change({ kind: kind.value }));
  const subject = field('Subject', makeElement('input'));
  Object.assign(subject, { maxLength: 80, dir: 'auto', value: post.subject });
  const subjects = makeElement('datalist');
  subjects.id = 'post-subjects';
  subjects.append(...SUBJECTS.map((name) => new Option(t(name), name)));
  subject.setAttribute('list', subjects.id);
  subject.addEventListener('input', () => change({ subject: subject.value }));
  details.append(subjects);

  const list = makeElement('div', undefined, 'composer-blocks');
  const addBar = makeElement('div', undefined, 'composer-add');
  addBar.setAttribute('role', 'group');
  addBar.setAttribute('aria-label', t('Add a block'));
  addBar.append(makeElement('strong', t('Add')), ...Object.entries(BLOCKS).map(([type, item]) => makeButton(`${item.icon} ${t(item.name)}`, () => addBlock(type))));
  const previewBox = makeElement('div', undefined, 'post-view composer-preview');
  previewBox.hidden = true;

  const save = makeElement('div', undefined, 'composer-save');
  const visibility = makeElement('fieldset', undefined, 'composer-visibility');
  visibility.append(makeElement('legend', t('Who can see it?')));
  for (const [value, name, note] of [['private', '🔒 ' + t('Only me'), t('Saved with your account or this browser')], ['public', '🌐 ' + t('Everyone'), t('Shown in Explore for all visitors')]]) {
    const option = makeElement('label');
    const radio = makeElement('input');
    Object.assign(radio, { type: 'radio', name: 'post-visibility', value, checked: wantsPublic === (value === 'public') });
    radio.addEventListener('change', () => { wantsPublic = value === 'public'; showSave(); });
    const words = makeElement('span');
    words.append(makeElement('strong', name), makeElement('small', note));
    option.append(radio, words);
    visibility.append(option);
  }
  const publish = makeButton('', () => savePost(), 'game-button is-main composer-publish');
  const guestNote = makeElement('p', t('You are editing together. The host saves and shares this post.'), 'post-note');
  guestNote.hidden = true;
  save.append(visibility, publish, guestNote);
  const showSave = () => { publish.textContent = wantsPublic ? '🌐 ' + t('Share with everyone') : '💾 ' + t('Save for me'); };

  box.append(top, details, list, addBar, previewBox, status, save);
  root.append(box);

  const canEdit = () => !room || room.host || room.editable;

  function change(part) {
    post = { ...post, ...part };
    postChanged();
    keepDraft();
  }
  function changeBlock(id, part) {
    change({ blocks: post.blocks.map((block) => (block.id === id ? { ...block, ...part } : block)) });
  }
  function keepDraft() {
    if (!started || !draftKey || (room && !room.host)) return;
    clearTimeout(draftTimer);
    saved.textContent = '';
    draftTimer = setTimeout(async () => {
      const used = new Set(post.blocks.flatMap((block) => blockFiles(block)));
      try {
        await saveDraft(draftKey, { ...post, id: entryId, revision, public: wantsPublic, updated: Date.now(), files: files.all().filter((file) => used.has(file.id)) });
        if (!destroyed) saved.textContent = '✓ ' + t('Draft kept on this device');
      } catch { /* Private windows may block storage. Saving to the site still works. */ }
    }, DRAFT_WAIT_MS);
  }

  function closeEditor(id) {
    const open = editors.get(id);
    if (!open) return;
    editors.delete(id);
    open.editor?.destroy?.();
    open.body.replaceChildren();
    open.shell.classList.remove('is-open');
    open.toggle.setAttribute('aria-expanded', 'false');
  }
  function open(id, { focus = false } = {}) {
    const block = post.blocks.find((item) => item.id === id);
    const shell = list.querySelector(`[data-block="${CSS.escape(id)}"]`);
    if (!block || !shell || editors.has(id)) return;
    if (BIG_EDITORS.includes(block.type)) for (const [other, entry] of editors) if (entry.big) closeEditor(other);
    const body = shell.querySelector('.composer-body');
    const toggle = shell.querySelector('.composer-toggle');
    const entry = { shell, body, toggle, big: BIG_EDITORS.includes(block.type), editor: null };
    editors.set(id, entry);
    shell.classList.add('is-open');
    toggle.setAttribute('aria-expanded', 'true');
    const guarded = room && !room.host ? { ...files, add() { throw new Error('Only the host can add files while working together.'); } } : files;
    entry.editor = openEditor(body, block, { change: (part) => changeBlock(id, part), say, files: guarded, studioKind: postKind(post.kind).studio || 'animation' });
    body.inert = !canEdit();
    if (focus) body.querySelector('textarea, input:not([hidden]), select, button')?.focus();
  }

  function makeShell(block) {
    const shell = makeElement('section', undefined, 'composer-block');
    shell.dataset.block = block.id;
    const item = BLOCKS[block.type];
    const name = t(item.name);
    shell.setAttribute('aria-label', name);
    const bar = makeElement('div', undefined, 'composer-bar');
    const toggle = makeButton(`${item.icon} ${name}`, () => (editors.has(block.id) ? closeEditor(block.id) : open(block.id, { focus: true })), 'composer-toggle');
    toggle.setAttribute('aria-expanded', 'false');
    const act = (icon, label, run) => {
      const action = makeButton(icon, run, 'stage-icon');
      action.setAttribute('aria-label', t('{action}: {name}', { action: t(label), name }));
      action.title = t(label);
      return action;
    };
    bar.append(toggle, act('↑', 'Move up', () => moveBlock(block.id, -1)), act('↓', 'Move down', () => moveBlock(block.id, 1)), act('🗑', 'Remove', () => removeBlock(block.id)));
    shell.append(bar, makeElement('div', undefined, 'composer-body'));
    return shell;
  }
  function showBlocks() {
    const known = new Map([...list.children].map((shell) => [shell.dataset.block, shell]));
    const wanted = post.blocks.map((block) => known.get(block.id) || makeShell(block));
    for (const id of known.keys()) if (!post.blocks.some((block) => block.id === id)) closeEditor(id);
    if (wanted.length !== list.children.length || wanted.some((shell, i) => list.children[i] !== shell)) list.replaceChildren(...wanted);
    list.classList.toggle('is-single', wanted.length === 1);
    showBlockButtons();
    for (const block of post.blocks) {
      // Small editors are always open. Big ones open on request.
      if (!BIG_EDITORS.includes(block.type)) open(block.id);
    }
  }
  /* While only watching a room, the buttons that change the post are off. Opening a block still works. */
  function showBlockButtons() {
    const allowed = canEdit();
    for (const [i, shell] of [...list.children].entries()) {
      const [, up, down, remove] = shell.querySelector('.composer-bar').children;
      up.disabled = !allowed || i === 0;
      down.disabled = !allowed || i === post.blocks.length - 1;
      remove.disabled = !allowed;
    }
  }
  function addBlock(type) {
    if (post.blocks.length >= MAX_BLOCKS) { say('A post can have up to {n} blocks.', { n: MAX_BLOCKS }); return; }
    const block = newBlock(type);
    change({ blocks: [...post.blocks, block] });
    showBlocks();
    open(block.id);
    const shell = list.lastElementChild;
    shell.scrollIntoView({ block: 'start' });
    shell.querySelector('.composer-toggle').focus({ preventScroll: true });
  }
  function moveBlock(id, step) {
    const blocks = [...post.blocks];
    const from = blocks.findIndex((block) => block.id === id);
    const [block] = blocks.splice(from, 1);
    blocks.splice(from + step, 0, block);
    // Moving a canvas in the page can clear it, so big editors close first.
    for (const [other, entry] of editors) if (entry.big) closeEditor(other);
    change({ blocks });
    showBlocks();
    list.querySelector(`[data-block="${CSS.escape(id)}"] .composer-toggle`).focus();
  }
  function removeBlock(id) {
    const block = post.blocks.find((item) => item.id === id);
    if (!blockIsEmpty(block) && !window.confirm(t('Remove this block?'))) return;
    change({ blocks: post.blocks.filter((item) => item.id !== id) });
    showBlocks();
    addBar.querySelector('button').focus();
  }

  function togglePreview() {
    if (showing) {
      showing.destroy();
      showing = null;
    } else {
      for (const id of [...editors.keys()]) if (editors.get(id).big) closeEditor(id);
      showing = showPost(previewBox, post.blocks.filter((block) => !blockIsEmpty(block)), { files: files.all() });
    }
    previewBox.hidden = !showing;
    list.hidden = addBar.hidden = details.hidden = Boolean(showing);
    look.textContent = showing ? '✎ ' + t('Back to editing') : '👁 ' + t('Preview');
  }

  /* Files that are too big to share become one smaller video or sound. */
  async function fitForSharing(blocks) {
    const ready = [];
    for (const block of blocks) {
      const used = blockFiles(block).map(files.get).filter(Boolean);
      const heavy = used.some((file) => file.size > MAX_SAVE_BYTES) || used.reduce((sum, file) => sum + file.size, 0) > MAX_POST_BYTES;
      if (!heavy) { ready.push(block); continue; }
      let project = block.type === 'scene' ? readProject(block.project) : null;
      const family = fileFamily(used[0]);
      if (!project && ['video', 'audio'].includes(family)) {
        const { length, shape } = await measure(used[0]);
        project = { ...newProject('video'), shape, seconds: length, layers: [newLayer(family === 'video' ? 'video' : 'sound', { file: used[0].id, length })] };
      }
      if (!project) throw new Error('One file is larger than 3 MB. Choose a smaller file.');
      const onlySound = project.layers.every(isSound);
      say('This is large, so a smaller copy is being made. Keep this page open.');
      const made = await recordVideo(project, files.blob, {
        bits: bitsToFit(project.seconds), sharpness: project.seconds > 40 ? 0.45 : 0.6, onlySound,
        onProgress: (share) => say('Making a smaller copy: {percent}%. Keep this page open.', { percent: Math.round(share * 100) }),
      });
      if (made.size > MAX_SAVE_BYTES) throw new Error('This is too long to share. Make it shorter and try again.');
      const file = files.add(made);
      ready.push({ id: block.id, type: 'file', file: file.id, name: file.name, words: block.words || '', family: onlySound ? 'audio' : 'video' });
    }
    return ready;
  }
  async function measure(file) {
    const media = makeElement('video');
    media.src = URL.createObjectURL(await files.blob(file.id));
    await new Promise((resolve) => { media.onloadedmetadata = resolve; media.onerror = resolve; });
    const length = Number.isFinite(media.duration) ? Math.min(120, media.duration) : 60;
    const ratio = media.videoWidth / (media.videoHeight || 1);
    URL.revokeObjectURL(media.src);
    return { length, shape: ratio > 1.15 || !ratio ? 'wide' : ratio < 0.85 ? 'tall' : 'square' };
  }

  async function savePost() {
    if (saving) return;
    const wanted = post.blocks.filter((block) => !blockIsEmpty(block));
    if (!post.topic.trim()) { say('Give it a title first.'); title.focus(); return; }
    if (post.kind === 'topic' && !post.subject.trim()) { say('Add a subject, so people can find this topic.'); subject.focus(); return; }
    if (!wanted.length) { say('Add something to your post first.'); return; }
    saving = publish.disabled = true;
    if (showing) togglePreview();
    // A playing editor would slow down the smaller copy.
    for (const [id, entry] of editors) if (entry.big) closeEditor(id);
    say('Saving…');
    try {
      const blocks = await fitForSharing(wanted);
      const changedCopy = blocks.some((block, i) => block !== wanted[i]);
      const content = writePost(blocks);
      if (content.length > MAX_CONTENT) throw new Error('This post is too long. Split it into two posts.');
      const used = [...new Set(blocks.flatMap((block) => blockFiles(block)))].map(files.get).filter((file) => file && !file.preview);
      const cover = await makeCover(blocks, files);
      const fresh = used.filter((file) => !onServer.has(file.id));
      if (cover) fresh.push({ id: crypto.randomUUID(), name: COVER_NAME, size: cover.size, blob: cover });
      if (used.length + Number(Boolean(cover)) > MAX_FILES) throw new Error('A post can have up to 11 files.');
      if (fresh.concat(used.filter((file) => onServer.has(file.id))).reduce((sum, file) => sum + file.size, 0) > MAX_POST_BYTES) throw new Error('All files together can be up to 12 MB. Remove one and try again.');
      const groups = groupFiles(fresh);
      let kept = used.filter((file) => onServer.has(file.id)).map((file) => file.id);
      await request('/api/session', {});
      let result;
      for (const [i, group] of groups.entries()) {
        const last = i === groups.length - 1;
        const data = { kind: post.kind, subject: post.subject.trim(), topic: post.topic.trim(), content, public: last ? wantsPublic : isPublic && wantsPublic,
          files: await Promise.all(group.map(async (file) => ({ ...await asBase64(await files.blob(file.id).catch(() => file.blob)), name: file.name }))), fileIds: group.map((file) => file.id) };
        if (entryId) Object.assign(data, { id: entryId, revision, keep: kept });
        if (groups.length > 1) say('Saving part {part} of {total}…', { part: i + 1, total: groups.length });
        result = await request('/api/uploads/save', data);
        ({ id: entryId, revision } = result.entry);
        kept = [...kept, ...group.map((file) => file.id)];
        onServer = new Set(kept);
      }
      isPublic = wantsPublic;
      clearTimeout(draftTimer);
      onSaved(result.entry, { pending: Boolean(result.pending), keepsDraft: changedCopy });
    } catch (error) {
      say(error.message || 'This could not be saved. Try again.');
      // The next try continues from the last part that worked, so keep its number in the draft.
      keepDraft();
    } finally { saving = publish.disabled = false; }
  }

  function showRoom() {
    const allowed = canEdit();
    const guest = Boolean(room && !room.host);
    for (const part of [details, addBar]) part.inert = !allowed;
    for (const entry of editors.values()) entry.body.inert = !allowed;
    showBlockButtons();
    visibility.hidden = publish.hidden = guest;
    guestNote.hidden = !guest;
    if (guest) guestNote.textContent = t(allowed ? 'You are editing together. The host saves and shares this post.' : 'You are watching live. The host can let you edit.');
  }

  heading.textContent = entryId ? t('Edit your post') : `${postKind(post.kind).icon} ${t(postKind(post.kind).name)}`;
  showSave();
  showBlocks();
  // Start with the first editor open, so nobody has to search for it.
  const first = post.blocks.find((block) => BIG_EDITORS.includes(block.type));
  if (first) open(first.id);
  started = true;

  return {
    get post() { return post; },
    files,
    heading,
    setRoom(next) { room = next; showRoom(); },
    receive(next) {
      const before = new Map(post.blocks.map((block) => [block.id, block]));
      post = { ...post, ...next };
      if (document.activeElement !== title) title.value = post.topic;
      if (document.activeElement !== subject) subject.value = post.subject;
      kind.value = post.kind;
      showBlocks();
      for (const block of post.blocks) if (editors.has(block.id) && before.has(block.id) && JSON.stringify(before.get(block.id)) !== JSON.stringify(block)) editors.get(block.id).editor?.update?.(block);
      showRoom();
      keepDraft();
    },
    destroy() {
      destroyed = true;
      showing?.destroy();
      for (const id of [...editors.keys()]) closeEditor(id);
      box.remove();
    },
  };
}
