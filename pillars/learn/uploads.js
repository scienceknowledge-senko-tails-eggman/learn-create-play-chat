/*
 * Learn Pillar — Languages and Religion tabs
 * What it does: Switches between the two tabs and sends old community library links to Explore or Create.
 * Branch: pillar/learn (merges to main)
 * Connects to: uploads.html, ./sessions.html, ../create/media.html
 */
const panels = {
  languages: document.getElementById('languages-tab-panel'),
  religion: document.getElementById('religion-tab-panel'),
};
const buttons = [...document.querySelectorAll('[data-library-tab]')];

function selectTab(name) {
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
  for (const button of buttons) button.setAttribute('aria-selected', String(button.dataset.libraryTab === name));
}

function followHash() {
  const hash = location.hash;
  // “Skip to content” only moves the keyboard. It must not change the tab.
  if (hash === '#main') return;
  if (hash.startsWith('#entry=')) location.replace('./sessions.html' + hash);
  else if (hash.startsWith('#edit=')) location.replace('./media.html' + hash);
  else if (hash === '#new') location.replace('./media.html');
  else selectTab(hash === '#religion' || hash.startsWith('#tradition-') ? 'religion' : 'languages');
}

for (const button of buttons) button.addEventListener('click', () => { location.hash = button.dataset.libraryTab; });
window.addEventListener('hashchange', followHash);
selectTab('languages');
followHash();
