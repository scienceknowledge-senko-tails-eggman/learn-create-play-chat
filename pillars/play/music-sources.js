/*
 * Play Pillar — Saved music links
 * What it does: Keeps a short list of playlist links in this browser.
 * Branch: pillar/play (merges to main)
 * Connects to: ./music-room.js, ./music.js
 */
import { t } from './i18n.js';

export const musicLinksKey = 'lcpc:background-playlists';

export function savedMusicLinks() {
  try {
    const links = JSON.parse(localStorage.getItem(musicLinksKey) || '[]');
    return Array.isArray(links) ? links.filter(link => typeof link === 'string').slice(0, 50) : [];
  } catch { return []; }
}

export function musicTrackFor(value) {
  let url;
  try { url = new URL(value); }
  catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'open.spotify.com') {
    const [kind, id] = parts.filter(part => !part.startsWith('intl-'));
    if (!['playlist', 'track', 'album'].includes(kind) || !/^[a-zA-Z0-9]{22}$/.test(id)) return null;
    const path = kind + '/' + id;
    return { name:'Spotify', url:'https://open.spotify.com/' + path, embed:'https://open.spotify.com/embed/' + path };
  }
  if (url.hostname === 'music.apple.com' || url.hostname === 'embed.music.apple.com') {
    if (parts.length < 3 || !['playlist', 'album', 'song'].includes(parts[1])) return null;
    const source = new URL('https://music.apple.com');
    source.pathname = url.pathname;
    if (url.searchParams.has('i')) source.searchParams.set('i', url.searchParams.get('i'));
    const embed = new URL(source);
    embed.hostname = 'embed.music.apple.com';
    return { name:'Apple Music', url:source.href, embed:embed.href };
  }
  if (['soundcloud.com','www.soundcloud.com'].includes(url.hostname) && parts.length >= 2) {
    const source = 'https://soundcloud.com/' + parts.join('/');
    return { name:'SoundCloud', url:source, embed:'https://w.soundcloud.com/player/?' + new URLSearchParams({ url:source }) };
  }
  return null;
}

export function musicFrame(track) {
  const frame = document.createElement('iframe');
  frame.src = track.embed;
  frame.title = t('{provider} music player', { provider:track.name });
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';
  return frame;
}
