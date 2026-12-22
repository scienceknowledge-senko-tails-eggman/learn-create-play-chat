/*
 * Play Pillar — Roblox link reader
 * What it does: Finds the game number in a pasted Roblox link and builds the link that starts that game.
 * Branch: pillar/play (merges to main)
 * Connects to: ./roblox.js, tests/roblox-link.test.mjs
 */
// Only digits: a Roblox place number, like 1818.
const PLACE_NUMBER = /^[1-9][0-9]{0,15}$/;
// The address of a game page, with or without a language: /games/1818/Crossroads or /es/games/1818.
const GAME_PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/([0-9]+)(?:\/|$)/i;

/* Returns the place number from a pasted link or number, or an empty text when it is not a Roblox game. */
export function placeNumberFrom(pasted) {
  const text = pasted.trim();
  if (PLACE_NUMBER.test(text)) return text;
  let link;
  try { link = new URL(text.includes('://') ? text : 'https://' + text); }
  catch { return ''; }
  if (!['https:', 'http:'].includes(link.protocol) || !['roblox.com', 'www.roblox.com', 'web.roblox.com'].includes(link.hostname)) return '';
  const place = GAME_PAGE.exec(link.pathname)?.[1] || link.searchParams.get('placeId') || '';
  return PLACE_NUMBER.test(place) ? place : '';
}

export const robloxGameLink = (place) => 'https://www.roblox.com/games/start?placeId=' + place;
