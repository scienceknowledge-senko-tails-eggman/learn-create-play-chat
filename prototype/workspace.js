export {};

const root = document.documentElement;
const sidebar = document.getElementById('workspace-sidebar');
const header = document.getElementById('workspace-header');
const sections = document.getElementById('workspace-sections');
const topbar = document.getElementById('workspace-topbar');
const focus = document.getElementById('workspace-focus');
const shade = document.getElementById('workspace-shade');
const wide = matchMedia('(min-width: 1180px)');
const key = 'lcpc:workspace-navigation';
const defaults = { wide: { sidebar:true, header:true }, narrow: { sidebar:false, header:false } };
let preferences = {};
let current;

try { preferences = JSON.parse(localStorage.getItem(key)) || {}; }
catch { /* Navigation still works without storage. */ }

function device() {
  return wide.matches ? 'wide' : 'narrow';
}

function renderWorkspaceNavigation() {
  const state = { ...defaults[device()], ...preferences[device()] };
  current = { sidebar:state.sidebar === true, header:state.header === true };
  const focused = !current.sidebar && !current.header;
  root.toggleAttribute('data-workspace-sidebar', current.sidebar);
  root.toggleAttribute('data-workspace-header', current.header);
  sidebar.hidden = !current.sidebar;
  header.hidden = !current.header;
  shade.hidden = wide.matches || !current.sidebar;
  for (const surface of document.querySelectorAll('main, .site-header, .site-footer, [data-activity-launch]')) {
    surface.inert = !shade.hidden;
  }
  sections.setAttribute('aria-expanded', String(current.sidebar));
  topbar.setAttribute('aria-expanded', String(current.header));
  focus.setAttribute('aria-pressed', String(focused));
}

function update(changes) {
  preferences[device()] = { ...preferences[device()], ...current, ...changes };
  try { localStorage.setItem(key, JSON.stringify(preferences)); }
  catch { /* The preference stays active on this page. */ }
  renderWorkspaceNavigation();
}

function closeSections() {
  update({ sidebar:false, restore:null });
  sections.focus();
}

sections.addEventListener('click', () => {
  if (current.sidebar) closeSections();
  else {
    update({ sidebar:true, restore:null });
    if (!wide.matches) sidebar.querySelector('[aria-current]')?.focus();
  }
});
topbar.addEventListener('click', () => update({ header:!current.header, restore:null }));
focus.addEventListener('click', () => {
  if (current.sidebar || current.header) {
    update({ sidebar:false, header:false, restore:current });
  } else {
    const previous = preferences[device()]?.restore || { sidebar:wide.matches, header:true };
    update({ ...previous, restore:null });
  }
});
shade.addEventListener('click', closeSections);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && current.sidebar && !wide.matches && !document.querySelector('dialog[open]')) closeSections();
});
sidebar.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link && !wide.matches && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) closeSections();
});
wide.addEventListener('change', renderWorkspaceNavigation);
window.addEventListener('pageshow', () => {
  try { preferences = JSON.parse(localStorage.getItem(key)) || preferences; }
  catch { /* Preserve the last known preference. */ }
  renderWorkspaceNavigation();
});
root.setAttribute('data-workspace-ready', '');
renderWorkspaceNavigation();
for (const button of [sections, topbar, focus]) button.hidden = false;
if (root.dataset.experience === 'home') import('./clubhouse-scene.js').catch(() => {});
