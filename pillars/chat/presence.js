/**
 * Live Presence Counter.
 * Pillar: Chat (branch: pillar/chat).
 * Connects to: /api/session, /api/presence, header bar, and sidebar counts.
 */
import { request } from './api.js';
import { t } from './i18n.js';
import { buildOutgoingDevicePayload, mountHeaderDeviceIndicator } from './device-badge.js';

function sectionFromPath(pathname) {
  if (pathname.startsWith('/games/godot')) return 'godot';
  if (pathname === '/' || pathname === '/index.html') return 'home';
  return pathname.slice(1).replace(/\.html$/, '');
}

export const section = sectionFromPath(location.pathname);
const headerTools = document.querySelector('.site-header [data-header-tools]');
const sidebarCounter = document.querySelector('[data-site-presence]');
const headerCounter = document.createElement('span');
headerCounter.className = 'site-live-count';
headerTools?.append(headerCounter);
if (headerTools) mountHeaderDeviceIndicator(headerTools);

export async function updatePresence(position = {}) {
  await request('/api/session', {});
  const device = await buildOutgoingDevicePayload();
  const presence = await request('/api/presence', { section, device, ...position });
  const totalText = t('{count} here now', { count: presence.total });
  if (sidebarCounter && sidebarCounter.textContent !== totalText) sidebarCounter.textContent = totalText;
  if (headerCounter.textContent !== totalText) headerCounter.textContent = totalText;

  for (const navLink of document.querySelectorAll('.playground-sidebar .nav-link, .site-navigation a')) {
    const linkSection = sectionFromPath(new URL(navLink.href).pathname);
    if (!navLink.dataset.label) navLink.dataset.label = navLink.textContent;
    navLink.textContent = navLink.dataset.label;
    const peopleHere = presence.sections[linkSection];
    if (peopleHere) {
      const countBadge = document.createElement('span');
      countBadge.className = 'sidebar-count';
      countBadge.textContent = String(peopleHere);
      countBadge.setAttribute('aria-label', t('{count} here now', { count: peopleHere }));
      navLink.append(countBadge);
    }
  }
  return presence;
}

if (section !== 'commons' && !document.querySelector('#commons-canvas')) {
  let lastInputAt = Date.now();
  let lastPingAt = 0;

  const pingIfActive = () => {
    const now = Date.now();
    // Server presence window is 150s, so a 90s heartbeat keeps active visitors online with far fewer API calls.
    if (!navigator.onLine || document.hidden || now - lastInputAt > 120000 || now - lastPingAt < 60000) return;
    lastPingAt = now;
    updatePresence().catch(() => {});
  };

  const recordActivity = () => {
    lastInputAt = Date.now();
    pingIfActive();
  };

  for (const eventName of ['focus', 'pointerdown', 'keydown']) {
    window.addEventListener(eventName, recordActivity, { passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recordActivity();
  });
  // Wait briefly after page load so main page data loads first without database lock contention.
  setTimeout(pingIfActive, 1200);
  setInterval(pingIfActive, 90000);
  window.addEventListener('online', pingIfActive);
}
