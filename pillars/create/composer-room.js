/*
 * Create Pillar — Make a post together
 * What it does: Keeps one post the same for everyone in a Work together room, block by block.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./media.js, deploy/vercel/activity.js
 */
import { blockFiles } from './post-format.js';

const WAIT_MS = 350;
const LARGEST_PREVIEW = 40_000;
// Only base64 raster images from a host's preview canvas are accepted, never URLs or SVG.
const SAFE_PREVIEW_ADDRESS = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
let room = null;
let composer = null;
let openShared = () => {};

export function readSharedPreview(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { name, preview } = parsed;
    if (typeof name !== 'string' || typeof preview !== 'string') return null;
    if (preview.length > LARGEST_PREVIEW || !SAFE_PREVIEW_ADDRESS.test(preview)) return null;
    return { name: name.slice(0, 120), preview };
  } catch {
    return null;
  }
}

/*
 * A post as separate small records, so two people editing different blocks never undo each other.
 * Whiteboard marks are also separate, so everyone can draw at the same time.
 */
function postRecords({ kind, subject, topic, blocks }) {
  const records = new Map([['kind', kind], ['subject', subject], ['topic', topic], ['order', JSON.stringify(blocks.map((block) => block.id))]]);
  for (const block of blocks) {
    if (block.type !== 'board') { records.set('block:' + block.id, JSON.stringify(block)); continue; }
    records.set('block:' + block.id, JSON.stringify({ ...block, marks: block.marks.map((mark) => mark.id) }));
    for (const mark of block.marks) records.set(`mark:${block.id}:${mark.id}`, JSON.stringify(mark));
  }
  return records;
}

function postFromRecords(records) {
  const read = (key) => { try { return JSON.parse(records.get(key)); } catch { return null; } };
  const saved = [...records.keys()].filter((key) => key.startsWith('block:')).map((key) => key.slice('block:'.length));
  const listed = read('order') || [];
  // Blocks added by two people at once may be missing from the order, so they are added at the end.
  const blocks = [...listed, ...saved.filter((id) => !listed.includes(id))].map((id) => read('block:' + id)).filter(Boolean).map((block) => {
    if (block.type !== 'board') return block;
    const start = `mark:${block.id}:`;
    const marks = new Map([...records.keys()].filter((key) => key.startsWith(start)).map((key) => [key.slice(start.length), read(key)]));
    // Marks drawn by two people at once may be missing from the list, so they are added at the end.
    const order = [...block.marks.filter((id) => marks.has(id)), ...[...marks.keys()].filter((id) => !block.marks.includes(id))];
    return { ...block, marks: order.map((id) => marks.get(id)).filter(Boolean) };
  });
  return { kind: records.get('kind') || 'post', subject: records.get('subject') || '', topic: records.get('topic') || '', blocks };
}

async function smallPicture(blob) {
  const picture = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 420 / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    const address = canvas.toDataURL('image/webp', 0.6);
    return address.length <= LARGEST_PREVIEW ? address : null;
  } finally {
    picture.close();
  }
}

function push() {
  if (!room) return;
  clearTimeout(room.timer);
  room.timer = 0;
  if (!composer || !(room.host || room.editable)) return;
  const { doc, map, known } = room;
  const next = postRecords(composer.post);
  // Only what changed here is sent. Everything else keeps what the others wrote.
  doc.transact(() => {
    for (const [key, value] of next) if (known.get(key) !== value) map.set(key, value);
    for (const key of known.keys()) if ((key.startsWith('block:') || key.startsWith('mark:')) && !next.has(key)) map.delete(key);
  }, 'mine');
  room.known = next;
  if (room.host) void sharePhotos();
}
// Guests see a small copy of the host's photos. The full files stay with the host until the post is saved.
async function sharePhotos() {
  const { map } = room;
  for (const id of composer.post.blocks.flatMap((block) => blockFiles(block))) {
    const key = 'photo:' + id;
    const file = composer.files.get(id);
    if (map.has(key) || !file?.blob?.type.startsWith('image/')) continue;
    map.set(key, '');
    const preview = await smallPicture(file.blob).catch(() => null);
    if (preview && room?.map === map) map.set(key, JSON.stringify({ name: file.name, preview }));
  }
}

function receive(keys) {
  // A change made here a moment ago goes out first, so the incoming one cannot undo it.
  if (composer && room.timer) push();
  const post = postFromRecords(new Map(room.map.entries()));
  if (!composer) openShared(post);
  if (!composer) return;
  if (!room.host) {
    for (const key of keys) {
      if (!key.startsWith('photo:')) continue;
      const shared = readSharedPreview(room.map.get(key));
      if (!shared) continue;
      void composer.files.addPreview(key.slice('photo:'.length), shared.name, shared.preview).catch(() => {});
    }
  }
  composer.receive(post);
  room.known = postRecords(composer.post);
}

/* Called by deploy/vercel/activity.js. */
export const postRoom = {
  connect({ doc, host }) {
    room = { doc, host, editable: host, map: doc.getMap('post'), known: new Map(), timer: 0 };
    room.map.observe((event, transaction) => { if (transaction.origin !== 'mine') receive([...event.keysChanged]); });
    composer?.setRoom(room);
    if (host) push();
  },
  setEditable(allowed) {
    if (!room || room.host) return;
    room.editable = allowed;
    composer?.setRoom(room);
  },
  disconnect() {
    clearTimeout(room?.timer);
    room = null;
    composer?.setRoom(null);
  },
};

/* Called by media.js when the editor opens or closes, and by the editor after every change. */
export function shareComposer(next) {
  composer = next;
  composer?.setRoom(room);
  if (composer && room?.host) push();
}
export function postChanged() {
  if (room && !room.timer && (room.host || room.editable)) room.timer = setTimeout(push, WAIT_MS);
}
export function onSharedPost(action) { openShared = action; }
export const isGuest = () => Boolean(room && !room.host);
