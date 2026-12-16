/*
 * Play Pillar — YouTube player
 * What it does: Checks YouTube links and builds privacy-friendly embeds.
 * Branch: pillar/play (merges to main)
 * Connects to: ./youtube.js, ../learn/library.js
 */
import { appLanguage, t } from './i18n.js';

const videoId = /^[\w-]{11}$/;
const playlistId = /^[\w-]{10,100}$/;
const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com',
  'music.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com', 'youtu.be']);

export function youtubeSelection(id, list) {
  const video = typeof id === 'string' && videoId.test(id) ? id : '';
  const playlist = typeof list === 'string' && playlistId.test(list) ? list : '';
  return video || playlist ? { video, playlist } : null;
}

export function parseYouTubeLink(value) {
  let link;
  try { link = new URL(value.trim()); }
  catch { return null; }
  if (link.protocol !== 'https:' || link.username || link.password || link.port || !youtubeHosts.has(link.hostname)) return null;

  const path = link.pathname.split('/').filter(Boolean);
  if (link.hostname === 'youtu.be' && path.length === 1 && videoId.test(path[0])) {
    return youtubeSelection(path[0], link.searchParams.get('list'));
  }
  if (link.pathname === '/playlist' || link.pathname === '/embed/videoseries') {
    return youtubeSelection('', link.searchParams.get('list'));
  }
  const id = link.pathname === '/watch' ? link.searchParams.get('v')
    : path.length === 2 && ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : '';
  return id && videoId.test(id) ? youtubeSelection(id, link.searchParams.get('list')) : null;
}

export function youtubeWatchUrl(selection) {
  const url = new URL(selection.video ? '/watch' : '/playlist', 'https://www.youtube.com');
  if (selection.video) url.searchParams.set('v', selection.video);
  if (selection.playlist) url.searchParams.set('list', selection.playlist);
  return url.href;
}

export function youtubeFrame(selection, title) {
  const url = new URL('/embed/' + (selection.video || 'videoseries'), 'https://www.youtube-nocookie.com');
  if (selection.playlist) url.searchParams.set('list', selection.playlist);
  url.searchParams.set('playsinline', '1');
  url.searchParams.set('hl', appLanguage);
  if (document.documentElement.hasAttribute('data-prefer-captions')) {
    url.searchParams.set('cc_load_policy', '1');
    url.searchParams.set('cc_lang_pref', appLanguage);
  }

  const frame = document.createElement('iframe');
  frame.className = 'youtube-frame';
  frame.src = url.href;
  frame.title = title || t('YouTube video player');
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  return frame;
}
