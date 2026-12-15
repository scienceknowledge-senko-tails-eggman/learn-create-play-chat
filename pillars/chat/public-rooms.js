/*
 * Chat — Public room preview
 * What it does: Keeps only public room labels for a fast first paint.
 * Branch: pillar/chat
 * Connects to: community.js and local storage
 */
const previewKey = 'lcpc:community:public-rooms';

function publicLabels(rooms) {
  return rooms.filter(room => ['shared', 'voice'].includes(room.kind) && !room.hidden)
    .map(({ id, name, kind }) => ({ id, name, kind }));
}

export function readPublicRooms() {
  try {
    localStorage.removeItem('lcpc:community:cache');
    const preview = JSON.parse(localStorage.getItem(previewKey));
    if (preview && Date.now() - preview.savedAt < 86400000) return publicLabels(preview.rooms);
  } catch { /* Storage can be unavailable or contain invalid data. */ }
  return [];
}

export function savePublicRooms(rooms) {
  try {
    localStorage.setItem(previewKey, JSON.stringify({ rooms: publicLabels(rooms), savedAt: Date.now() }));
  } catch { /* The live room list still works without storage. */ }
}
