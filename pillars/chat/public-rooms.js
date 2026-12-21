/*
 * Chat — Public room preview
 * What it does: Keeps public room labels and public destinations for a fast first paint.
 * Branch: pillar/chat
 * Connects to: community.js and local storage
 */
const previewKey = 'lcpc:community:public-rooms';

// Cached entries must never send people to unrelated websites.
export function destinationFor(room) {
  if (!room?.provider || !['shared', 'voice'].includes(room.kind)) return null;
  try {
    const link = new URL(room.link);
    const allowed = { discord: ['discord.gg', 'discord.com'], telegram: ['t.me'] };
    if (!Object.hasOwn(allowed, room.provider) || !allowed[room.provider].includes(link.hostname)) return null;
    if (link.protocol !== 'https:' || link.username || link.password || link.port) return null;
    return link.href;
  } catch {
    return null;
  }
}

// True when the conversation happens only on Discord or Telegram.
// Rooms connected by our bots can be read and used here instead.
export function isElsewhere(room) {
  return Boolean(room?.provider) && !room.bridged;
}

function publicLabels(rooms) {
  return rooms.filter(room => ['shared', 'voice'].includes(room.kind) && !room.hidden)
    .filter(room => !room.provider || destinationFor(room))
    .map(({ id, name, kind, provider, link, bridged }) => provider ? { id, name, kind, provider, link, bridged } : { id, name, kind });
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
