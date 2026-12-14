import { request } from './api.js';
import { t } from './i18n.js';
import { buildOutgoingDevicePayload, mountHeaderDeviceIndicator } from './device-badge.js';

const path = location.pathname;
export const section = path.startsWith('/games/godot')
  ? 'godot'
  : path === '/' || path === '/index.html'
    ? 'home'
    : path.slice(1).replace(/\.html$/, '');
const nav = document.querySelector('.site-header [data-header-tools]');
const indicator = document.querySelector('[data-site-presence]');
const small = document.createElement('span');
small.className = 'site-live-count';
nav?.append(small);
if (nav) mountHeaderDeviceIndicator(nav);

export async function updatePresence(position = {}) {
  await request('/api/session', {});
  const device = await buildOutgoingDevicePayload();
  const result = await request('/api/presence', { section, device, ...position });
  const total = t('{count} here now', { count: result.total });
  if (indicator && indicator.textContent !== total) indicator.textContent = total;
  if (small.textContent !== total) small.textContent = total;
  for (const link of document.querySelectorAll('.playground-sidebar .nav-link, .site-navigation a')) {
    const url = new URL(link.href);
    const key = url.pathname.startsWith('/games/godot')
      ? 'godot'
      : url.pathname === '/'
        ? 'home'
        : url.pathname.slice(1).replace(/\.html$/, '');
    if (!link.dataset.label) link.dataset.label = link.textContent;
    link.textContent = link.dataset.label;
    const count = result.sections[key];
    if (count) {
      const badge = document.createElement('span');
      badge.className = 'sidebar-count';
      badge.textContent = String(count);
      badge.setAttribute('aria-label', t('{count} here now', { count }));
      link.append(badge);
    }
  }
  return result;
}

if (section !== 'commons') {
  let lastInput = Date.now();
  let lastPing = 0;
  const refresh = () => {
    const now = Date.now();
    if (!navigator.onLine || document.hidden || now - lastInput > 40000 || now - lastPing < 20000) return;
    lastPing = now;
    updatePresence().catch(() => {});
  };
  const markInput = () => {
    lastInput = Date.now();
    refresh();
  };
  for (const event of ['focus', 'pointerdown', 'keydown']) window.addEventListener(event, markInput, { passive: true });
  // Delay initial background presence ping slightly so primary page data loads first without competing for DB locks.
  setTimeout(refresh, 1200);
  setInterval(refresh, 35000);
  window.addEventListener('online', refresh);
}
