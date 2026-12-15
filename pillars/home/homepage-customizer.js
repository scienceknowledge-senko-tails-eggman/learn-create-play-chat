/*
 * Home Pillar — Homepage Section Customizer
 * What it does: Lets each person show or hide homepage sections and sync
 * those choices with their own account or a shared party room.
 * Branch: main (Home pillar)
 * Connects to: ./index.html, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { t } from './i18n.js';

const LOCAL_KEY = 'lcpc:homepage-layout-v1';
const SYNC_KEY = 'lcpc:homepage-sync-v1';
const SYNC_INTERVAL_MS = 120000;

const SECTION_LABELS = {
  governance: 'Live Site Changes & Voting',
  hero: 'Welcome Hero & 3D Clubhouse',
  shortcuts: 'Personal Note & Quick Bar',
  destinations: 'Main Page Options (Games, Learn, Chat, etc.)',
  ideas: 'Idea Shuffler',
  subjects: 'Explore Subjects',
  downloads: 'Native Apps Downloads',
};

const OPTION_CATALOG = {
  learn: { title: 'Learn by doing', subtitle: '3D lessons and hands-on challenges', href: '#subjects', dest: 'learn', navHref: './' },
  games: { title: 'Play a round', subtitle: 'Chess, Sudoku, Solitaire, and web games', href: './games.html', dest: 'play', navHref: './games.html' },
  chat: { title: 'Chat & Voice', subtitle: 'Text, voice, and video community rooms', href: './community.html', dest: 'chat', navHref: './community.html' },
  commons: { title: 'Meet up (3D Commons)', subtitle: 'Walk around the 3D Commons together', href: './commons.html', dest: 'chat', navHref: './commons.html' },
  create: { title: 'Make something', subtitle: 'Drawing, music, and video editing', href: './media.html', dest: 'create', navHref: './media.html' },
  study: { title: 'Study Space', subtitle: 'Notebooks and shared whiteboards', href: './study.html', dest: 'learn', navHref: './study.html' },
  languages: { title: 'Languages', subtitle: 'Practice 7 languages at your own pace', href: './languages.html', dest: 'learn', navHref: './languages.html' },
  sessions: { title: 'Learning Sessions', subtitle: 'Solo or group live sessions', href: './sessions.html', dest: 'learn', navHref: './sessions.html' },
  music: { title: 'Listening Room', subtitle: 'Play and share music together live', href: './music.html', dest: 'create', navHref: './music.html' },
  youtube: { title: 'YouTube', subtitle: 'Curated lessons and private viewing rooms', href: './youtube.html', dest: 'create', navHref: './youtube.html' },
  books: { title: '3D Books', subtitle: 'Page-turning document and lesson reader', href: './books.html', dest: 'learn', navHref: './books.html' },
  dashboards: { title: 'Dashboards', subtitle: 'Editable spreadsheets and charts', href: './dashboards.html', dest: 'create', navHref: './dashboards.html' },
  computer: { title: 'Shared Apps', subtitle: 'Linux, Windows, and Android apps together', href: './computer.html', dest: 'play', navHref: './computer.html' },
  terminal: { title: 'Terminal', subtitle: 'Playground CLI in browser or device', href: './terminal.html', dest: 'play', navHref: './terminal.html' },
  religion: { title: 'Religion Library', subtitle: 'World traditions and scripture reader', href: './religion.html', dest: 'learn', navHref: './religion.html' },
  uploads: { title: 'Community Library', subtitle: 'Browse and share learning material', href: './uploads.html', dest: 'learn', navHref: './uploads.html' },
  themes: { title: 'Theme Library', subtitle: 'Design and share color palettes', href: './themes.html', dest: 'create', navHref: './themes.html' },
  feedback: { title: 'Feedback & Voting', subtitle: 'Propose changes and report bugs', href: './feedback.html', dest: 'chat', navHref: './feedback.html' },
  downloads: { title: 'Native Apps', subtitle: 'Windows, macOS, Linux, Android & iOS', href: './downloads.html', dest: 'play', navHref: './downloads.html' },
};

const DEFAULT_CONFIG = {
  headline: '',
  subtitle: '',
  note: '',
  heroStyle: 'standard',
  sections: ['governance', 'hero', 'shortcuts', 'destinations', 'ideas', 'subjects', 'downloads'],
  hiddenSections: ['shortcuts'],
  shortcuts: ['learn', 'create', 'games', 'commons'],
  filterNavigation: false,
  accent: '',
};

const PRESETS = [
  {
    name: 'Default Clubhouse',
    config: { ...DEFAULT_CONFIG },
  },
  {
    name: 'Only Games & Chat',
    config: {
      headline: 'Game night & hangout.',
      subtitle: 'Focused on games, voice rooms, music, and the 3D Commons.',
      note: '',
      heroStyle: 'compact',
      sections: ['hero', 'destinations', 'governance', 'shortcuts', 'ideas', 'subjects', 'downloads'],
      hiddenSections: ['subjects', 'ideas', 'shortcuts'],
      shortcuts: ['games', 'chat', 'commons', 'music', 'computer'],
      filterNavigation: true,
      accent: '#2f65b8',
    },
  },
  {
    name: 'Only Learning & Study',
    config: {
      headline: 'Calm study space.',
      subtitle: 'Only learning subjects, notebooks, languages, and books — no distractions.',
      note: 'One step at a time — take breaks whenever you need.',
      heroStyle: 'minimal',
      sections: ['hero', 'shortcuts', 'destinations', 'subjects', 'governance', 'ideas', 'downloads'],
      hiddenSections: ['ideas'],
      shortcuts: ['learn', 'study', 'languages', 'sessions', 'books', 'dashboards'],
      filterNavigation: true,
      accent: '#2c6e5c',
    },
  },
  {
    name: 'Creator & Music Studio',
    config: {
      headline: 'Make something fun.',
      subtitle: 'Drawing, beats, video editing, YouTube, and shared listening rooms.',
      note: '',
      heroStyle: 'compact',
      sections: ['hero', 'destinations', 'governance', 'shortcuts', 'subjects', 'ideas', 'downloads'],
      hiddenSections: ['subjects', 'shortcuts'],
      shortcuts: ['create', 'music', 'youtube', 'books', 'themes', 'chat'],
      filterNavigation: false,
      accent: '#9a4388',
    },
  },
];

function cloneValue(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function validHomepageConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return normalizeConfig(raw);
}

function cleanPlainText(value, maxLen, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen) || fallback;
}

function normalizeHeroStyle(value) {
  if (value === 'compact') return 'compact';
  if (value === 'minimal') return 'minimal';
  return 'standard';
}

function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validSections = Object.keys(SECTION_LABELS);
  const validOptions = Object.keys(OPTION_CATALOG);
  const sections = [];
  const rawSections = Array.isArray(src.sections) ? src.sections : DEFAULT_CONFIG.sections;
  for (const id of rawSections) {
    const canonical = validSections.find((key) => key === id);
    if (canonical && !sections.includes(canonical)) sections.push(canonical);
  }
  for (const id of validSections) {
    if (!sections.includes(id)) sections.push(id);
  }
  const rawHidden = Array.isArray(src.hiddenSections) ? src.hiddenSections : DEFAULT_CONFIG.hiddenSections;
  const hiddenSections = validSections.filter((key) => rawHidden.includes(key));
  const rawShortcuts = Array.isArray(src.shortcuts) ? src.shortcuts : DEFAULT_CONFIG.shortcuts;
  const shortcuts = [];
  for (const id of rawShortcuts) {
    const canonical = validOptions.find((key) => key === id);
    if (canonical && !shortcuts.includes(canonical) && shortcuts.length < 20) shortcuts.push(canonical);
  }
  const accentMatch = typeof src.accent === 'string' ? /^#[0-9a-fA-F]{6}$/.exec(src.accent) : null;
  const accent = accentMatch ? accentMatch[0].toLowerCase() : '';
  return {
    headline: cleanPlainText(src.headline, 80),
    subtitle: cleanPlainText(src.subtitle, 160),
    note: cleanPlainText(src.note, 240),
    heroStyle: normalizeHeroStyle(src.heroStyle),
    sections,
    hiddenSections,
    shortcuts,
    filterNavigation: Boolean(src.filterNavigation),
    accent,
  };
}

const LAYOUT_ID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;

function sanitizeSyncRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const idMatch = typeof raw.id === 'string' ? LAYOUT_ID_RE.exec(raw.id) : null;
  if (!idMatch) return null;
  const inviteMatch = typeof raw.invite === 'string' ? INVITE_TOKEN_RE.exec(raw.invite) : null;
  return {
    id: idMatch[0],
    invite: inviteMatch ? inviteMatch[0] : '',
    name: cleanPlainText(raw.name, 50, 'Shared main page'),
    ownerLabel: cleanPlainText(raw.ownerLabel, 40, 'Community member'),
  };
}

function readLocalConfig() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return normalizeConfig(raw ? JSON.parse(raw) : DEFAULT_CONFIG);
  } catch {
    return normalizeConfig(DEFAULT_CONFIG);
  }
}

function saveLocalConfig(config) {
  try {
    const safe = normalizeConfig(config);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(safe));
  } catch {
    // Still works in-memory for the active session.
  }
}

function readSyncRef() {
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    return raw ? sanitizeSyncRef(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function saveSyncRef(ref) {
  try {
    if (!ref) {
      localStorage.removeItem(SYNC_KEY);
      return;
    }
    const safe = sanitizeSyncRef(ref);
    if (!safe) {
      localStorage.removeItem(SYNC_KEY);
      return;
    }
    localStorage.setItem(SYNC_KEY, JSON.stringify(safe));
  } catch {
    // Still works in-memory for the active session.
  }
}

function buildShareUrl(layout) {
  const url = new URL('./', location.href);
  url.searchParams.set('layout', layout.id);
  if (layout.visibility === 'invite' && layout.invite) {
    url.searchParams.set('invite', layout.invite);
  }
  return url.toString();
}

let roomState = {
  invite: null,
  config: null,
  publish: null,
  ignored: false,
};
let activeController = null;

export function openHomepageCustomizer(tab = 'customize') {
  activeController?.openDialog(tab);
}

export function updateRoomHomepage(invite, config = null, publish = null) {
  const changedRoom = invite !== roomState.invite;
  roomState = {
    invite: invite || null,
    config: config ? normalizeConfig(config) : null,
    publish: typeof publish === 'function' ? publish : null,
    ignored: changedRoom ? false : roomState.ignored,
  };
  activeController?.onRoomUpdated();
}

function initHomepageCustomizer() {
  const library = document.getElementById('library');
  if (!library) return;

  const titleEl = document.getElementById('library-title');
  const subtitleEl = library.querySelector('.hero-copy > p');
  const destinationsEl = library.querySelector('.playground-destinations');
  const defaultHeadline = titleEl?.textContent || 'Make yourself at home.';
  const defaultSubtitle = subtitleEl?.textContent || '';

  const controlsBar = document.getElementById('homepage-controls-bar');
  const previewSlot = document.getElementById('homepage-preview-slot');
  const shortcutsSection = document.getElementById('homepage-shortcuts');

  let localConfig = readLocalConfig();
  let syncedRef = readSyncRef();
  let activeConfig = localConfig;
  let previewLayout = null;
  let sessionReady = false;
  let currentEditingId = null;

  async function ensureSession() {
    if (sessionReady) return;
    await request('/api/session', {});
    sessionReady = true;
  }

  function applyNavigationFilter(clean) {
    const enabledHrefs = new Set(
      clean.shortcuts
        .map((id) => OPTION_CATALOG[id]?.navHref)
        .filter(Boolean)
        .map((href) => new URL(href, location.href).pathname),
    );
    const navLinks = document.querySelectorAll('.site-navigation a.nav-link, .playground-sidebar nav a.nav-link');
    for (const link of navLinks) {
      const path = new URL(link.getAttribute('href') || './', location.href).pathname;
      if (path === '/account.html' || path === '/feedback.html') {
        link.hidden = false;
        continue;
      }
      if (!clean.filterNavigation) {
        link.hidden = false;
      } else {
        link.hidden = !enabledHrefs.has(path);
      }
    }
  }

  function renderDestinationCards(clean) {
    if (!destinationsEl) return;
    destinationsEl.replaceChildren();
    for (const id of clean.shortcuts) {
      const item = OPTION_CATALOG[id];
      if (!item) continue;
      const card = el('a');
      card.href = item.href;
      card.dataset.destination = item.dest;
      const art = el('span', undefined, 'destination-art');
      art.setAttribute('aria-hidden', 'true');
      art.append(el('i'), el('i'), el('i'));
      card.append(art, el('strong', t(item.title)), el('small', t(item.subtitle)));
      destinationsEl.append(card);
    }
  }

  function currentEffectiveConfig() {
    if (previewLayout) return normalizeConfig(previewLayout.config);
    if (roomState.invite && roomState.config && !roomState.ignored) {
      return normalizeConfig(roomState.config);
    }
    return localConfig;
  }

  function applyConfig(config) {
    const clean = normalizeConfig(config);
    activeConfig = clean;

    if (titleEl) titleEl.textContent = clean.headline || defaultHeadline;
    if (subtitleEl) subtitleEl.textContent = clean.subtitle || defaultSubtitle;
    library.dataset.heroStyle = clean.heroStyle;

    if (clean.accent) {
      library.dataset.homeAccent = '1';
      library.style.setProperty('--home-accent', clean.accent);
    } else {
      delete library.dataset.homeAccent;
      library.style.removeProperty('--home-accent');
    }

    renderDestinationCards(clean);
    applyNavigationFilter(clean);

    if (shortcutsSection) {
      shortcutsSection.replaceChildren();
      if (clean.note) {
        const noteEl = el('p', clean.note, 'homepage-personal-note');
        noteEl.dir = 'auto';
        shortcutsSection.append(noteEl);
      }
    }

    const sectionNodes = new Map();
    for (const node of library.querySelectorAll(':scope > [data-home-section]')) {
      sectionNodes.set(node.dataset.homeSection, node);
    }
    const hiddenSet = new Set(clean.hiddenSections);

    for (const id of clean.sections) {
      const node = sectionNodes.get(id);
      if (!node) continue;
      library.append(node);
      if (id === 'shortcuts') {
        node.hidden = !clean.note || hiddenSet.has('shortcuts');
      } else if (id === 'destinations') {
        node.hidden = hiddenSet.has('destinations') || clean.shortcuts.length === 0;
      } else if (id === 'ideas') {
        node.toggleAttribute('data-user-hidden', hiddenSet.has(id));
        if (hiddenSet.has(id)) node.hidden = true;
      } else {
        node.hidden = hiddenSet.has(id);
      }
    }
    renderTopBars();
  }

  function renderTopBars() {
    if (controlsBar) {
      controlsBar.replaceChildren();
      const left = el('div', undefined, 'tool-actions');
      const customizeBtn = el('button', t('Edit main page'), 'tool-button');
      customizeBtn.type = 'button';
      customizeBtn.addEventListener('click', () => openDialog('customize'));
      const syncBtn = el('button', t('Share with friends'), 'tool-button');
      syncBtn.type = 'button';
      syncBtn.addEventListener('click', () => openDialog('community'));
      left.append(customizeBtn, syncBtn);

      if (roomState.invite && roomState.publish) {
        const pushPartyBtn = el('button', t('Share my page with group'), 'primary');
        pushPartyBtn.type = 'button';
        pushPartyBtn.addEventListener('click', () => {
          roomState.publish(activeConfig).catch(() => {});
        });
        left.append(pushPartyBtn);
      }
      controlsBar.append(left);

      if (roomState.invite && roomState.config && !roomState.ignored && !previewLayout) {
        const pill = el('div', undefined, 'homepage-sync-pill');
        pill.append(el('span', t('Shared with your group')));
        const keepPartyBtn = el('button', t('Save for me'), 'tool-button');
        keepPartyBtn.type = 'button';
        keepPartyBtn.addEventListener('click', () => {
          localConfig = normalizeConfig(roomState.config);
          saveLocalConfig(localConfig);
          renderTopBars();
        });
        const ownBtn = el('button', t('Use my own'), 'tool-button');
        ownBtn.type = 'button';
        ownBtn.addEventListener('click', () => {
          roomState.ignored = true;
          applyConfig(localConfig);
        });
        pill.append(keepPartyBtn, ownBtn);
        controlsBar.append(pill);
      } else if (syncedRef && !previewLayout) {
        const pill = el('div', undefined, 'homepage-sync-pill');
        pill.append(el('span', `${t('Synced live with')} “${syncedRef.name}” (${syncedRef.ownerLabel})`));
        const detachBtn = el('button', t('Stop syncing'), 'tool-button');
        detachBtn.type = 'button';
        detachBtn.addEventListener('click', () => {
          localConfig = normalizeConfig(activeConfig);
          saveLocalConfig(localConfig);
          syncedRef = null;
          saveSyncRef(null);
          applyConfig(localConfig);
        });
        pill.append(detachBtn);
        controlsBar.append(pill);
      }
    }

    if (previewSlot) {
      previewSlot.replaceChildren();
      if (previewLayout) {
        const banner = el('div', undefined, 'homepage-preview-banner');
        const info = el('div');
        info.append(
          el('strong', `${t('Previewing shared main page')}: ${previewLayout.name}`),
          el('span', ` · ${previewLayout.ownerLabel}`),
        );
        const actions = el('div', undefined, 'tool-actions');
        const followBtn = el('button', t('Sync live with this main page'), 'primary');
        followBtn.type = 'button';
        followBtn.addEventListener('click', () => {
          syncedRef = sanitizeSyncRef({
            id: previewLayout.id,
            invite: previewLayout.invite || '',
            name: previewLayout.name,
            ownerLabel: previewLayout.ownerLabel,
          });
          saveSyncRef(syncedRef);
          const next = normalizeConfig(previewLayout.config);
          previewLayout = null;
          clearLayoutQueryParams();
          applyConfig(next);
        });
        const copyBtn = el('button', t('Keep as my preference'), 'tool-button');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', () => {
          localConfig = normalizeConfig(previewLayout.config);
          saveLocalConfig(localConfig);
          syncedRef = null;
          saveSyncRef(null);
          previewLayout = null;
          clearLayoutQueryParams();
          applyConfig(localConfig);
        });
        const cancelBtn = el('button', t('Return to my main page'), 'tool-button');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          previewLayout = null;
          clearLayoutQueryParams();
          applyConfig(currentEffectiveConfig());
        });
        actions.append(followBtn, copyBtn, cancelBtn);
        banner.append(info, actions);
        previewSlot.append(banner);
      }
    }
  }

  function clearLayoutQueryParams() {
    const url = new URL(location.href);
    if (url.searchParams.has('layout') || url.searchParams.has('invite')) {
      url.searchParams.delete('layout');
      url.searchParams.delete('invite');
      history.replaceState(null, '', url.toString());
    }
  }

  const dialog = el('dialog', undefined, 'homepage-dialog');
  dialog.setAttribute('aria-labelledby', 'homepage-dialog-title');
  const dialogHead = el('div', undefined, 'homepage-dialog-head');
  const dialogTitle = el('h2', t('Edit Main Page'));
  dialogTitle.id = 'homepage-dialog-title';
  const closeBtn = el('button', t('Close'), 'tool-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  dialogHead.append(dialogTitle, closeBtn);

  const tabsBar = el('div', undefined, 'homepage-dialog-tabs');
  tabsBar.setAttribute('role', 'tablist');
  const dialogBody = el('div', undefined, 'homepage-dialog-body');
  dialog.append(dialogHead, tabsBar, dialogBody);
  document.body.append(dialog);

  let activeTab = 'customize';
  const tabDefs = [
    ['customize', t('Pick what shows')],
    ['mine', t('Saved setups')],
    ['community', t('Friends & community')],
  ];
  const tabButtons = new Map();
  for (const [id, label] of tabDefs) {
    const btn = el('button', label, 'homepage-tab-btn');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.addEventListener('click', () => {
      activeTab = id;
      renderDialogTab();
    });
    tabButtons.set(id, btn);
    tabsBar.append(btn);
  }

  function openDialog(tab = 'customize') {
    activeTab = tab;
    renderDialogTab();
    if (!dialog.open) dialog.showModal();
  }

  function renderDialogTab() {
    for (const [id, btn] of tabButtons) {
      btn.setAttribute('aria-selected', id === activeTab ? 'true' : 'false');
    }
    dialogBody.replaceChildren();
    if (activeTab === 'customize') renderCustomizeTab();
    else if (activeTab === 'mine') renderMyLayoutsTab().catch(() => {});
    else renderCommunityTab().catch(() => {});
  }

  function renderCustomizeTab() {
    const draft = cloneValue(activeConfig);
    const status = el('p', '', 'tool-status');
    status.setAttribute('role', 'status');

    const updateLive = () => {
      localConfig = normalizeConfig(draft);
      saveLocalConfig(localConfig);
      if (syncedRef) {
        syncedRef = null;
        saveSyncRef(null);
      }
      if (roomState.invite && roomState.publish) {
        roomState.ignored = false;
        roomState.publish(localConfig).catch(() => {});
      }
      applyConfig(localConfig);
    };

    const presetWrap = el('div', undefined, 'homepage-field');
    presetWrap.append(el('span', t('Quick presets (pick what you want on your main page)')));
    const presetsRow = el('div', undefined, 'homepage-presets');
    for (const preset of PRESETS) {
      const btn = el('button', t(preset.name), 'tool-button');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        Object.assign(draft, cloneValue(preset.config));
        updateLive();
        renderCustomizeTab();
      });
      presetsRow.append(btn);
    }
    presetWrap.append(presetsRow);

    // Main page available options picker (Games, Learning, Chat, etc. — hide the rest or add any back!)
    const optionsWrap = el('div', undefined, 'homepage-field');
    optionsWrap.append(el('span', t('Choose which options appear on your main page (uncheck to hide, check to add)')));
    const picker = el('div', undefined, 'homepage-shortcut-picker');
    for (const [id, info] of Object.entries(OPTION_CATALOG)) {
      const chip = el('label', undefined, 'homepage-shortcut-chip');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = draft.shortcuts.includes(id);
      box.addEventListener('change', () => {
        if (box.checked) {
          if (!draft.shortcuts.includes(id)) draft.shortcuts.push(id);
          draft.hiddenSections = draft.hiddenSections.filter((s) => s !== 'destinations');
        } else {
          draft.shortcuts = draft.shortcuts.filter((s) => s !== id);
        }
        updateLive();
      });
      chip.append(box, el('span', t(info.title)));
      picker.append(chip);
    }
    optionsWrap.append(picker);

    const filterNavLabel = el('label', undefined, 'homepage-shortcut-chip');
    const filterNavBox = el('input');
    filterNavBox.type = 'checkbox';
    filterNavBox.checked = Boolean(draft.filterNavigation);
    filterNavBox.addEventListener('change', () => {
      draft.filterNavigation = filterNavBox.checked;
      updateLive();
    });
    filterNavLabel.append(filterNavBox, el('span', t('Also hide unchecked options from the top bar & sidebar')));
    optionsWrap.append(filterNavLabel);

    const sectionsWrap = el('div', undefined, 'homepage-field');
    sectionsWrap.append(el('span', t('Show, hide, and reorder main page sections')));
    const sectionList = el('div', undefined, 'homepage-section-list');

    function paintSections() {
      sectionList.replaceChildren();
      draft.sections.forEach((secId, index) => {
        const row = el('div', undefined, 'homepage-section-row');
        const toggleLabel = el('label');
        const checkbox = el('input');
        checkbox.type = 'checkbox';
        checkbox.checked = !draft.hiddenSections.includes(secId);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            draft.hiddenSections = draft.hiddenSections.filter((s) => s !== secId);
          } else if (!draft.hiddenSections.includes(secId)) {
            draft.hiddenSections.push(secId);
          }
          updateLive();
        });
        toggleLabel.append(checkbox, el('span', t(SECTION_LABELS[secId] || secId)));

        const arrows = el('div', undefined, 'homepage-section-arrows');
        const upBtn = el('button', '↑', 'tool-button');
        upBtn.type = 'button';
        upBtn.disabled = index === 0;
        upBtn.setAttribute('aria-label', `${t('Move up')} ${SECTION_LABELS[secId]}`);
        upBtn.addEventListener('click', () => {
          [draft.sections[index - 1], draft.sections[index]] = [draft.sections[index], draft.sections[index - 1]];
          updateLive();
          paintSections();
        });
        const downBtn = el('button', '↓', 'tool-button');
        downBtn.type = 'button';
        downBtn.disabled = index === draft.sections.length - 1;
        downBtn.setAttribute('aria-label', `${t('Move down')} ${SECTION_LABELS[secId]}`);
        downBtn.addEventListener('click', () => {
          [draft.sections[index], draft.sections[index + 1]] = [draft.sections[index + 1], draft.sections[index]];
          updateLive();
          paintSections();
        });
        arrows.append(upBtn, downBtn);
        row.append(toggleLabel, arrows);
        sectionList.append(row);
      });
    }
    paintSections();
    sectionsWrap.append(sectionList);

    const fieldsWrap = el('div', undefined, 'homepage-field-grid');

    const headlineLabel = el('label', t('Custom homepage headline'), 'homepage-field');
    const headlineInput = el('input');
    headlineInput.type = 'text';
    headlineInput.maxLength = 80;
    headlineInput.placeholder = defaultHeadline;
    headlineInput.value = draft.headline;
    headlineInput.addEventListener('input', () => {
      draft.headline = headlineInput.value;
      updateLive();
    });
    headlineLabel.append(headlineInput);

    const subtitleLabel = el('label', t('Custom subtitle'), 'homepage-field');
    const subtitleInput = el('input');
    subtitleInput.type = 'text';
    subtitleInput.maxLength = 160;
    subtitleInput.placeholder = defaultSubtitle;
    subtitleInput.value = draft.subtitle;
    subtitleInput.addEventListener('input', () => {
      draft.subtitle = subtitleInput.value;
      updateLive();
    });
    subtitleLabel.append(subtitleInput);

    const noteLabel = el('label', t('Personal note or party focus message (optional)'), 'homepage-field');
    const noteInput = el('textarea');
    noteInput.rows = 2;
    noteInput.maxLength = 240;
    noteInput.placeholder = t('Optional note shown to yourself or your synced party…');
    noteInput.value = draft.note;
    noteInput.addEventListener('input', () => {
      draft.note = noteInput.value;
      if (draft.note.trim()) {
        draft.hiddenSections = draft.hiddenSections.filter((s) => s !== 'shortcuts');
      }
      updateLive();
    });
    noteLabel.append(noteInput);

    const styleLabel = el('label', t('Hero banner style'), 'homepage-field');
    const styleSelect = el('select');
    for (const [val, label] of [['standard', 'Standard (with 3D clubhouse)'], ['compact', 'Compact banner'], ['minimal', 'Minimal (text only)']]) {
      styleSelect.append(new Option(t(label), val, false, draft.heroStyle === val));
    }
    styleSelect.addEventListener('change', () => {
      draft.heroStyle = styleSelect.value;
      updateLive();
    });
    styleLabel.append(styleSelect);

    fieldsWrap.append(headlineLabel, subtitleLabel, noteLabel, styleLabel);

    const saveBox = el('form', undefined, 'homepage-save-box');
    saveBox.append(el('strong', t('Save preference & sync with others')));
    const nameLabel = el('label', t('Layout name'), 'homepage-field');
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.maxLength = 50;
    nameInput.required = true;
    nameInput.placeholder = t('My Main Page');
    nameLabel.append(nameInput);

    const visLabel = el('label', t('Who can sync with this layout?'), 'homepage-field');
    const visSelect = el('select');
    visSelect.append(
      new Option(t('Private (my preference across devices)'), 'private'),
      new Option(t('Invite link (anyone with my link can sync live)'), 'invite', true, true),
      new Option(t('Public (listed in shared community layouts)'), 'public'),
    );
    visLabel.append(visSelect);

    const saveActions = el('div', undefined, 'tool-actions');
    const saveBtn = el('button', t('Save & get sync link'), 'primary');
    saveBtn.type = 'submit';
    const resetBtn = el('button', t('Reset to default'), 'tool-button');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      Object.assign(draft, cloneValue(DEFAULT_CONFIG));
      currentEditingId = null;
      updateLive();
      renderCustomizeTab();
    });
    saveActions.append(saveBtn, resetBtn);
    saveBox.append(nameLabel, visLabel, saveActions, status);

    saveBox.addEventListener('submit', async (event) => {
      event.preventDefault();
      saveBtn.disabled = true;
      status.textContent = t('Saving homepage preference…');
      try {
        await ensureSession();
        const result = await request('/api/homepage/save', {
          id: currentEditingId || undefined,
          name: nameInput.value.trim(),
          visibility: visSelect.value,
          config: localConfig,
        });
        const saved = result?.layout;
        if (saved) {
          currentEditingId = saved.id;
          if (saved.visibility === 'invite' || saved.visibility === 'public') {
            const shareUrl = buildShareUrl(saved);
            navigator.clipboard?.writeText(shareUrl).catch(() => {});
            status.textContent = `${t('Saved! Sync link copied')}: ${shareUrl}`;
          } else {
            status.textContent = t('Saved privately to your account.');
          }
        }
      } catch (error) {
        status.textContent = error?.message || t('Could not save layout right now.');
      } finally {
        saveBtn.disabled = false;
      }
    });

    dialogBody.append(presetWrap, optionsWrap, sectionsWrap, fieldsWrap, saveBox);
  }

  async function renderMyLayoutsTab() {
    const status = el('p', t('Loading your saved layouts…'), 'tool-status');
    const list = el('div', undefined, 'homepage-layout-list');
    dialogBody.append(status, list);
    try {
      await ensureSession();
      const result = await request('/api/homepage/mine');
      const layouts = result?.layouts || [];
      if (!layouts.length) {
        status.textContent = t('You have not saved any cloud layouts yet. Customize your main page and save one to keep across devices or share a sync link.');
        return;
      }
      status.textContent = t('Updating a shared layout automatically syncs to everyone following it.');
      for (const item of layouts) {
        const card = el('div', undefined, 'homepage-layout-item');
        const meta = el('div', undefined, 'homepage-layout-meta');
        meta.append(
          el('strong', item.name),
          el('small', `${t('Visibility')}: ${item.visibility}`),
        );
        const actions = el('div', undefined, 'tool-actions');
        const applyBtn = el('button', t('Load & edit'), 'tool-button');
        applyBtn.type = 'button';
        applyBtn.addEventListener('click', () => {
          currentEditingId = item.id;
          localConfig = normalizeConfig(item.config);
          saveLocalConfig(localConfig);
          syncedRef = null;
          saveSyncRef(null);
          applyConfig(localConfig);
          activeTab = 'customize';
          renderDialogTab();
        });
        actions.append(applyBtn);

        if (item.visibility === 'invite' || item.visibility === 'public') {
          const shareBtn = el('button', t('Copy sync link'), 'primary');
          shareBtn.type = 'button';
          shareBtn.addEventListener('click', () => {
            const shareUrl = buildShareUrl(item);
            navigator.clipboard?.writeText(shareUrl).then(() => {
              shareBtn.textContent = t('Copied');
              setTimeout(() => { shareBtn.textContent = t('Copy sync link'); }, 1500);
            }).catch(() => {});
          });
          actions.append(shareBtn);
        }

        const nextVis = item.visibility === 'public' ? 'private' : item.visibility === 'invite' ? 'public' : 'invite';
        const visBtn = el('button', `${t('Make')} ${nextVis}`, 'tool-button');
        visBtn.type = 'button';
        visBtn.addEventListener('click', () => {
          request('/api/homepage/visibility', { id: item.id, visibility: nextVis })
            .then(() => renderDialogTab())
            .catch((err) => { status.textContent = err?.message || t('Could not change visibility.'); });
        });

        const delBtn = el('button', t('Delete'), 'tool-button');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          request('/api/homepage/delete', { id: item.id })
            .then(() => renderDialogTab())
            .catch((err) => { status.textContent = err?.message || t('Could not delete layout.'); });
        });

        actions.append(visBtn, delBtn);
        card.append(meta, actions);
        list.append(card);
      }
    } catch (error) {
      status.textContent = error?.message || t('Could not load saved layouts.');
    }
  }

  async function renderCommunityTab() {
    const partyBox = el('div', undefined, 'homepage-save-box');
    partyBox.append(el('strong', t('Live party sync (Work together room)')));
    if (roomState.invite) {
      partyBox.append(el('p', t('You are in a Work Together party room. Sync your chosen main page options with everyone in your party live.'), 'tool-status'));
      const partyActions = el('div', undefined, 'tool-actions');
      if (roomState.publish) {
        const pushBtn = el('button', t('Sync my main page to party now'), 'primary');
        pushBtn.type = 'button';
        pushBtn.addEventListener('click', () => {
          roomState.ignored = false;
          roomState.publish(activeConfig).catch(() => {});
          dialog.close();
        });
        partyActions.append(pushBtn);
      }
      if (roomState.config && roomState.ignored) {
        const followPartyBtn = el('button', t('Follow party main page again'), 'tool-button');
        followPartyBtn.type = 'button';
        followPartyBtn.addEventListener('click', () => {
          roomState.ignored = false;
          applyConfig(roomState.config);
          dialog.close();
        });
        partyActions.append(followPartyBtn);
      }
      partyBox.append(partyActions);
    } else {
      partyBox.append(el('p', t('Open Work together at the top of this page to start a private party room (2–8 people) and sync everyone’s main page options live.'), 'tool-status'));
      const openPartyBtn = el('button', t('Open Work together party panel'), 'tool-button');
      openPartyBtn.type = 'button';
      openPartyBtn.addEventListener('click', () => {
        dialog.close();
        const panel = document.querySelector('[data-activity-launch]');
        if (panel) {
          panel.open = true;
          panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
      partyBox.append(openPartyBtn);
    }

    const inviteForm = el('form', undefined, 'homepage-save-box');
    inviteForm.append(el('strong', t('Or sync with a friend’s layout link')));
    const linkRow = el('div', undefined, 'homepage-accent-row');
    const linkInput = el('input');
    linkInput.type = 'text';
    linkInput.placeholder = 'https://learn-create-play-chat.vercel.app/?layout=…&invite=…';
    linkInput.style.flex = '1 1 240px';
    const joinBtn = el('button', t('Preview & sync'), 'primary');
    joinBtn.type = 'submit';
    linkRow.append(linkInput, joinBtn);
    const inviteStatus = el('p', '', 'tool-status');
    inviteForm.append(linkRow, inviteStatus);

    inviteForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        const parsed = new URL(linkInput.value.trim(), location.href);
        const id = parsed.searchParams.get('layout');
        const invite = parsed.searchParams.get('invite') || '';
        if (!id) throw new Error(t('Paste a valid homepage sync link.'));
        await loadPreviewFromParams(id, invite);
        dialog.close();
      } catch (error) {
        inviteStatus.textContent = error?.message || t('Could not load that invite link.');
      }
    });

    const galleryStatus = el('p', t('Loading shared community layouts…'), 'tool-status');
    const galleryList = el('div', undefined, 'homepage-layout-list');
    dialogBody.append(partyBox, inviteForm, galleryStatus, galleryList);

    try {
      const result = await request('/api/homepage/gallery');
      const layouts = result?.layouts || [];
      if (!layouts.length) {
        galleryStatus.textContent = t('No public homepage layouts shared yet. Publish yours from the first tab!');
        return;
      }
      galleryStatus.textContent = t('Choose any community layout to copy or sync live whenever its creator updates it.');
      for (const item of layouts) {
        const card = el('div', undefined, 'homepage-layout-item');
        const meta = el('div', undefined, 'homepage-layout-meta');
        meta.append(
          el('strong', item.name),
          el('small', `${t('Shared by')} ${item.ownerLabel}`),
        );
        const actions = el('div', undefined, 'tool-actions');
        const syncBtn = el('button', t('Sync live'), 'primary');
        syncBtn.type = 'button';
        syncBtn.addEventListener('click', () => {
          syncedRef = sanitizeSyncRef({ id: item.id, invite: '', name: item.name, ownerLabel: item.ownerLabel });
          saveSyncRef(syncedRef);
          applyConfig(item.config);
          dialog.close();
        });
        const copyBtn = el('button', t('Keep as my preference'), 'tool-button');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', () => {
          localConfig = normalizeConfig(item.config);
          saveLocalConfig(localConfig);
          syncedRef = null;
          saveSyncRef(null);
          applyConfig(localConfig);
          dialog.close();
        });
        actions.append(syncBtn, copyBtn);
        card.append(meta, actions);
        galleryList.append(card);
      }
    } catch (error) {
      galleryStatus.textContent = error?.message || t('Could not load community layouts right now.');
    }
  }

  async function loadPreviewFromParams(id, invite) {
    if (!LAYOUT_ID_RE.test(id || '')) throw new Error(t('Invalid shared layout link.'));
    const safeInvite = INVITE_TOKEN_RE.test(invite || '') ? invite : '';
    const query = new URLSearchParams({ id });
    if (safeInvite) query.set('invite', safeInvite);
    const result = await request('/api/homepage/get?' + query.toString());
    if (!result?.layout) throw new Error(t('That shared homepage layout is unavailable.'));
    previewLayout = result.layout;
    applyConfig(result.layout.config);
  }

  async function pullSyncedLayout() {
    if (!syncedRef?.id || previewLayout) return;
    try {
      const query = new URLSearchParams({ id: syncedRef.id });
      if (syncedRef.invite) query.set('invite', syncedRef.invite);
      const result = await request('/api/homepage/get?' + query.toString());
      if (result?.layout) {
        const nextName = cleanPlainText(result.layout.name, 50, syncedRef.name);
        const nextOwner = cleanPlainText(result.layout.ownerLabel, 40, syncedRef.ownerLabel);
        syncedRef = { ...syncedRef, name: nextName, ownerLabel: nextOwner };
        applyConfig(result.layout.config);
      }
    } catch {
      // Keep last known synced layout if temporarily offline.
    }
  }

  activeController = {
    openDialog,
    onRoomUpdated: () => {
      applyConfig(currentEffectiveConfig());
    },
  };

  applyConfig(currentEffectiveConfig());

  const urlParams = new URLSearchParams(location.search);
  const sharedId = urlParams.get('layout');
  const sharedInvite = urlParams.get('invite') || '';
  if (sharedId) {
    loadPreviewFromParams(sharedId, sharedInvite).catch(() => {});
  } else if (syncedRef?.id) {
    pullSyncedLayout().catch(() => {});
  }

  setInterval(() => {
    if (!document.hidden && syncedRef?.id && !previewLayout) {
      pullSyncedLayout().catch(() => {});
    }
  }, SYNC_INTERVAL_MS);
}

initHomepageCustomizer();
