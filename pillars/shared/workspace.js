/*
 * Shared Workspace Shell & Look Studio
 * What it does: Runs the top bar, sidebar navigation, quick jump search,
 * Focus Mode, and the Look Studio dialog (Colors, Wallpaper, Skin & Layout).
 * Branch: main (used by all 5 pillars)
 * Connects to: ./custom-look.js, ./theme.js, and every pillar HTML page.
 */
import { buildGraphicsPanel } from './graphics-panel.js';
import { localizeStatic, t } from './i18n.js';
import { revealPanel } from './scroll-panel.js';
import {
  applyCustomLook,
  buildCustomColorBuilder,
  buildSkinMotionPanel,
  buildWallpaperPanel,
  loadCustomLook,
} from './custom-look.js';

const root = document.documentElement;
const sidebar = document.getElementById('workspace-sidebar');
const header = document.getElementById('workspace-header');
const sections = document.getElementById('workspace-sections');
const topbar = document.getElementById('workspace-topbar');
const focus = document.getElementById('workspace-focus');
const focusExit = document.getElementById('workspace-focus-exit');
const shade = document.getElementById('workspace-shade');
const jumpButton = document.getElementById('workspace-jump');
const lookButton = document.getElementById('workspace-look');
const graphicsButton = document.getElementById('workspace-graphics');
const partyButton = document.getElementById('workspace-party');
const sidebarCloseButton = document.getElementById('workspace-sidebar-close');
const sidebarSearch = document.getElementById('workspace-search');
const sidebarEmpty = document.getElementById('workspace-search-empty');
const activityPanel = document.querySelector('[data-activity-launch]');

const wide = matchMedia('(min-width: 1180px)');
const NAV_KEY = 'lcpc:workspace-nav-v3';
const LAYOUT_KEY = 'lcpc:site-layout';
const FOCUS_KEY = 'lcpc:sensory-focus';
const STAGE_KEY = 'lcpc:home-stage';

const SITE_LAYOUTS = [
  { id: 'sanctuary', name: 'Simple', desc: 'Clean top bar. Shows one section at a time.' },
  { id: 'bento', name: 'Grid', desc: 'Big box grid with a top menu.' },
  { id: 'dock', name: 'Bottom Bar', desc: 'Floating bar at the bottom of the screen.' },
  { id: 'editorial', name: 'Reading', desc: 'Book style with clean lines and easy text.' },
  { id: 'rail', name: 'Side Menu', desc: 'Menu stays open on the left side.' },
];
const VALID_LAYOUTS = new Set(SITE_LAYOUTS.map(layout => layout.id));

// Look Studio swatches, shown in groups. Keep in step with the presets in theme.js (tests/test_site_guardrails.py checks this).
const THEME_GROUPS = ['Arcade & retro', 'Game consoles', 'Game heroes', 'Simple colors'];
const CALM_THEMES = [
  { id: 'arcade-night', group: 'Arcade & retro', name: 'Arcade Night', mood: 'Dark · Neon Cabinet', colors: ['#0c1022', '#161c38', '#38e8ff', '#ff4fd8'] },
  { id: 'pixel-day', group: 'Arcade & retro', name: '16-Bit Day', mood: 'Light · Cartridge', colors: ['#edf1ff', '#ffffff', '#2448d8', '#e03549'] },
  { id: 'handheld-green', group: 'Arcade & retro', name: 'Handheld LCD', mood: 'Light · Classic', colors: ['#d7e8c4', '#eef6e2', '#1d5a32', '#347a44'] },
  { id: 'crt-synth', group: 'Arcade & retro', name: 'CRT Synth', mood: 'Dark · Gold & Cyan', colors: ['#130b20', '#201436', '#ffcb3d', '#38e4ff'] },
  { id: 'ps1', group: 'Game consoles', name: 'PS1 Gray', mood: 'Light · Gray console', colors: ['#d9d6cf', '#eceae5', '#1f4ea8', '#d4202c'] },
  { id: 'ps2', group: 'Game consoles', name: 'PS2 Black', mood: 'Dark · Blue glow', colors: ['#0b0c10', '#17191f', '#3d7bff', '#8ea6ff'] },
  { id: 'ps3', group: 'Game consoles', name: 'PS3 Piano Black', mood: 'Dark · Silver', colors: ['#0a0a0c', '#1a1b1f', '#c9ced6', '#d6282e'] },
  { id: 'ps4', group: 'Game consoles', name: 'PS4 Night Blue', mood: 'Dark · Light bar', colors: ['#071225', '#0f1f3a', '#1f8fff', '#4fc3ff'] },
  { id: 'ps5', group: 'Game consoles', name: 'PS5 White', mood: 'Light · Two-tone', colors: ['#eef1f6', '#ffffff', '#0060d0', '#12141a'] },
  { id: 'xbox', group: 'Game consoles', name: 'Original Xbox', mood: 'Dark · Green jewel', colors: ['#0d120b', '#172015', '#7bd11d', '#2f7d1c'] },
  { id: 'xbox-360', group: 'Game consoles', name: 'Xbox 360', mood: 'Light · White & green', colors: ['#eceff1', '#ffffff', '#367a0f', '#9aa3ab'] },
  { id: 'xbox-one', group: 'Game consoles', name: 'Xbox One', mood: 'Dark · Matte black', colors: ['#101010', '#1d1d1d', '#1fae1f', '#9bf00b'] },
  { id: 'xbox-series', group: 'Game consoles', name: 'Xbox Series X|S', mood: 'Dark · Carbon', colors: ['#0c0d0c', '#191b19', '#9bf00b', '#1fae1f'] },
  { id: 'gamecube', group: 'Game consoles', name: 'GameCube', mood: 'Dark · Indigo & orange', colors: ['#1a1538', '#272052', '#a597ff', '#ff9a1f'] },
  { id: 'wii', group: 'Game consoles', name: 'Wii', mood: 'Light · White & sky blue', colors: ['#f2f5f7', '#ffffff', '#0a77ab', '#8a959e'] },
  { id: 'wii-u', group: 'Game consoles', name: 'Wii U', mood: 'Dark · Gamepad cyan', colors: ['#101418', '#1c232a', '#00b4e4', '#8fd7ea'] },
  { id: 'switch', group: 'Game consoles', name: 'Switch', mood: 'Dark · Neon red & blue', colors: ['#1b1c1f', '#2a2b2f', '#ff4554', '#00c3e3'] },
  { id: 'genesis', group: 'Game consoles', name: 'Sega Genesis', mood: 'Dark · 16-bit red', colors: ['#0b0b0d', '#1a1a1e', '#f0313c', '#f2c418'] },
  { id: 'saturn', group: 'Game consoles', name: 'Sega Saturn', mood: 'Dark · Gray & rings', colors: ['#1e2126', '#2c3138', '#5b98f0', '#e9b730'] },
  { id: 'dreamcast', group: 'Game consoles', name: 'Dreamcast', mood: 'Light · White & orange', colors: ['#f4f2ef', '#ffffff', '#b8410f', '#1f62b8'] },
  { id: 'sonic', group: 'Game heroes', name: 'Sonic', mood: 'Dark · Blue & gold rings', colors: ['#0a1d4d', '#13307a', '#f8c51c', '#e4262c'] },
  { id: 'mario', group: 'Game heroes', name: 'Mario', mood: 'Light · Red & blue', colors: ['#fff4e0', '#ffffff', '#d3201c', '#1b4fbb'] },
  { id: 'master-chief', group: 'Game heroes', name: 'Master Chief', mood: 'Dark · Olive & gold visor', colors: ['#14170f', '#252b1c', '#e8a93a', '#7d8f45'] },
  { id: 'samus', group: 'Game heroes', name: 'Samus', mood: 'Dark · Power suit orange', colors: ['#1a0f0c', '#2c1a14', '#ff6a1f', '#f7c628'] },
  { id: 'metroid', group: 'Game heroes', name: 'Metroid', mood: 'Dark · Green & red cores', colors: ['#0b1410', '#13241b', '#7ce35f', '#e2343f'] },
  { id: 'original', group: 'Simple colors', name: 'White & Blue', mood: 'Light · 3 colors', colors: ['#f5f7fb', '#ffffff', '#2855c7'] },
  { id: 'black-white', group: 'Simple colors', name: 'Black & White', mood: 'Dark · 3 colors', colors: ['#111214', '#1c1d21', '#f2f3f5'] },
  { id: 'white-red', group: 'Simple colors', name: 'White & Red', mood: 'Light · 3 colors', colors: ['#fbf5f5', '#ffffff', '#be2b3a'] },
  { id: 'green', group: 'Simple colors', name: 'Green', mood: 'Light · 3 colors', colors: ['#e8f3ec', '#f7fcf9', '#226d49'] },
  { id: 'yellow-black', group: 'Simple colors', name: 'Yellow & Black', mood: 'Dark · 3 colors', colors: ['#131310', '#201f19', '#ebc348'] },
  { id: 'blue-black', group: 'Simple colors', name: 'Blue & Black', mood: 'Dark · 3 colors', colors: ['#0e1118', '#181e2b', '#5ba2f7'] },
  { id: 'yellow-white', group: 'Simple colors', name: 'Yellow & White', mood: 'Light · 3 colors', colors: ['#fbf2d0', '#ffffff', '#e6b92e'] },
  { id: 'black-red', group: 'Simple colors', name: 'Black & Red', mood: 'Dark · 3 colors', colors: ['#130e0f', '#21181a', '#e65560'] },
  { id: 'pink-white', group: 'Simple colors', name: 'Pink & White', mood: 'Light · 3 colors', colors: ['#fbeff5', '#ffffff', '#bc3173'] },
  { id: 'purple-black', group: 'Simple colors', name: 'Purple & Black', mood: 'Dark · 3 colors', colors: ['#110e17', '#1e182a', '#a97cf5'] },
];

let preferences = readJson(NAV_KEY, {});
let siteLayout = readLayout();
let focusMode = readBool(FOCUS_KEY, false);
let customLook = loadCustomLook();
// Tools is temporary. Reopening a page should never cover its content.
let toolsOpen = false;
let current = { sidebar: false, header: false };
let refreshHomeStage = null;

function readJson(storageKey, fallback) {
  try { return JSON.parse(localStorage.getItem(storageKey)) || fallback; }
  catch { return fallback; }
}

function readBool(storageKey, fallback) {
  try {
    const value = localStorage.getItem(storageKey);
    return value === null ? fallback : value === 'on';
  } catch {
    return fallback;
  }
}

function readLayout() {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved && VALID_LAYOUTS.has(saved)) return saved;
  } catch { /* fallback below */ }
  return 'sanctuary';
}

function writeStorage(storageKey, value) {
  try { localStorage.setItem(storageKey, value); }
  catch { /* keep in memory */ }
}

function device() {
  return wide.matches ? 'wide' : 'narrow';
}

function layoutUsesDockedRail(layoutId) {
  return layoutId === 'rail';
}

function defaultNavState() {
  return wide.matches
    ? { sidebar: layoutUsesDockedRail(siteLayout), header: false }
    : { sidebar: false, header: false };
}

function syncPartyButton() {
  if (!partyButton || !activityPanel) return;
  const open = Boolean(activityPanel.open);
  partyButton.setAttribute('aria-expanded', String(open));
  partyButton.classList.toggle('is-active', open);
}

function renderWorkspaceNavigation() {
  root.dataset.siteLayout = siteLayout;
  root.toggleAttribute('data-focus-mode', focusMode);
  if (focusExit) focusExit.hidden = !focusMode;

  const state = { ...defaultNavState(), ...preferences[device()] };
  current = {
    sidebar: focusMode ? false : state.sidebar === true,
    header: !focusMode && toolsOpen,
  };
  const sidebarIsOverlay = !wide.matches || !layoutUsesDockedRail(siteLayout);

  root.toggleAttribute('data-workspace-sidebar', current.sidebar);
  root.toggleAttribute('data-workspace-header', current.header);
  if (sidebar) sidebar.hidden = !current.sidebar;
  if (header) header.hidden = !current.header;
  if (shade) shade.hidden = !sidebarIsOverlay || !current.sidebar;

  for (const surface of document.querySelectorAll('main, .site-header, .usage-meter, .site-footer, [data-activity-launch]')) {
    surface.inert = Boolean(shade && !shade.hidden);
  }
  sections?.setAttribute('aria-expanded', String(current.sidebar));
  topbar?.setAttribute('aria-expanded', String(current.header));
  focus?.setAttribute('aria-pressed', String(focusMode));
  syncPartyButton();
}

function update(changes) {
  preferences[device()] = { ...preferences[device()], sidebar: current.sidebar, ...changes };
  writeStorage(NAV_KEY, JSON.stringify(preferences));
  renderWorkspaceNavigation();
}

function setFocusMode(enabled) {
  toolsOpen = false;
  focusMode = Boolean(enabled);
  writeStorage(FOCUS_KEY, focusMode ? 'on' : 'off');
  renderWorkspaceNavigation();
}

function setSiteLayout(nextLayout) {
  if (!VALID_LAYOUTS.has(nextLayout)) return;
  siteLayout = nextLayout;
  writeStorage(LAYOUT_KEY, nextLayout);
  if (wide.matches) {
    preferences.wide = { ...preferences.wide, sidebar: layoutUsesDockedRail(nextLayout) };
    writeStorage(NAV_KEY, JSON.stringify(preferences));
  }
  renderWorkspaceNavigation();
  refreshHomeStage?.(true);
}

const isTouchOrCompact = () => !wide.matches || window.matchMedia('(pointer: coarse)').matches;

function closeSections(returnFocus = true) {
  if (document.activeElement === sidebarSearch) sidebarSearch?.blur();
  update({ sidebar: false });
  if (returnFocus) {
    sections?.focus({ preventScroll: true });
  }
}

function openSections() {
  if (focusMode) setFocusMode(false);
  if ((siteLayout === 'dock' || siteLayout === 'bento') && wide.matches && sidebar) {
    for (const pillar of sidebar.querySelectorAll('.sidebar-pillar')) pillar.open = true;
  }
  toolsOpen = false;
  update({ sidebar: true });
  if (!wide.matches || !layoutUsesDockedRail(siteLayout)) {
    const target = isTouchOrCompact()
      ? (sidebarCloseButton || sidebar?.querySelector('[aria-current]'))
      : (sidebarSearch || sidebar?.querySelector('[aria-current]') || sidebarCloseButton);
    target?.focus({ preventScroll: true });
  }
}

function toggleParty() {
  if (!activityPanel) {
    location.assign('./community.html#work-together');
    return;
  }
  activityPanel.hidden = false;
  activityPanel.open = !activityPanel.open;
  syncPartyButton();
  if (activityPanel.open) {
    revealPanel(activityPanel);
  }
}

sections?.addEventListener('click', () => (current.sidebar ? closeSections() : openSections()));
sidebarCloseButton?.addEventListener('click', () => closeSections());
function setTools(open, returnFocus = false) {
  toolsOpen = open;
  renderWorkspaceNavigation();
  if (open && header) {
    header.scrollTop = 0;
    lookButton?.focus({ preventScroll: true });
  } else if (returnFocus) topbar?.focus({ preventScroll: true });
}

topbar?.addEventListener('click', () => setTools(!toolsOpen));
document.getElementById('workspace-tools-close')?.addEventListener('click', () => setTools(false, true));
document.addEventListener('click', event => {
  if (!toolsOpen || topbar?.contains(event.target)) return;
  if (!header?.contains(event.target)) setTools(false);
  else if (event.target.closest('.workspace-shortcuts button, .workspace-shortcuts a, #open-access-tools')) setTools(false, true);
}, true);
focus?.addEventListener('click', () => setFocusMode(!focusMode));
focusExit?.addEventListener('click', () => {
  setFocusMode(false);
  topbar?.focus();
});
partyButton?.addEventListener('click', toggleParty);

activityPanel?.addEventListener('toggle', syncPartyButton);
shade?.addEventListener('click', () => closeSections());

/* Live sidebar filter (auto-opens matching pillar accordions) */
function filterSidebar(query) {
  if (!sidebar) return;
  const term = query.trim().toLowerCase();
  let visibleCount = 0;
  for (const pillar of sidebar.querySelectorAll('.sidebar-pillar')) {
    let pillarVisible = 0;
    for (const link of pillar.querySelectorAll('.nav-link')) {
      const hay = `${link.dataset.label || link.textContent || ''} ${link.dataset.keywords || ''}`.toLowerCase();
      const match = !term || hay.includes(term);
      link.classList.toggle('is-search-hidden', !match);
      if (match && !link.hidden) pillarVisible += 1;
    }
    pillar.classList.toggle('is-search-hidden', pillarVisible === 0);
    if (term && pillarVisible > 0) pillar.open = true;
    visibleCount += pillarVisible;
  }
  if (sidebarEmpty) sidebarEmpty.hidden = visibleCount > 0;
}

sidebarSearch?.addEventListener('input', () => filterSidebar(sidebarSearch.value));

/* ==========================================================================
   Staged One-Thing-At-A-Time Home Hub (Reduces Autism/ADHD Visual Overload)
   ========================================================================== */
// The Town Square (votes, ideas, roadmap) comes first: the community runs this site.
const HOME_STAGES = [
  { id: 'square', label: 'Town Square', sections: new Set(['governance']) },
  { id: 'explore', label: 'Explore', sections: new Set(['hero', 'shortcuts', 'destinations']) },
  { id: 'all', label: 'All sections', sections: null },
];
// Links to any Town Square tab open the Town Square stage.
const SQUARE_HASHES = new Set(['#town-square', '#votes', '#ideas', '#roadmap', '#stewards', '#realities', '#run-your-own']);

if (root.dataset.experience === 'home' && (location.hash.startsWith('#lesson-') || location.hash === '#subjects')) {
  location.replace('./sessions.html' + location.hash);
}

function mountHomeStages() {
  if (root.dataset.experience !== 'home') return;
  const library = document.getElementById('library');
  if (!library || library.querySelector('.home-stage-bar')) return;

  const controlsBar = document.getElementById('homepage-controls-bar');
  const stageBar = document.createElement('div');
  stageBar.className = 'home-stage-bar';

  const picker = document.createElement('select');
  picker.setAttribute('aria-label', t('Home view'));
  for (const stage of HOME_STAGES) picker.append(new Option(t(stage.label), stage.id));
  picker.addEventListener('change', () => applyStage(picker.value, true));
  let activeStage = readInitialStage();

  function readInitialStage() {
    try {
      const saved = sessionStorage.getItem(STAGE_KEY);
      if (saved && HOME_STAGES.some(stage => stage.id === saved)) return saved;
    } catch { /* ignore */ }
    return (siteLayout === 'bento' || siteLayout === 'rail') ? 'all' : 'square';
  }

  function applyStage(stageId, animate = false) {
    activeStage = stageId;
    try { sessionStorage.setItem(STAGE_KEY, stageId); } catch { /* ignore */ }
    const stageDefinition = HOME_STAGES.find(stage => stage.id === stageId) || HOME_STAGES[0];

    picker.value = stageDefinition.id;
    stageBar.dataset.view = stageDefinition.id;
    for (const sectionElement of library.querySelectorAll('[data-home-section]')) {
      const key = sectionElement.dataset.homeSection;
      const show = !stageDefinition.sections || stageDefinition.sections.has(key);
      sectionElement.classList.toggle('is-stage-hidden', !show);
      if (show && animate) {
        sectionElement.classList.remove('is-stage-entering');
        void sectionElement.offsetWidth;
        sectionElement.classList.add('is-stage-entering');
      }
    }
  }

  stageBar.append(picker);
  if (controlsBar) {
    controlsBar.insertAdjacentElement('afterend', stageBar);
  } else {
    library.prepend(stageBar);
  }

  // Smoothly switch stage when clicking in-page links to the Town Square or to Explore.
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href]');
    if (!anchor || anchor.origin !== location.origin || anchor.pathname !== location.pathname) return;
    const hash = anchor.hash;
    if (SQUARE_HASHES.has(hash) && activeStage === 'explore') applyStage('square', true);
    if (hash === '#explore' && activeStage === 'square') {
      event.preventDefault();
      applyStage('explore', true);
    }
  });

  refreshHomeStage = (fromLayoutSwitch = false) => {
    if (fromLayoutSwitch) {
      const preferred = (siteLayout === 'bento' || siteLayout === 'rail') ? 'all' : 'square';
      applyStage(preferred, true);
    } else {
      applyStage(activeStage, false);
    }
  };

  if (SQUARE_HASHES.has(location.hash) && activeStage === 'explore') activeStage = 'square';
  if (location.hash === '#explore') activeStage = 'explore';
  applyStage(activeStage, false);

  window.addEventListener('hashchange', () => {
    if (SQUARE_HASHES.has(location.hash) && activeStage === 'explore') applyStage('square', true);
    else if (location.hash === '#explore') applyStage('explore', true);
    else if (!location.hash) applyStage('square', true);
  });
}

/* ==========================================================================
   Look & Calm Themes Studio Dialog (5 Design Layouts + Darker Calm Themes)
   ========================================================================== */
let lookDialog = null;

function createLayoutOptionCard(layout, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'layout-option-card';
  button.dataset.layoutId = layout.id;
  button.setAttribute('aria-pressed', String(layout.id === siteLayout));

  const wire = document.createElement('div');
  wire.className = 'layout-wireframe';
  wire.dataset.wire = layout.id;
  wire.setAttribute('aria-hidden', 'true');
  const bars = layout.id === 'editorial' || layout.id === 'bento' ? 3 : 2;
  for (let i = 0; i < bars; i += 1) wire.append(document.createElement('span'));

  const title = document.createElement('strong');
  title.textContent = layout.name;
  const description = document.createElement('small');
  description.textContent = layout.desc;

  button.append(wire, title, description);
  button.addEventListener('click', () => onPick(layout.id));
  return button;
}

function createThemeSwatchButton(theme, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'calm-theme-swatch';
  button.dataset.themeId = theme.id;

  const strip = document.createElement('span');
  strip.className = 'swatch-strip';
  strip.style.gridTemplateColumns = `repeat(${theme.colors.length}, 1fr)`;
  strip.setAttribute('aria-hidden', 'true');
  for (const hex of theme.colors) {
    const bar = document.createElement('i');
    bar.style.background = hex;
    strip.append(bar);
  }
  const meta = document.createElement('span');
  meta.className = 'swatch-meta';
  const label = document.createElement('span');
  label.textContent = theme.name;
  meta.append(label);

  const mood = document.createElement('span');
  mood.className = 'swatch-mood';
  mood.textContent = theme.mood;

  button.append(strip, meta, mood);
  button.addEventListener('click', () => onPick(theme.id));
  return button;
}

function createLookStudioDialog() {
  const dialog = document.createElement('dialog');
  dialog.className = 'layout-picker-dialog';
  dialog.setAttribute('aria-label', 'Colors, wallpaper, skin, and layout');

  const head = document.createElement('div');
  head.className = 'layout-picker-head';
  const title = document.createElement('h2');
  title.textContent = 'Look, Wallpapers & Skins';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'quick-jump-close';
  closeButton.textContent = 'Close';
  closeButton.addEventListener('click', () => dialog.close());
  head.append(title, closeButton);

  /* 5 clean tabs so the studio stays calm and uncluttered */
  const tabBar = document.createElement('div');
  tabBar.className = 'look-studio-tabs';
  tabBar.setAttribute('role', 'tablist');

  const body = document.createElement('div');
  body.className = 'layout-picker-body';

  const layoutCards = [];
  const themeSwatches = [];

  const handleLookChange = () => {
    applyCustomLook(customLook, true);
    syncDialogState();
  };

  const handleResetAll = () => {
    setSiteLayout('sanctuary');
    setFocusMode(false);
    applyCustomLook(customLook, true);
    window.dispatchEvent(new CustomEvent('lcpc:select-theme-preset', { detail: { id: 'original' } }));
    syncDialogState();
  };

  /* Tab 1: Colors (grouped game and simple themes + Make Your Own 4-Color Theme) */
  const colorsPanel = document.createElement('div');
  colorsPanel.className = 'look-panel';
  const themeHeading = document.createElement('h3');
  themeHeading.className = 'layout-section-title';
  themeHeading.textContent = 'Choose a color theme';
  const swatchGroups = THEME_GROUPS.map(groupName => {
    const groupHeading = document.createElement('h4');
    groupHeading.className = 'calm-theme-group-title';
    groupHeading.textContent = groupName;
    const swatchGrid = document.createElement('div');
    swatchGrid.className = 'calm-theme-swatches';
    swatchGrid.setAttribute('role', 'group');
    swatchGrid.setAttribute('aria-label', groupName);
    for (const preset of CALM_THEMES.filter(theme => theme.group === groupName)) {
      const themeButton = createThemeSwatchButton(preset, id => {
        window.dispatchEvent(new CustomEvent('lcpc:select-theme-preset', { detail: { id } }));
        syncDialogState();
      });
      themeSwatches.push(themeButton);
      swatchGrid.append(themeButton);
    }
    return [groupHeading, swatchGrid];
  }).flat();
  const themeLinksRow = document.createElement('div');
  themeLinksRow.className = 'sensory-quick-row';
  themeLinksRow.style.marginTop = '12px';

  const libraryLink = document.createElement('a');
  libraryLink.className = 'sensory-quick-btn';
  libraryLink.href = './themes.html';
  libraryLink.textContent = 'Theme Library';
  libraryLink.style.textDecoration = 'none';

  const roomSyncButton = document.createElement('button');
  roomSyncButton.type = 'button';
  roomSyncButton.className = 'sensory-quick-btn';
  roomSyncButton.textContent = 'Room theme sync';
  roomSyncButton.addEventListener('click', () => {
    dialog.close();
    window.dispatchEvent(new CustomEvent('lcpc:open-theme-dialog'));
  });

  themeLinksRow.append(libraryLink, roomSyncButton);
  colorsPanel.append(themeHeading, ...swatchGroups, buildCustomColorBuilder(), themeLinksRow);

  /* Tab 2: Layout + Focus Mode */
  const layoutPanel = document.createElement('div');
  layoutPanel.className = 'look-panel';
  const layoutHeading = document.createElement('h3');
  layoutHeading.className = 'layout-section-title';
  layoutHeading.textContent = 'Choose a page layout';
  const layoutGrid = document.createElement('div');
  layoutGrid.className = 'layout-options-grid';
  for (const layout of SITE_LAYOUTS) {
    const card = createLayoutOptionCard(layout, id => {
      setSiteLayout(id);
      syncDialogState();
    });
    layoutCards.push(card);
    layoutGrid.append(card);
  }
  const sensorySection = document.createElement('section');
  const sensoryHeading = document.createElement('h3');
  sensoryHeading.className = 'layout-section-title';
  sensoryHeading.textContent = 'Focus & Comfort';
  const sensoryRow = document.createElement('div');
  sensoryRow.className = 'sensory-quick-row';

  const focusQuickButton = document.createElement('button');
  focusQuickButton.type = 'button';
  focusQuickButton.className = 'sensory-quick-btn';
  focusQuickButton.textContent = 'Focus Mode (hide extra stuff)';
  focusQuickButton.addEventListener('click', () => {
    setFocusMode(!focusMode);
    syncDialogState();
  });

  const motionQuickButton = document.createElement('button');
  motionQuickButton.type = 'button';
  motionQuickButton.className = 'sensory-quick-btn';
  motionQuickButton.textContent = 'Stop animations';
  motionQuickButton.addEventListener('click', () => {
    const box = document.querySelector('[data-accessibility="reduced-motion"]');
    if (box) {
      box.checked = !box.checked;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      root.toggleAttribute('data-reduced-motion');
    }
    syncDialogState();
  });

  sensoryRow.append(focusQuickButton, motionQuickButton);
  sensorySection.append(sensoryHeading, sensoryRow);
  layoutPanel.append(layoutHeading, layoutGrid, sensorySection);

  /* Tab 3: Wallpaper (built-in choices + custom photo upload + blur/fade) */
  const wallpaperTab = buildWallpaperPanel(customLook, handleLookChange);

  /* Tab 4: Skin & Motion (7 skins + 5 animation styles + corners + reset) */
  const skinMotionTab = buildSkinMotionPanel(customLook, handleLookChange, handleResetAll);

  /* Tab 5: Graphics & sound (picture quality, art style, sound volume) */
  const graphicsTab = buildGraphicsPanel();

  const tabs = [
    ['graphics', t('Graphics & sound'), graphicsTab.panel],
    ['colors', 'Colors', colorsPanel],
    ['wallpaper', 'Wallpaper', wallpaperTab.panel],
    ['skin', 'Skin & Motion', skinMotionTab.panel],
    ['layout', 'Layout', layoutPanel],
  ];
  const tabButtons = new Map();

  const selectTab = activeId => {
    for (const [id, , tabPanel] of tabs) {
      tabPanel.hidden = id !== activeId;
      tabButtons.get(id)?.setAttribute('aria-selected', String(id === activeId));
    }
  };

  for (const [id, label, tabPanel] of tabs) {
    const tabButton = document.createElement('button');
    tabButton.type = 'button';
    tabButton.className = 'look-studio-tab';
    tabButton.setAttribute('role', 'tab');
    tabButton.textContent = label;
    tabButton.addEventListener('click', () => selectTab(id));
    tabButtons.set(id, tabButton);
    tabBar.append(tabButton);
    body.append(tabPanel);
  }

  function syncDialogState() {
    const activeTheme = root.dataset.siteTheme || 'original';
    for (const card of layoutCards) {
      card.setAttribute('aria-pressed', String(card.dataset.layoutId === siteLayout));
    }
    for (const themeButton of themeSwatches) {
      themeButton.setAttribute('aria-pressed', String(themeButton.dataset.themeId === activeTheme));
    }
    focusQuickButton.setAttribute('aria-pressed', String(focusMode));
    motionQuickButton.setAttribute('aria-pressed', String(root.hasAttribute('data-reduced-motion')));
    wallpaperTab.sync();
    skinMotionTab.sync();
    graphicsTab.sync();
  }

  dialog.append(head, tabBar, body);
  localizeStatic(dialog);
  document.body.append(dialog);

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  window.addEventListener('lcpc:theme-changed', syncDialogState);

  dialog.openStudio = (tab = 'colors') => {
    selectTab(tab);
    Object.assign(customLook, loadCustomLook());
    syncDialogState();
    dialog.showModal();
  };
  return dialog;
}

function openLookStudio(tab) {
  if (!lookDialog) lookDialog = createLookStudioDialog();
  lookDialog.openStudio(tab);
}

lookButton?.addEventListener('click', () => openLookStudio());
graphicsButton?.addEventListener('click', () => openLookStudio('graphics'));

/* ==========================================================================
   Quick-Jump Command Palette (Cmd/Ctrl+K)
   ========================================================================== */
const PILLAR_LABELS = {
  all: 'All',
  home: 'Main',
  learn: 'Learn',
  create: 'Create',
  play: 'Play',
  chat: 'Chat & More',
};

let jumpDialog = null;

function collectFeatures() {
  const items = [];
  if (!sidebar) return items;
  for (const link of sidebar.querySelectorAll('.sidebar-pillar .nav-link')) {
    items.push({
      label: (link.dataset.label || link.textContent || '').trim(),
      href: link.getAttribute('href') || './',
      pillar: link.dataset.pillar || 'learn',
      keywords: (link.dataset.keywords || '').toLowerCase(),
      icon: link.querySelector('.place-icon'),
      current: link.getAttribute('aria-current') === 'page',
    });
  }
  return items;
}

function createQuickJumpItem(item, selected, onHover) {
  const link = document.createElement('a');
  link.className = 'quick-jump-item';
  link.href = item.href;
  link.dataset.pillar = item.pillar;
  if (selected) link.classList.add('is-selected');
  if (item.current) link.setAttribute('aria-current', 'page');


  const title = document.createElement('span');
  title.className = 'quick-jump-title';
  title.textContent = item.label;

  const tag = document.createElement('span');
  tag.className = 'quick-jump-tag';
  tag.textContent = t(PILLAR_LABELS[item.pillar] || 'Main');

  if (item.icon) link.append(item.icon.cloneNode(true));
  link.append(title, tag);
  link.addEventListener('mouseenter', onHover);
  return link;
}

function createQuickJumpDialog() {
  const items = collectFeatures();
  const state = { activePillar: 'all', selectedIndex: 0, filtered: items.slice() };

  const dialog = document.createElement('dialog');
  dialog.className = 'quick-jump-dialog';
  dialog.setAttribute('aria-label', 'Jump to any feature');

  const head = document.createElement('div');
  head.className = 'quick-jump-head';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'quick-jump-input';
  input.placeholder = 'Search games, chat, study, music, apps…';
  input.setAttribute('aria-label', 'Search pages and tools');
  input.autocomplete = 'off';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'quick-jump-close';
  closeButton.textContent = 'Esc';
  closeButton.addEventListener('click', () => dialog.close());
  head.append(input, closeButton);

  const pills = document.createElement('div');
  pills.className = 'quick-jump-pills';
  const pillButtons = [];

  const list = document.createElement('div');
  list.className = 'quick-jump-list';
  list.setAttribute('role', 'listbox');

  const highlightSelection = () => {
    const nodes = list.querySelectorAll('.quick-jump-item');
    nodes.forEach((node, index) => {
      node.classList.toggle('is-selected', index === state.selectedIndex);
      if (index === state.selectedIndex) node.scrollIntoView({ block: 'nearest' });
    });
  };

  const renderResults = () => {
    const term = input.value.trim().toLowerCase();
    state.filtered = items.filter(item => {
      const pillarOk = state.activePillar === 'all' || item.pillar === state.activePillar;
      if (!pillarOk) return false;
      return !term || item.label.toLowerCase().includes(term) || item.keywords.includes(term);
    });
    state.selectedIndex = 0;
    list.replaceChildren();
    if (!state.filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'quick-jump-empty';
      empty.textContent = t('No features matched your search.');
      list.append(empty);
      return;
    }
    state.filtered.forEach((item, index) => {
      list.append(createQuickJumpItem(item, index === state.selectedIndex, () => {
        state.selectedIndex = index;
        highlightSelection();
      }));
    });
  };

  for (const [id, text] of Object.entries(PILLAR_LABELS)) {
    const pillButton = document.createElement('button');
    pillButton.type = 'button';
    pillButton.className = 'quick-jump-pill';
    pillButton.dataset.pillar = id;
    pillButton.textContent = text;
    pillButton.setAttribute('aria-pressed', String(id === 'all'));
    pillButton.addEventListener('click', () => {
      state.activePillar = id;
      for (const button of pillButtons) button.setAttribute('aria-pressed', String(button.dataset.pillar === id));
      renderResults();
      input.focus();
    });
    pillButtons.push(pillButton);
    pills.append(pillButton);
  }

  const foot = document.createElement('div');
  foot.className = 'quick-jump-foot';
  const actions = [
    ['Colors & Layout', () => openLookStudio()],
    ['Graphics & sound', () => openLookStudio('graphics')],
    ['Work together', toggleParty],
    ['Tools', () => setTools(true)],
    ['Focus Mode', () => setFocusMode(!focusMode)],
  ];
  for (const [label, handler] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quick-jump-action';
    button.textContent = label;
    button.addEventListener('click', () => {
      dialog.close();
      handler();
    });
    foot.append(button);
  }

  dialog.append(head, pills, list, foot);
  localizeStatic(dialog);
  document.body.append(dialog);

  input.addEventListener('input', renderResults);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && state.filtered.length) {
      event.preventDefault();
      state.selectedIndex = (state.selectedIndex + 1) % state.filtered.length;
      highlightSelection();
    } else if (event.key === 'ArrowUp' && state.filtered.length) {
      event.preventDefault();
      state.selectedIndex = (state.selectedIndex - 1 + state.filtered.length) % state.filtered.length;
      highlightSelection();
    } else if (event.key === 'Enter' && state.filtered[state.selectedIndex]) {
      event.preventDefault();
      location.href = state.filtered[state.selectedIndex].href;
    }
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  dialog.openPalette = () => {
    input.value = '';
    state.activePillar = 'all';
    for (const button of pillButtons) button.setAttribute('aria-pressed', String(button.dataset.pillar === 'all'));
    renderResults();
    dialog.showModal();
    if (!isTouchOrCompact()) {
      input.focus({ preventScroll: true });
    }
  };
  return dialog;
}

function openQuickJump() {
  if (!jumpDialog) jumpDialog = createQuickJumpDialog();
  jumpDialog.openPalette();
}

jumpButton?.addEventListener('click', openQuickJump);

document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (jumpDialog?.open) jumpDialog.close();
    else openQuickJump();
    return;
  }
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
    if (toolsOpen) {
      if (!event.defaultPrevented) setTools(false, true);
    } else if (current.sidebar && (!wide.matches || !layoutUsesDockedRail(siteLayout))) {
      closeSections();
    } else if (focusMode) {
      setFocusMode(false);
    }
  }
});

sidebar?.addEventListener('click', event => {
  const link = event.target.closest('a');
  const overlay = !wide.matches || !layoutUsesDockedRail(siteLayout);
  if (link && overlay && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    closeSections(false);
  }
});

/* Smooth page-transition progress bar when navigating between internal pages */
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
  let dest;
  try { dest = new URL(link.href, location.href); } catch { return; }
  if (dest.origin !== location.origin) return;
  if (dest.pathname === location.pathname && dest.search === location.search) return;
  root.classList.add('is-navigating');
});

wide.addEventListener('change', renderWorkspaceNavigation);
window.addEventListener('pageshow', () => {
  toolsOpen = false;
  root.classList.remove('is-navigating');
  preferences = readJson(NAV_KEY, preferences);
  siteLayout = readLayout();
  focusMode = readBool(FOCUS_KEY, false);
  Object.assign(customLook, loadCustomLook());
  applyCustomLook(customLook, false);
  renderWorkspaceNavigation();
});

function wireTopNavCategoryFilters() {
  const nav = document.querySelector('.site-navigation');
  if (!nav) return;
  const filterButtons = [...nav.querySelectorAll('.top-nav-filter[data-nav-category]')];
  const groups = [...nav.querySelectorAll('.top-nav-group[data-pillar]')];
  if (!filterButtons.length || !groups.length) return;

  const setCategory = category => {
    nav.dataset.activeCategory = category;
    for (const button of filterButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.navCategory === category));
    }
    for (const group of groups) {
      group.hidden = category !== 'all' && group.dataset.pillar !== category;
    }
  };

  for (const button of filterButtons) {
    button.addEventListener('click', () => setCategory(button.dataset.navCategory || 'learn'));
  }
}

function clampOpenPopover(panel) {
  if (!panel) return;
  panel.style.transform = '';
  panel.style.maxWidth = `${Math.max(200, window.innerWidth - 24)}px`;
  const rect = panel.getBoundingClientRect();
  const pad = 12;
  let shiftX = 0;
  if (rect.left < pad) shiftX = Math.ceil(pad - rect.left);
  else if (rect.right > window.innerWidth - pad) shiftX = Math.floor(window.innerWidth - pad - rect.right);
  if (shiftX !== 0) panel.style.transform = `translateX(${shiftX}px)`;
  const availableHeight = Math.max(180, Math.floor(window.innerHeight - Math.max(pad, rect.top) - 16));
  panel.style.maxHeight = `${availableHeight}px`;
}

function wireViewportSafeDropdowns() {
  const detailsList = [...document.querySelectorAll('details.preferences, details.site-section-menu')];
  if (!detailsList.length) return;
  const panelFor = (details) => details.querySelector('.preferences-panel, .site-section-links');

  for (const details of detailsList) {
    details.addEventListener('toggle', () => {
      const panel = panelFor(details);
      if (!panel) return;
      if (details.open) {
        requestAnimationFrame(() => clampOpenPopover(panel));
      } else {
        panel.style.transform = '';
        panel.style.maxWidth = '';
        panel.style.maxHeight = '';
      }
    });
  }

  window.addEventListener('resize', () => {
    for (const details of detailsList) {
      if (details.open) clampOpenPopover(panelFor(details));
    }
  }, { passive: true });
}

wireTopNavCategoryFilters();
wireViewportSafeDropdowns();

root.setAttribute('data-workspace-ready', '');
applyCustomLook(customLook, false);
renderWorkspaceNavigation();
mountHomeStages();
for (const button of [sections, topbar, focus, jumpButton, lookButton, partyButton, graphicsButton]) {
  if (button) button.hidden = false;
}
if (!document.documentElement.hasAttribute('data-vercel') && partyButton) partyButton.hidden = true;
if (root.dataset.experience === 'home') import('./clubhouse-scene.js').catch(() => {});
