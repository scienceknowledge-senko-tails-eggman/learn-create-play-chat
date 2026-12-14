export {};

const root = document.documentElement;
const sidebar = document.getElementById('workspace-sidebar');
const header = document.getElementById('workspace-header');
const sections = document.getElementById('workspace-sections');
const topbar = document.getElementById('workspace-topbar');
const focus = document.getElementById('workspace-focus');
const shade = document.getElementById('workspace-shade');
const jumpBtn = document.getElementById('workspace-jump');
const partyBtn = document.getElementById('workspace-party');
const mobileExploreBtn = document.getElementById('mobile-explore-btn');
const sidebarCloseBtn = document.getElementById('workspace-sidebar-close');
const mobileSheetParty = document.getElementById('mobile-sheet-party');
const mobileSheetTools = document.getElementById('mobile-sheet-tools');
const sidebarSearch = document.getElementById('workspace-search');
const sidebarEmpty = document.getElementById('workspace-search-empty');
const activityPanel = document.querySelector('[data-activity-launch]');

const wide = matchMedia('(min-width: 1180px)');
const key = 'lcpc:workspace-nav-v2';
const defaults = { wide: { sidebar: true, header: false }, narrow: { sidebar: false, header: false } };
let preferences = {};
let current;

try { preferences = JSON.parse(localStorage.getItem(key)) || {}; }
catch { /* Navigation still works without storage. */ }

function device() {
  return wide.matches ? 'wide' : 'narrow';
}

function syncPartyButton() {
  if (!partyBtn || !activityPanel) return;
  const open = Boolean(activityPanel.open);
  partyBtn.setAttribute('aria-expanded', String(open));
  partyBtn.classList.toggle('is-active', open);
  mobileSheetParty?.classList.toggle('is-active', open);
}

function renderWorkspaceNavigation() {
  const state = { ...defaults[device()], ...preferences[device()] };
  current = { sidebar: state.sidebar === true, header: state.header === true };
  const focused = !current.sidebar && !current.header;
  root.toggleAttribute('data-workspace-sidebar', current.sidebar);
  root.toggleAttribute('data-workspace-header', current.header);
  if (sidebar) sidebar.hidden = !current.sidebar;
  if (header) header.hidden = !current.header;
  if (shade) shade.hidden = wide.matches || !current.sidebar;
  for (const surface of document.querySelectorAll('main, .site-header, .site-footer, [data-activity-launch]')) {
    surface.inert = Boolean(shade && !shade.hidden);
  }
  sections?.setAttribute('aria-expanded', String(current.sidebar));
  mobileExploreBtn?.setAttribute('aria-expanded', String(current.sidebar));
  topbar?.setAttribute('aria-expanded', String(current.header));
  focus?.setAttribute('aria-pressed', String(focused));
  syncPartyButton();
}

function update(changes) {
  preferences[device()] = { ...preferences[device()], ...current, ...changes };
  try { localStorage.setItem(key, JSON.stringify(preferences)); }
  catch { /* The preference stays active on this page. */ }
  renderWorkspaceNavigation();
}

function closeSections(returnFocus = true) {
  update({ sidebar: false, restore: null });
  if (returnFocus) {
    const target = wide.matches ? sections : (mobileExploreBtn || sections);
    target?.focus();
  }
}

function openSections() {
  update({ sidebar: true, restore: null });
  if (!wide.matches) {
    (sidebarSearch || sidebar?.querySelector('[aria-current]') || sidebarCloseBtn)?.focus();
  }
}

function toggleParty() {
  if (!activityPanel) return;
  activityPanel.open = !activityPanel.open;
  syncPartyButton();
  if (activityPanel.open) {
    activityPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

sections?.addEventListener('click', () => {
  if (current.sidebar) closeSections();
  else openSections();
});

mobileExploreBtn?.addEventListener('click', () => {
  if (current.sidebar) closeSections();
  else openSections();
});

sidebarCloseBtn?.addEventListener('click', () => closeSections());

topbar?.addEventListener('click', () => update({ header: !current.header, restore: null }));

focus?.addEventListener('click', () => {
  if (current.sidebar || current.header) {
    update({ sidebar: false, header: false, restore: current });
  } else {
    const previous = preferences[device()]?.restore || { sidebar: wide.matches, header: false };
    update({ ...previous, restore: null });
  }
});

partyBtn?.addEventListener('click', toggleParty);

mobileSheetParty?.addEventListener('click', () => {
  closeSections(false);
  if (activityPanel) {
    activityPanel.open = true;
    syncPartyButton();
    activityPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
});

mobileSheetTools?.addEventListener('click', () => {
  update({ sidebar: false, header: true, restore: null });
  header?.querySelector('select, button, summary')?.focus();
});

activityPanel?.addEventListener('toggle', syncPartyButton);
shade?.addEventListener('click', () => closeSections());

/* Live sidebar filter */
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
    visibleCount += pillarVisible;
  }
  if (sidebarEmpty) sidebarEmpty.hidden = visibleCount > 0;
}

sidebarSearch?.addEventListener('input', () => filterSidebar(sidebarSearch.value));

/* Quick-Jump Command Palette (Cmd/Ctrl+K) */
const PILLAR_LABELS = {
  all: 'All',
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
      current: link.getAttribute('aria-current') === 'page',
    });
  }
  return items;
}

function createQuickJumpItem(item, selected, onHover) {
  const a = document.createElement('a');
  a.className = 'quick-jump-item';
  a.href = item.href;
  a.dataset.pillar = item.pillar;
  if (selected) a.classList.add('is-selected');
  if (item.current) a.setAttribute('aria-current', 'page');

  const dot = document.createElement('span');
  dot.className = 'quick-jump-dot';
  dot.setAttribute('aria-hidden', 'true');

  const title = document.createElement('span');
  title.className = 'quick-jump-title';
  title.textContent = item.label;

  const tag = document.createElement('span');
  tag.className = 'quick-jump-tag';
  tag.textContent = PILLAR_LABELS[item.pillar] || item.pillar;

  a.append(dot, title, tag);
  a.addEventListener('mouseenter', onHover);
  return a;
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
  input.placeholder = 'Jump to games, studio, chat, languages, books, downloads…';
  input.setAttribute('aria-label', 'Search all features');
  input.autocomplete = 'off';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'quick-jump-close';
  closeBtn.textContent = 'Esc';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(input, closeBtn);

  const pills = document.createElement('div');
  pills.className = 'quick-jump-pills';
  const pillButtons = [];

  const list = document.createElement('div');
  list.className = 'quick-jump-list';
  list.setAttribute('role', 'listbox');

  const highlightSelection = () => {
    const nodes = list.querySelectorAll('.quick-jump-item');
    nodes.forEach((node, idx) => {
      node.classList.toggle('is-selected', idx === state.selectedIndex);
      if (idx === state.selectedIndex) node.scrollIntoView({ block: 'nearest' });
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
      empty.textContent = 'No features matched your search.';
      list.append(empty);
      return;
    }
    state.filtered.forEach((item, idx) => {
      list.append(createQuickJumpItem(item, idx === state.selectedIndex, () => {
        state.selectedIndex = idx;
        highlightSelection();
      }));
    });
  };

  for (const [id, text] of Object.entries(PILLAR_LABELS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quick-jump-pill';
    btn.dataset.pillar = id;
    btn.textContent = text;
    btn.setAttribute('aria-pressed', String(id === 'all'));
    btn.addEventListener('click', () => {
      state.activePillar = id;
      for (const p of pillButtons) p.setAttribute('aria-pressed', String(p.dataset.pillar === id));
      renderResults();
      input.focus();
    });
    pillButtons.push(btn);
    pills.append(btn);
  }

  const foot = document.createElement('div');
  foot.className = 'quick-jump-foot';
  const actions = [
    ...(activityPanel ? [['Work together', toggleParty]] : []),
    ['Themes & Tools', () => update({ header: !current.header, restore: null })],
    ['Toggle Focus mode', () => focus?.click()],
  ];
  for (const [label, handler] of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quick-jump-action';
    btn.textContent = label;
    btn.addEventListener('click', () => {
      dialog.close();
      handler();
    });
    foot.append(btn);
  }

  dialog.append(head, pills, list, foot);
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
    for (const p of pillButtons) p.setAttribute('aria-pressed', String(p.dataset.pillar === 'all'));
    renderResults();
    dialog.showModal();
    input.focus();
  };
  return dialog;
}

function openQuickJump() {
  if (!jumpDialog) jumpDialog = createQuickJumpDialog();
  jumpDialog.openPalette();
}

jumpBtn?.addEventListener('click', openQuickJump);

document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (jumpDialog?.open) jumpDialog.close();
    else openQuickJump();
    return;
  }
  if (event.key === 'Escape' && current.sidebar && !wide.matches && !document.querySelector('dialog[open]')) {
    closeSections();
  }
});

sidebar?.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link && !wide.matches && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    closeSections(false);
  }
});

wide.addEventListener('change', renderWorkspaceNavigation);
window.addEventListener('pageshow', () => {
  try { preferences = JSON.parse(localStorage.getItem(key)) || preferences; }
  catch { /* Preserve the last known preference. */ }
  renderWorkspaceNavigation();
});

root.setAttribute('data-workspace-ready', '');
renderWorkspaceNavigation();
for (const button of [sections, topbar, focus, jumpBtn, partyBtn]) {
  if (button) button.hidden = false;
}
if (!activityPanel && partyBtn) partyBtn.hidden = true;
if (root.dataset.experience === 'home') import('./clubhouse-scene.js').catch(() => {});
