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
import { inSpace, whenShownChanges } from './pane.js';
import { buildOutgoingDevicePayload, describeDevice, mountHeaderDeviceIndicator } from './device-badge.js';

const PRIVACY_KEY = 'lcpc:presence-mode';
let temporaryPrivacy;
const VALID_PRIVACY = new Set(['auto', 'anonymous', 'guest', 'account']);

const SECTION_LABELS = {
  home: 'Home',
  sessions: 'Explore',
  study: 'Study & 3D Books',
  books: 'Books',
  uploads: 'Languages & Religion',
  languages: 'Languages',
  religion: 'Religion library',
  media: 'Workshop',
  themes: 'Theme Library',
  terminal: 'Code, Terminal & AI',
  task: 'Code, Terminal & AI',
  games: 'Games',
  godot: 'Godot Web Editor',
  music: 'Listening Room',
  youtube: 'YouTube',
  computer: 'Cloud Apps',
  community: 'Room Hub',
  commons: '3D Commons',
  feedback: 'Feedback',
  account: 'Account',
  downloads: 'Apps',
  atlas: 'World Atlas',
  island: 'Island',
  cli: 'Terminal',
};

function sectionFromPath(pathname) {
  if (pathname.startsWith('/games/godot')) return 'godot';
  if (pathname === '/' || pathname === '/index.html') return 'home';
  return pathname.slice(1).replace(/\.html$/, '');
}

function getPresencePrivacyMode() {
  if (temporaryPrivacy) return temporaryPrivacy;
  try {
    const saved = localStorage.getItem(PRIVACY_KEY);
    return VALID_PRIVACY.has(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

function setPresencePrivacyMode(mode) {
  const safe = VALID_PRIVACY.has(mode) ? mode : 'auto';
  try {
    localStorage.setItem(PRIVACY_KEY, safe);
  } catch {
    // Privacy mode still applies for this tab if storage is blocked.
  }
  window.dispatchEvent(new CustomEvent('lcpc-presence-privacy', { detail: safe }));
  return safe;
}

const ownSection = sectionFromPath(location.pathname);
let section = ownSection;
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
  // Shown once there is a number to show.
  sidebarButton.hidden = true;
  sidebarPanel = document.createElement('div');
  sidebarPanel.className = 'presence-roster-panel is-sidebar-panel';
  sidebarPanel.hidden = true;
  sidebarCounter.replaceChildren(sidebarButton);
  sidebarCounter.insertAdjacentElement('afterend', sidebarPanel);
}

let latestPresence = null;
let hasLeft = true;
let pagePaused = document.hidden;
let rosterRefreshTimer = null;
const OPEN_ROSTER_REFRESH_MS = 4000;
let lastPingAt = 0;
let lastPosition = {};
let revision = 0;
let displayedRevision = 0;
// Tabs sharing a session compare the time they most recently became active.
let visit = Math.round(performance.timeOrigin * 1000);

function startNewVisit() {
  visit = Math.max(visit + 1, Math.round((performance.timeOrigin + performance.now()) * 1000));
  savedDetails = '';
}

function activatePage() {
  // Things inside the space do not check in. The space does it for them.
  if (document.hidden || pagePaused || inSpace) return;
  startNewVisit();
  updatePresence().catch(() => {});
}

/** The space tells which thing is in front. An empty name means the page itself. */
export function showPlace(page) {
  const next = page ? sectionFromPath('/' + page.replace(/index\.html$/, '')) : ownSection;
  if (next === section) return;
  section = next;
  activatePage();
}

function leaveMessage() {
  return JSON.stringify({ section, leave: true, visit, revision: ++revision });
}

async function postLeaveMessage(body) {
  return fetch(new URL('/api/presence', location.origin), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-LCPC-Request': '1',
    },
    body,
    keepalive: true,
    mode: 'same-origin',
    credentials: 'same-origin',
  });
}

function sendLeaveSignal() {
  if (hasLeft) return;
  hasLeft = true;
  if (!navigator.onLine) return;
  const body = leaveMessage();
  // A phone can suspend all timers as soon as the app goes into the background.
  try {
    if (navigator.sendBeacon?.('/api/presence', new Blob([body], { type: 'application/json' }))) return;
  } catch {
    // Some web views only support keepalive fetch.
  }
  // Nothing can be done about an error while the page is closing.
  postLeaveMessage(body).catch(() => {});
}

// The Mac and iPhone apps call this and wait for it before they close (see AppLinks.swift).
// It always sends, because a message the page sent a moment ago is lost if the app closes first.
window.lcpcLeavePage = async () => {
  pagePaused = true;
  hasLeft = true;
  syncRosterLiveRefresh();
  if (navigator.onLine) await postLeaveMessage(leaveMessage());
};

function isAnyRosterOpen() {
  return !headerPanel.hidden || Boolean(sidebarPanel && !sidebarPanel.hidden);
}

function syncRosterLiveRefresh() {
  if (isAnyRosterOpen() && !pagePaused && !document.hidden) {
    if (!rosterRefreshTimer) {
      rosterRefreshTimer = setInterval(() => {
        if (!document.hidden && navigator.onLine && isAnyRosterOpen()) {
          updatePresence().catch(() => {});
        }
      }, OPEN_ROSTER_REFRESH_MS);
    }
  } else if (rosterRefreshTimer) {
    clearInterval(rosterRefreshTimer);
    rosterRefreshTimer = null;
  }
}

function kindBadgeInfo(kind) {
  if (kind === 'github') return { text: t('GitHub'), cls: 'is-github' };
  if (kind === 'account') return { text: t('Account'), cls: 'is-account' };
  if (kind === 'guest') return { text: t('Guest'), cls: 'is-guest' };
  return { text: t('Anonymous'), cls: 'is-anonymous' };
}

function visitorSummaryText(visitor) {
  const badge = kindBadgeInfo(visitor.kind).text;
  if (visitor.kind === 'anonymous') return badge;
  if (visitor.handle) return `${visitor.label} (@${visitor.handle} · ${badge})`;
  return `${visitor.label} (${badge})`;
}

function visitorLocations(visitor) {
  return visitor.locations?.length ? visitor.locations : [visitor];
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
  const locations = visitorLocations(visitor);
  if (visitor.isYou && locations.length === 1) {
    const you = document.createElement('span');
    you.className = 'presence-you-tag';
    you.textContent = t('You');
    nameLine.append(you);
  }

  const badge = kindBadgeInfo(visitor.kind);
  const pill = document.createElement('span');
  pill.className = `presence-kind-badge ${badge.cls}`;
  pill.textContent = badge.text;
  if (visitor.kind !== 'anonymous') nameLine.append(pill);

  main.append(nameLine);
  for (const location of locations) {
    const metaLine = document.createElement('div');
    metaLine.className = 'presence-visitor-meta';
    const place = SECTION_LABELS[location.section] || location.section || 'Home';
    const current = locations.length > 1 && location.isYou ? t('You') : '';
    metaLine.textContent = [t(place), describeDevice(location.device), current].filter(Boolean).join(' · ');
    main.append(metaLine);
  }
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
  const actual = viewer.kind === 'github' ? 'account' : viewer.kind;
  const activeChoice = actual || (stored === 'auto' ? 'guest' : stored);

  const choices = [
    { value: 'anonymous', label: t('Anonymous') },
    { value: 'guest', label: t('Guest') },
    { value: 'account', label: viewer.hasGithub ? t('GitHub account') : t('Account') },
  ];

  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'presence-privacy-btn';
    button.textContent = choice.label;
    button.dataset.choice = choice.value;
    button.setAttribute('aria-pressed', String(activeChoice === choice.value));
    button.addEventListener('click', () => {
      setPresencePrivacyMode(choice.value);
    });
    buttonsRow.append(button);
  }
  wrap.append(buttonsRow);

  if (stored === 'account' && !viewer.hasAccount) {
    const note = document.createElement('p');
    note.className = 'presence-privacy-hint';
    note.append(t('Currently shown as Guest. '));
    const link = document.createElement('a');
    link.href = './account.html';
    link.dataset.choice = 'sign-in';
    link.textContent = t('Sign in with GitHub →');
    note.append(link);
    wrap.append(note);
  }

  return wrap;
}

// The parts of each open list. They stay on the page, so a keyboard or TV remote keeps its place.
const rosterParts = new WeakMap();

function buildRoster(container) {
  const header = document.createElement('div');
  header.className = 'presence-roster-header';
  const title = document.createElement('strong');
  title.textContent = t('Who is here now');
  const headerRight = document.createElement('div');
  headerRight.className = 'presence-roster-header-right';
  const refreshButton = document.createElement('button');
  refreshButton.type = 'button';
  refreshButton.className = 'presence-refresh-btn';
  refreshButton.textContent = '↻';
  refreshButton.title = t('Refresh list');
  refreshButton.setAttribute('aria-label', t('Refresh list'));
  refreshButton.addEventListener('click', () => {
    // A disabled button would lose the keyboard focus, so extra presses are ignored instead.
    if (refreshButton.getAttribute('aria-busy') === 'true') return;
    refreshButton.setAttribute('aria-busy', 'true');
    updatePresence().catch(() => {}).finally(() => refreshButton.removeAttribute('aria-busy'));
  });
  const count = document.createElement('span');
  count.className = 'presence-roster-total';
  headerRight.append(refreshButton, count);
  header.append(title, headerRight);

  const people = document.createElement('div');
  const privacy = document.createElement('div');
  container.replaceChildren(header, people, privacy);
  const parts = { header, count, people, privacy, shownPeople: '', shownPrivacy: '' };
  rosterParts.set(container, parts);
  return parts;
}

function showPeople(people, presence) {
  const visitors = Array.isArray(presence.visitors) ? presence.visitors : [];
  if (visitors.length) {
    const list = document.createElement('ul');
    list.className = 'presence-visitor-list';
    for (const visitor of visitors) list.append(makeVisitorRow(visitor));
    people.replaceChildren(list);
  } else {
    const empty = document.createElement('p');
    empty.className = 'presence-privacy-hint';
    empty.textContent = t('No active visitors listed right now.');
    people.replaceChildren(empty);
  }
}

function showPrivacy(privacy, presence) {
  const focusedChoice = privacy.contains(document.activeElement) ? document.activeElement.dataset.choice : '';
  privacy.replaceChildren(buildPrivacyControls(presence));
  if (focusedChoice) privacy.querySelector(`[data-choice="${focusedChoice}"]`)?.focus({ preventScroll: true });
}

function renderRosterInto(container, presence) {
  if (!container || !presence) return;
  const saved = rosterParts.get(container);
  // Going offline replaces the whole list with one word, so it is built again afterwards.
  const parts = saved?.header.parentNode === container ? saved : buildRoster(container);
  parts.count.textContent = String(presence.total || 0);

  const people = JSON.stringify(presence.visitors || []);
  if (people !== parts.shownPeople) {
    parts.shownPeople = people;
    showPeople(parts.people, presence);
  }
  const privacy = JSON.stringify([presence.viewer, getPresencePrivacyMode()]);
  if (privacy !== parts.shownPrivacy) {
    parts.shownPrivacy = privacy;
    showPrivacy(parts.privacy, presence);
  }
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
  syncRosterLiveRefresh();
}

function bindToggle(button, panel, isFloating = false) {
  if (!button || !panel) return;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const opening = panel.hidden;
    panel.hidden = !opening;
    button.setAttribute('aria-expanded', String(opening));
    if (opening) {
      if (latestPresence) renderRosterInto(panel, latestPresence);
      if (isFloating) positionHeaderPanel();
      updatePresence().catch(() => {});
    }
    syncRosterLiveRefresh();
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

// The device and privacy choice the server already has, so each check-in stays small.
let savedDetails = '';

async function sendPresence(position) {
  const details = { device: await buildOutgoingDevicePayload(), privacyMode: getPresencePrivacyMode() };
  const detailsText = JSON.stringify(details);
  const isNews = detailsText !== savedDetails;
  // A session lasts for months, so it is only checked when there is something new to save.
  if (isNews) await request('/api/session', {});
  // Session setup can finish after the user has already left or reopened this page.
  if (position.visit && (hasLeft || position.visit !== visit)) return {};
  try {
    const presence = await request('/api/presence', { section, ...(isNews ? details : {}), ...position });
    if (!position.revision || position.revision === revision) savedDetails = detailsText;
    return presence;
  } catch (error) {
    // The session may have ended or changed. Start fresh next time.
    savedDetails = '';
    throw error;
  }
}

export async function updatePresence(position = {}) {
  if (pagePaused || document.hidden || !navigator.onLine) return latestPresence || {};
  hasLeft = false;
  lastPingAt = Date.now();
  if (position.section === 'commons') lastPosition = position;
  else if (!commonsChecksIn()) lastPosition = {};
  const sent = ++revision;
  const activeVisit = visit;
  const payload = { ...lastPosition, visit, revision: sent };
  let presence = await sendPresence(payload);
  if (presence.needsDetails && !hasLeft && activeVisit === visit && sent === revision) {
    savedDetails = '';
    presence = await sendPresence(payload);
  }
  if (hasLeft || activeVisit !== visit || sent < displayedRevision) return latestPresence || {};
  displayedRevision = sent;
  latestPresence = presence;

  renderPresence(presence);
  return presence;
}

function renderPresence(presence) {
  const totalText = t('{count} here now', { count: presence.total });
  if (sidebarButton) {
    sidebarButton.hidden = false;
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

  renderSectionCounts(presence);
}

function renderSectionCounts(presence) {
  const visitorsBySection = new Map();
  for (const visitor of presence.visitors || []) {
    const summary = visitorSummaryText(visitor);
    const places = new Set(visitorLocations(visitor).map(place => place.section));
    for (const place of places) {
      const bucket = visitorsBySection.get(place) || [];
      bucket.push(summary);
      visitorsBySection.set(place, bucket);
    }
  }

  for (const navLink of document.querySelectorAll('.playground-sidebar .nav-link, .site-navigation a')) {
    const linkSection = sectionFromPath(new URL(navLink.href).pathname);
    if (!navLink.dataset.label) navLink.dataset.label = navLink.textContent;
    // Keep the original icon, translated label and keyboard focus across check-ins.
    const existing = navLink.querySelector('.sidebar-count');
    const peopleHere = presence.sections[linkSection];
    if (!peopleHere) {
      existing?.remove();
    } else {
      const countBadge = existing || document.createElement('span');
      countBadge.className = 'sidebar-count';
      countBadge.textContent = String(peopleHere);
      const names = visitorsBySection.get(linkSection) || [];
      const tip = names.length ? names.join(', ') : t('{count} here now', { count: peopleHere });
      countBadge.title = tip;
      countBadge.setAttribute('aria-label', tip);
      if (!existing) navLink.append(countBadge);
    }
  }
}

function refreshDetails() {
  savedDetails = '';
  if (!document.hidden) updatePresence().catch(() => {});
}

window.addEventListener('offline', () => {
  hasLeft = true;
  latestPresence = null;
  for (const button of [headerButton, sidebarButton]) {
    if (!button) continue;
    button.textContent = t('Offline');
    button.setAttribute('aria-label', t('Offline'));
  }
  for (const panel of [headerPanel, sidebarPanel]) {
    if (panel) panel.textContent = t('Offline');
  }
  renderSectionCounts({ sections: {} });
});

window.addEventListener('lcpc-presence-privacy', (event) => {
  temporaryPrivacy = VALID_PRIVACY.has(event.detail) ? event.detail : undefined;
  refreshDetails();
});
window.addEventListener('lcpc:device-change', refreshDetails);
window.addEventListener('storage', (event) => {
  if (event.key === PRIVACY_KEY) temporaryPrivacy = undefined;
  if ([PRIVACY_KEY, 'lcpc:device-badge-prefs', 'lcpc:account-change'].includes(event.key)) refreshDetails();
});
function pausePage() {
  pagePaused = true;
  sendLeaveSignal();
  syncRosterLiveRefresh();
}

function resumePage() {
  if (document.hidden || !pagePaused) return;
  pagePaused = false;
  activatePage();
  syncRosterLiveRefresh();
}

window.addEventListener('pagehide', pausePage);
window.addEventListener('pageshow', resumePage);
document.addEventListener('freeze', pausePage);
document.addEventListener('resume', resumePage);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pausePage();
  else resumePage();
});

// The server forgets a visitor after 25 seconds (PRESENT in people.py). These two together must stay below that.
const CHECK_IN_EVERY_MS = 10000;
const RECENT_CHECK_IN_MS = 5000;

// An open 3D Commons sends its own check-ins, with the place where the player stands (see commons.js).
function commonsChecksIn() {
  const pages = [document];
  for (const frame of document.querySelectorAll('.space-pane:not([hidden]) > .space-frame')) {
    // A page from another website cannot be read.
    try { if (frame.contentDocument) pages.push(frame.contentDocument); } catch { /* It is not the Commons. */ }
  }
  return pages.some(page => {
    const world = page.querySelector('#commons-canvas');
    return Boolean(world) && !world.closest('[hidden]');
  });
}

let commonsWasOpen = false;
function pingIfVisible(force = false) {
  if (inSpace || !navigator.onLine || document.hidden) return;
  if (commonsChecksIn()) {
    commonsWasOpen = true;
    return;
  }
  if (commonsWasOpen) {
    // The newest visit counts, so this page starts a new one after the Commons.
    commonsWasOpen = false;
    startNewVisit();
  }
  if (!force && Date.now() - lastPingAt < RECENT_CHECK_IN_MS) return;
  updatePresence().catch(() => {});
}

window.addEventListener('focus', activatePage, { passive: true });
whenShownChanges(shown => { if (shown) startNewVisit(); });
// Wait briefly after page load so main page data loads first without database lock contention.
setTimeout(() => pingIfVisible(true), 700);
setInterval(() => pingIfVisible(false), CHECK_IN_EVERY_MS);
window.addEventListener('online', refreshDetails);
