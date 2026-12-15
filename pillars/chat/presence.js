/*
 * Chat Pillar — Live Presence Counter & Online Visitors Panel
 * What it does: Shows how many people are online, identifies who is here based on
 * each person's privacy choice (Anonymous, Guest, or GitHub account), and lets
 * visitors switch their own display privacy in one click.
 * Branch: pillar/chat
 * Connects to: /api/session, /api/presence, header bar, sidebar menu, account.js
 */
import { request } from './api.js';
import { t } from './i18n.js';
import { buildOutgoingDevicePayload, mountHeaderDeviceIndicator } from './device-badge.js';

const PRIVACY_KEY = 'lcpc:presence-mode';
const VALID_PRIVACY = new Set(['auto', 'anonymous', 'guest', 'account']);

const SECTION_LABELS = {
  home: 'Home',
  sessions: 'Sessions & Subjects',
  study: 'Study & 3D Books',
  books: 'Study & 3D Books',
  uploads: 'Learning Library',
  languages: 'Learning Library',
  religion: 'Learning Library',
  media: 'Media Studio',
  dashboards: 'Dashboards',
  themes: 'Theme Library',
  terminal: 'Terminal & AI',
  task: 'Terminal & AI',
  games: 'Games',
  godot: 'Games',
  music: 'Listening Room',
  youtube: 'YouTube',
  computer: 'Shared apps',
  community: 'Community & 3D World',
  commons: 'Community & 3D World',
  feedback: 'Feedback',
  account: 'Account',
  downloads: 'Apps',
  cli: 'Terminal',
};

function sectionFromPath(pathname) {
  if (pathname.startsWith('/games/godot')) return 'godot';
  if (pathname === '/' || pathname === '/index.html') return 'home';
  return pathname.slice(1).replace(/\.html$/, '');
}

export function getPresencePrivacyMode() {
  try {
    const saved = localStorage.getItem(PRIVACY_KEY);
    return VALID_PRIVACY.has(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

export function setPresencePrivacyMode(mode) {
  const safe = VALID_PRIVACY.has(mode) ? mode : 'auto';
  try {
    localStorage.setItem(PRIVACY_KEY, safe);
  } catch {
    // Privacy mode still applies for this tab if storage is blocked.
  }
  window.dispatchEvent(new CustomEvent('lcpc-presence-privacy', { detail: safe }));
  return safe;
}

export const section = sectionFromPath(location.pathname);
const headerTools = document.querySelector('.site-header [data-header-tools]');
const sidebarCounter = document.querySelector('[data-site-presence]');

const headerWrapper = document.createElement('div');
headerWrapper.className = 'presence-popover-anchor';
const headerButton = document.createElement('button');
headerButton.type = 'button';
headerButton.className = 'site-live-count presence-trigger';
headerButton.setAttribute('aria-expanded', 'false');
headerButton.hidden = true;
const headerPanel = document.createElement('div');
headerPanel.className = 'presence-roster-panel is-header-panel';
headerPanel.hidden = true;
headerWrapper.append(headerButton);
headerTools?.append(headerWrapper);
document.body.append(headerPanel);
if (headerTools) mountHeaderDeviceIndicator(headerTools);

let sidebarButton = null;
let sidebarPanel = null;
if (sidebarCounter) {
  sidebarCounter.classList.add('has-roster');
  sidebarButton = document.createElement('button');
  sidebarButton.type = 'button';
  sidebarButton.className = 'sidebar-presence-btn';
  sidebarButton.setAttribute('aria-expanded', 'false');
  sidebarPanel = document.createElement('div');
  sidebarPanel.className = 'presence-roster-panel is-sidebar-panel';
  sidebarPanel.hidden = true;
  sidebarCounter.replaceChildren(sidebarButton);
  sidebarCounter.insertAdjacentElement('afterend', sidebarPanel);
}

let latestPresence = null;

function kindBadgeInfo(kind) {
  if (kind === 'github') return { text: t('GitHub'), cls: 'is-github' };
  if (kind === 'account') return { text: t('Account'), cls: 'is-account' };
  if (kind === 'guest') return { text: t('Guest'), cls: 'is-guest' };
  return { text: t('Anonymous'), cls: 'is-anonymous' };
}

function visitorSummaryText(visitor) {
  const badge = kindBadgeInfo(visitor.kind).text;
  if (visitor.handle) return `${visitor.label} (@${visitor.handle} · ${badge})`;
  return `${visitor.label} (${badge})`;
}

function formatDeviceShort(device) {
  if (!device || !device.os) return '';
  const osNames = { macos: 'macOS', windows: 'Windows', linux: 'Linux', ios: 'iOS', android: 'Android', cli: 'CLI' };
  const parts = [osNames[device.os] || device.os];
  if (device.browser && device.browser !== 'web') {
    parts.push(device.browser === 'native-app' ? 'App' : device.browser[0].toUpperCase() + device.browser.slice(1));
  }
  return parts.join(' · ');
}

function makeVisitorRow(visitor) {
  const row = document.createElement('li');
  row.className = 'presence-visitor-row';

  const avatar = document.createElement('span');
  avatar.className = 'presence-visitor-logo';
  avatar.textContent = visitor.logo || '👤';
  avatar.setAttribute('aria-hidden', 'true');

  const main = document.createElement('div');
  main.className = 'presence-visitor-main';

  const nameLine = document.createElement('div');
  nameLine.className = 'presence-visitor-name-line';
  const nameText = document.createElement('strong');
  nameText.textContent = visitor.kind === 'anonymous' ? t('Anonymous') : visitor.label;
  nameLine.append(nameText);

  if (visitor.handle) {
    const handle = document.createElement('span');
    handle.className = 'presence-visitor-handle';
    handle.textContent = '@' + visitor.handle;
    nameLine.append(handle);
  }
  if (visitor.isYou) {
    const you = document.createElement('span');
    you.className = 'presence-you-tag';
    you.textContent = t('you');
    nameLine.append(you);
  }

  const badge = kindBadgeInfo(visitor.kind);
  const pill = document.createElement('span');
  pill.className = `presence-kind-badge ${badge.cls}`;
  pill.textContent = badge.text;
  nameLine.append(pill);

  const metaLine = document.createElement('div');
  metaLine.className = 'presence-visitor-meta';
  const place = SECTION_LABELS[visitor.section] || visitor.section || 'Home';
  metaLine.textContent = t(place);
  const deviceText = formatDeviceShort(visitor.device);
  if (deviceText) metaLine.textContent += ' · ' + deviceText;

  main.append(nameLine, metaLine);
  row.append(avatar, main);
  return row;
}

function buildPrivacyControls(presence) {
  const wrap = document.createElement('div');
  wrap.className = 'presence-privacy-box';

  const heading = document.createElement('div');
  heading.className = 'presence-privacy-label';
  heading.textContent = t('Show me as:');
  wrap.append(heading);

  const buttonsRow = document.createElement('div');
  buttonsRow.className = 'presence-privacy-options';
  buttonsRow.setAttribute('role', 'group');
  buttonsRow.setAttribute('aria-label', t('Online display privacy'));

  const viewer = presence?.viewer || {};
  const stored = getPresencePrivacyMode();
  const activeChoice = stored === 'auto'
    ? (viewer.hasAccount ? 'account' : 'guest')
    : stored;

  const choices = [
    { value: 'anonymous', label: t('Anonymous') },
    { value: 'guest', label: t('Guest') },
    { value: 'account', label: viewer.hasGithub ? t('GitHub account') : t('Account') },
  ];

  for (const choice of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'presence-privacy-btn';
    btn.textContent = choice.label;
    btn.setAttribute('aria-pressed', String(activeChoice === choice.value));
    btn.addEventListener('click', () => {
      setPresencePrivacyMode(choice.value);
      updatePresence().catch(() => {});
    });
    buttonsRow.append(btn);
  }
  wrap.append(buttonsRow);

  if (activeChoice === 'account' && !viewer.hasAccount) {
    const note = document.createElement('p');
    note.className = 'presence-privacy-hint';
    note.append(t('Currently shown as Guest. '));
    const link = document.createElement('a');
    link.href = './account.html';
    link.textContent = t('Sign in with GitHub →');
    note.append(link);
    wrap.append(note);
  }

  return wrap;
}

function renderRosterInto(container, presence) {
  if (!container || !presence) return;
  container.replaceChildren();

  const header = document.createElement('div');
  header.className = 'presence-roster-header';
  const title = document.createElement('strong');
  title.textContent = t('Who is here now');
  const count = document.createElement('span');
  count.className = 'presence-roster-total';
  count.textContent = String(presence.total || 0);
  header.append(title, count);
  container.append(header);

  const visitors = Array.isArray(presence.visitors) ? presence.visitors : [];
  if (visitors.length) {
    const list = document.createElement('ul');
    list.className = 'presence-visitor-list';
    for (const visitor of visitors) list.append(makeVisitorRow(visitor));
    container.append(list);
  } else {
    const empty = document.createElement('p');
    empty.className = 'presence-privacy-hint';
    empty.textContent = t('No active visitors listed right now.');
    container.append(empty);
  }

  container.append(buildPrivacyControls(presence));
}

function positionHeaderPanel() {
  if (headerPanel.hidden || !headerButton.isConnected) return;
  const pad = 12;
  const viewWidth = window.innerWidth;
  const viewHeight = window.innerHeight;
  const rect = headerButton.getBoundingClientRect();
  const panelWidth = Math.min(340, Math.max(220, viewWidth - pad * 2));
  headerPanel.style.width = `${panelWidth}px`;
  const left = Math.max(pad, Math.min(rect.left, viewWidth - panelWidth - pad));
  const spaceBelow = viewHeight - rect.bottom - pad * 2;
  const top = spaceBelow >= 180
    ? Math.max(pad, rect.bottom + 8)
    : Math.max(pad, viewHeight - Math.min(380, viewHeight - pad * 2) - pad);
  headerPanel.style.left = `${Math.round(left)}px`;
  headerPanel.style.top = `${Math.round(top)}px`;
  headerPanel.style.maxHeight = `${Math.max(180, Math.floor(viewHeight - top - pad))}px`;
}

function closeHeaderPanel() {
  if (headerPanel.hidden) return;
  headerPanel.hidden = true;
  headerButton.setAttribute('aria-expanded', 'false');
}

function bindToggle(button, panel, isFloating = false) {
  if (!button || !panel) return;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const opening = panel.hidden;
    panel.hidden = !opening;
    button.setAttribute('aria-expanded', String(opening));
    if (opening && latestPresence) renderRosterInto(panel, latestPresence);
    if (opening && isFloating) positionHeaderPanel();
  });
}

bindToggle(headerButton, headerPanel, true);
bindToggle(sidebarButton, sidebarPanel, false);

document.addEventListener('click', (event) => {
  if (!headerPanel.hidden && !headerWrapper.contains(event.target) && !headerPanel.contains(event.target)) {
    closeHeaderPanel();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeHeaderPanel();
});
window.addEventListener('resize', positionHeaderPanel, { passive: true });
window.addEventListener('scroll', positionHeaderPanel, { passive: true });

export async function updatePresence(position = {}) {
  await request('/api/session', {});
  const device = await buildOutgoingDevicePayload();
  const privacyMode = getPresencePrivacyMode();
  const presence = await request('/api/presence', { section, device, privacyMode, ...position });
  latestPresence = presence;

  const totalText = t('{count} here now', { count: presence.total });
  if (sidebarButton) {
    sidebarButton.textContent = `${totalText} ▾`;
    sidebarButton.setAttribute('aria-label', `${totalText} — ${t('Show who is online')}`);
  }
  headerButton.hidden = false;
  headerButton.textContent = `${totalText} ▾`;
  headerButton.setAttribute('aria-label', `${totalText} — ${t('Show who is online')}`);

  if (sidebarPanel && !sidebarPanel.hidden) renderRosterInto(sidebarPanel, presence);
  if (!headerPanel.hidden) {
    renderRosterInto(headerPanel, presence);
    positionHeaderPanel();
  }

  const visitorsBySection = new Map();
  for (const visitor of presence.visitors || []) {
    const bucket = visitorsBySection.get(visitor.section) || [];
    bucket.push(visitorSummaryText(visitor));
    visitorsBySection.set(visitor.section, bucket);
  }

  for (const navLink of document.querySelectorAll('.playground-sidebar .nav-link, .site-navigation a')) {
    const linkSection = sectionFromPath(new URL(navLink.href).pathname);
    if (!navLink.dataset.label) navLink.dataset.label = navLink.textContent;
    navLink.textContent = navLink.dataset.label;
    const peopleHere = presence.sections[linkSection];
    if (peopleHere) {
      const countBadge = document.createElement('span');
      countBadge.className = 'sidebar-count';
      countBadge.textContent = String(peopleHere);
      const names = visitorsBySection.get(linkSection) || [];
      const tip = names.length ? names.join(', ') : t('{count} here now', { count: peopleHere });
      countBadge.title = tip;
      countBadge.setAttribute('aria-label', tip);
      navLink.append(countBadge);
    }
  }
  return presence;
}

window.addEventListener('lcpc-presence-privacy', () => {
  if (latestPresence) {
    if (sidebarPanel && !sidebarPanel.hidden) renderRosterInto(sidebarPanel, latestPresence);
    if (!headerPanel.hidden) renderRosterInto(headerPanel, latestPresence);
  }
});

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
