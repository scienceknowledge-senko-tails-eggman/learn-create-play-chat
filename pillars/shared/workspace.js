/*
 * Shared Workspace Shell & Look Studio
 * What it does: Runs the top bar, the menu, the list of things to open,
 * Focus Mode, and the Look Studio dialog (Colors, Wallpaper, Skin & Layout).
 * Branch: main (used by every page)
 * Connects to: ./space.js, ./custom-look.js, ./theme.js, and every HTML page.
 */
import { buildGraphicsPanel } from './graphics-panel.js';
import { localizeStatic, t } from './i18n.js';
import { inSpace } from './pane.js';
import { FOCUS_CHANGED, openAddress, PICK_THING } from './space.js';
import { revealPanel } from './scroll-panel.js';
import {
  applyCustomLook,
  buildCustomColorBuilder,
  buildSkinMotionPanel,
  buildWallpaperPanel,
  loadCustomLook,
  LOOK_KEY,
  WALLPAPER_IMAGE_KEY,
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

const SITE_LAYOUTS = [
  { id: 'sanctuary', name: 'Simple', desc: 'Clean top bar.' },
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
let focusMode = !inSpace && readBool(FOCUS_KEY, false);
let customLook = loadCustomLook();
// Tools is temporary. Reopening a page should never cover its content.
let toolsOpen = false;
let current = { sidebar: false, header: false };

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
    sidebar: !focusMode && !inSpace && state.sidebar === true,
    header: !focusMode && toolsOpen,
  };
  const sidebarIsOverlay = !wide.matches || !layoutUsesDockedRail(siteLayout);

  root.toggleAttribute('data-workspace-sidebar', current.sidebar);
  root.toggleAttribute('data-workspace-header', current.header);
  if (sidebar) sidebar.hidden = !current.sidebar;
  if (header) header.hidden = !current.header;
  if (shade) shade.hidden = !sidebarIsOverlay || !current.sidebar;

  for (const surface of document.querySelectorAll('main, .site-header, .space-panes, .usage-meter, .site-footer, [data-activity-launch]')) {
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
  window.dispatchEvent(new CustomEvent(FOCUS_CHANGED, { detail: focusMode }));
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
}

const isTouchOrCompact = () => !wide.matches || window.matchMedia('(pointer: coarse)').matches;

function closeSections(returnFocus = true) {
  if (document.activeElement === sidebarSearch) sidebarSearch?.blur();
  update({ sidebar: false });
  // The Menu button itself is inside the closed Tools panel.
  if (returnFocus) topbar?.focus({ preventScroll: true });
}

function openSections() {
  if (focusMode) setFocusMode(false);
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
  if (!activityPanel || root.hasAttribute('data-space-open')) {
    openAddress('community.html#work-together');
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

/* Live menu filter */
function filterSidebar(query) {
  if (!sidebar) return;
  const term = query.trim().toLowerCase();
  let visibleCount = 0;
  for (const link of sidebar.querySelectorAll('[data-thing]')) {
    const words = `${link.dataset.label || link.textContent} ${link.dataset.keywords}`.toLowerCase();
    const matches = !term || words.includes(term);
    link.classList.toggle('is-search-hidden', !matches);
    if (matches && !link.hidden) visibleCount += 1;
  }
  if (sidebarEmpty) sidebarEmpty.hidden = visibleCount > 0;
}

sidebarSearch?.addEventListener('input', () => filterSidebar(sidebarSearch.value));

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
// The same groups as in pillars/things.json. One thing can be in several groups.
const TAG_LABELS = {
  all: 'All',
  calm: 'Calm',
  quick: 'Quick',
  people: 'With people',
  make: 'Make things',
  world: 'Real world',
};

let jumpDialog = null;

function collectFeatures() {
  if (!sidebar) return [];
  return [...sidebar.querySelectorAll('[data-thing]')].map(link => ({
    label: link.dataset.label || link.textContent.trim(),
    address: link.dataset.thing,
    href: link.getAttribute('href'),
    pillar: link.dataset.pillar,
    tags: link.dataset.tags.split(' '),
    keywords: link.dataset.keywords.toLowerCase(),
    icon: link.querySelector('.place-icon'),
    ownWindow: link.hasAttribute('data-own-window'),
  }));
}

function createQuickJumpItem(item, selected, { onHover, onOpen }) {
  const row = document.createElement('div');
  row.className = 'quick-jump-row';
  const link = document.createElement('a');
  link.className = 'quick-jump-item';
  link.href = item.href;
  link.dataset.pillar = item.pillar;
  if (selected) link.classList.add('is-selected');
  const title = document.createElement('span');
  title.className = 'quick-jump-title';
  title.textContent = item.label;
  if (item.icon) link.append(item.icon.cloneNode(true));
  link.append(title);
  link.addEventListener('mouseenter', onHover);
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The page behind the dialog must not open the same link a second time.
    event.stopPropagation();
    onOpen(item, false);
  });
  row.append(link);
  if (item.ownWindow) return row;
  const besideButton = document.createElement('button');
  besideButton.type = 'button';
  besideButton.className = 'quick-jump-beside';
  besideButton.textContent = t('Side by side');
  besideButton.setAttribute('aria-label', t('Open {thing} side by side', { thing: item.label }));
  besideButton.addEventListener('click', () => onOpen(item, true));
  row.append(besideButton);
  return row;
}

function createQuickJumpDialog() {
  const items = collectFeatures();
  // `beside` is true when people asked for a second thing next to the first one.
  const state = { tag: 'all', selectedIndex: 0, filtered: items.slice(), beside: false };

  const dialog = document.createElement('dialog');
  dialog.className = 'quick-jump-dialog';
  dialog.setAttribute('aria-label', 'Open something');

  const title = document.createElement('h2');
  title.className = 'quick-jump-heading';

  const head = document.createElement('div');
  head.className = 'quick-jump-head';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'quick-jump-input';
  input.placeholder = 'Search pages and tools…';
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

  const highlightSelection = () => {
    const nodes = list.querySelectorAll('.quick-jump-item');
    nodes.forEach((node, index) => {
      node.classList.toggle('is-selected', index === state.selectedIndex);
      if (index === state.selectedIndex) node.scrollIntoView({ block: 'nearest' });
    });
  };

  const openItem = (item, beside) => {
    dialog.close();
    openAddress(item.address, { beside: beside || state.beside });
  };

  const renderResults = () => {
    const term = input.value.trim().toLowerCase();
    state.filtered = items.filter(item => {
      if (state.tag !== 'all' && !item.tags.includes(state.tag)) return false;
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
      const onHover = () => {
        state.selectedIndex = index;
        highlightSelection();
      };
      list.append(createQuickJumpItem(item, index === state.selectedIndex, { onHover, onOpen: openItem }));
    });
  };

  for (const [id, text] of Object.entries(TAG_LABELS)) {
    const pillButton = document.createElement('button');
    pillButton.type = 'button';
    pillButton.className = 'quick-jump-pill';
    pillButton.dataset.tag = id;
    pillButton.textContent = text;
    pillButton.setAttribute('aria-pressed', String(id === 'all'));
    pillButton.addEventListener('click', () => {
      state.tag = id;
      for (const button of pillButtons) button.setAttribute('aria-pressed', String(button.dataset.tag === id));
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

  dialog.append(title, head, pills, list, foot);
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
      openItem(state.filtered[state.selectedIndex], false);
    }
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  dialog.openPalette = beside => {
    input.value = '';
    state.tag = 'all';
    state.beside = beside;
    title.textContent = t(beside ? 'Choose the second thing' : 'Open something');
    list.classList.toggle('is-choosing-second', beside);
    for (const button of pillButtons) button.setAttribute('aria-pressed', String(button.dataset.tag === 'all'));
    renderResults();
    dialog.showModal();
    if (!isTouchOrCompact()) {
      input.focus({ preventScroll: true });
    }
  };
  return dialog;
}

function openQuickJump(beside = false) {
  if (!jumpDialog) jumpDialog = createQuickJumpDialog();
  jumpDialog.openPalette(beside);
}

jumpButton?.addEventListener('click', () => openQuickJump());
window.addEventListener(PICK_THING, event => openQuickJump(Boolean(event.detail?.beside)));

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
  // The space may still open the link as its own thing. Then this page stays.
  setTimeout(() => { if (!event.defaultPrevented) root.classList.add('is-navigating'); });
});

// Another open thing changed the wallpaper, the skin or the motion.
window.addEventListener('storage', event => {
  if (event.key !== LOOK_KEY && event.key !== WALLPAPER_IMAGE_KEY) return;
  Object.assign(customLook, loadCustomLook());
  applyCustomLook(customLook, false);
});
wide.addEventListener('change', renderWorkspaceNavigation);
window.addEventListener('pageshow', () => {
  toolsOpen = false;
  root.classList.remove('is-navigating');
  preferences = readJson(NAV_KEY, preferences);
  siteLayout = readLayout();
  focusMode = !inSpace && readBool(FOCUS_KEY, false);
  Object.assign(customLook, loadCustomLook());
  applyCustomLook(customLook, false);
  renderWorkspaceNavigation();
});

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

wireViewportSafeDropdowns();

root.setAttribute('data-workspace-ready', '');
applyCustomLook(customLook, false);
renderWorkspaceNavigation();
for (const button of [sections, topbar, focus, jumpButton, lookButton, partyButton, graphicsButton]) {
  if (button) button.hidden = false;
}
if (!document.documentElement.hasAttribute('data-vercel') && partyButton) partyButton.hidden = true;
if (root.dataset.experience === 'island') import('./clubhouse-scene.js').catch(() => {});
