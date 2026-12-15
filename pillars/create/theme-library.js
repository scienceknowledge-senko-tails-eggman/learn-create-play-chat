/*
 * Create Pillar — Community Theme Library
 * What it does: Lets people browse, preview, create, and share custom
 * color themes across the whole site.
 * Branch: pillar/create (merges to main)
 * Connects to: /api/themes, ./theme.js, ./theme-library-session.js
 */

import { request } from './api.js';
import { t } from './i18n.js';
import { applyPersonalTheme, editLibraryTheme, paintTheme, validTheme } from './theme.js';
import { themeLibrarySession } from './theme-library-session.js';

const byId = id => document.getElementById(id);
const gallery = byId('public-themes');
const mine = byId('my-themes');
const status = byId('theme-library-status');
const search = byId('theme-search');
const results = byId('theme-results');
const next = byId('next-themes');
const previous = byId('previous-themes');
const preview = byId('library-preview');
const copyButton = byId('copy-library-theme');
const copyStatus = byId('theme-copy-status');
const pageSize = 12;
const labels = { private: 'Private', invite: 'Invite only', public: 'Public' };
const create = (tag, content, classes) => {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (classes) node.className = classes;
  return node;
};
let collection = 'gallery';
let start = 0;
let query = '';
let listVersion = 0;
let linkVersion = 0;
let previewed;
let previewLink;
let previewSource;
const copyIds = new WeakMap();

function action(label, handle, style = 'tool-button') {
  const button = create('button', t(label), style);
  button.type = 'button';
  button.addEventListener('click', handle);
  return button;
}

function notice(message) { status.textContent = t(message); }

function sample(theme) {
  const sample = create('div', '', 'site-theme-preview');
  sample.setAttribute('aria-hidden', 'true');
  sample.append(create('span', t('Preview')), create('b', t('Accent color')));
  paintTheme(sample, theme);
  return sample;
}

function showPreview(theme, link, source) {
  previewed = theme;
  previewLink = link;
  previewSource = source;
  copyButton.hidden = !source;
  copyStatus.textContent = '';
  byId('preview-theme-name').textContent = theme.name;
  byId('preview-theme-sample').replaceChildren(sample(theme));
  if (!preview.open) preview.showModal();
}

function apply(theme) {
  applyPersonalTheme(theme);
  if (preview.open) preview.close();
  notice('Personal theme applied.');
}

byId('apply-library-theme').addEventListener('click', () => {
  if (previewed) apply(previewed);
});
copyButton.addEventListener('click', () => {
  if (previewSource) return saveCopy(previewSource, copyButton, message => { copyStatus.textContent = t(message); });
});
preview.addEventListener('close', () => {
  if (previewLink && location.hash.slice(1) === previewLink) {
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(null, '', url);
  }
  previewed = previewLink = previewSource = null;
});

async function saveCopy(source, button, report) {
  if (button.disabled) return;
  button.disabled = true;
  if (!copyIds.has(source)) copyIds.set(source, crypto.randomUUID());
  try {
    await themeLibrarySession();
    await request('/api/themes/copy', { id: copyIds.get(source), ...source });
    if (preview.open) preview.close();
    await chooseTab('mine');
    notice('A private copy was saved to My themes.');
  } catch (error) {
    report(error.message);
  } finally {
    button.disabled = false;
  }
}

function shareControls(entry) {
  const controls = create('div');
  if (entry.visibility === 'private') return controls;
  const isInvite = entry.visibility === 'invite';
  const url = new URL(location.pathname, location.origin);
  url.hash = new URLSearchParams(isInvite ? { invite: entry.invite } : { theme: entry.id }).toString();
  const link = create('input', '', 'library-theme-share-input library-link');
  link.readOnly = true;
  link.type = 'url';
  link.value = url.href;
  link.setAttribute('aria-label', t(isInvite ? 'Theme invite link' : 'Public theme link'));
  controls.append(link, action(isInvite ? 'Copy invite' : 'Copy public link', async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      notice('Theme link copied.');
    } catch {
      link.focus();
      link.select();
      notice('The theme link is selected. Copy it to share.');
    }
  }));
  return controls;
}

function card(entry, owner) {
  const theme = validTheme(entry.theme);
  if (theme?.id !== 'custom') return null;
  const item = create('article', '', 'tool-card library-theme-card');
  const name = create('h2', theme.name);
  name.dir = 'auto';
  const actions = create('div', '', 'tool-actions');
  const source = owner ? null : { sourceId: entry.id };
  actions.append(action('Preview', () => showPreview(theme, null, source)), action('Apply to me', () => apply(theme)));
  item.append(name, sample(theme), actions);
  if (!owner) {
    actions.append(action('Save a copy', event => saveCopy(source, event.currentTarget, notice)));
    return item;
  }

  actions.append(action('Edit library theme', () => editLibraryTheme(entry)));
  const visibility = create('select');
  for (const [mode, label] of Object.entries(labels)) visibility.add(new Option(t(label), mode, false, mode === entry.visibility));
  const label = create('label', t('Theme visibility'));
  label.append(visibility);
  const linkPanel = create('div', '', 'tool-actions');
  const manage = create('div', '', 'tool-actions');
  const status = create('p', '', 'library-theme-status');
  status.setAttribute('role', 'status');
  let busy = false;

  const renderActions = () => {
    visibility.value = entry.visibility;
    linkPanel.replaceChildren(shareControls(entry));
    renew.hidden = entry.visibility !== 'invite';
  };

  async function changeVisibility(renewLink) {
    if (busy) return;
    busy = true;
    const selected = visibility.value;
    for (const control of [visibility, save, renew, remove]) control.disabled = true;
    status.textContent = '';
    try {
      entry = await request('/api/themes/visibility', { id: entry.id, visibility: renewLink ? 'invite' : selected, renew: renewLink });
      renderActions();
      status.textContent = t(renewLink ? 'New invite created.' : 'Theme visibility updated.');
    } catch (error) {
      status.textContent = t(error.message);
    } finally {
      busy = false;
      for (const control of [visibility, save, renew, remove]) control.disabled = false;
    }
  }

  const save = action('Save visibility', () => changeVisibility(false));
  const renew = action('Renew invite', () => changeVisibility(true));
  const remove = action('Delete library theme', async () => {
    if (busy || !window.confirm(t('Delete this theme from your library?'))) return;
    busy = true;
    for (const control of [visibility, save, renew, remove]) control.disabled = true;
    try {
      await request('/api/themes/delete', { id: entry.id });
      if (collection === 'mine') {
        if (results.childElementCount === 1) start = Math.max(0, start - pageSize);
        await list();
        if (collection === 'mine') notice('Library theme deleted.');
      }
    } catch (error) {
      status.textContent = t(error.message);
      busy = false;
      for (const control of [visibility, save, renew, remove]) control.disabled = false;
    }
  });
  manage.append(save, renew, remove);
  renderActions();
  item.append(label, manage, linkPanel, status);
  return item;
}

async function list() {
  const version = ++listVersion;
  const owner = collection === 'mine';
  gallery.setAttribute('aria-pressed', String(!owner));
  mine.setAttribute('aria-pressed', String(owner));
  search.hidden = owner;
  byId('my-themes-note').hidden = !owner;
  previous.hidden = next.hidden = true;
  results.replaceChildren();
  results.setAttribute('aria-busy', 'true');
  notice('Loading themes…');
  const params = new URLSearchParams({ offset: start });
  if (!owner && query) params.set('q', query);
  try {
    if (owner) await themeLibrarySession();
    const batch = await request('/api/themes/' + collection + '?' + params);
    if (version !== listVersion) return;
    results.replaceChildren(...batch.themes.map(entry => card(entry, owner)).filter(Boolean));
    previous.hidden = start === 0;
    next.hidden = !batch.hasMore;
    notice(batch.themes.length ? '' : owner ? 'You haven’t saved a theme here yet.' : 'No public themes found.');
  } catch (error) {
    if (version === listVersion) notice(error.message);
  } finally {
    if (version === listVersion) results.setAttribute('aria-busy', 'false');
  }
}

function chooseTab(tab) {
  collection = tab;
  start = 0;
  const url = new URL(location.href);
  url.hash = tab === 'mine' ? 'mine' : '';
  history.replaceState(null, '', url);
  return list();
}

async function openLink() {
  const version = ++linkVersion;
  const hash = location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const invite = params.get('invite');
  const publicId = params.get('theme');
  if (!invite && !publicId) return;
  try {
    const record = invite ? await request('/api/themes/invite', { invite }) :
      await request('/api/themes/public?' + new URLSearchParams({ id: publicId }));
    if (version !== linkVersion || location.hash.slice(1) !== hash) return;
    const theme = validTheme(record.theme);
    if (!theme) throw new Error('This theme is unavailable.');
    showPreview(theme, hash, invite ? { invite } : { sourceId: publicId });
  } catch (error) {
    if (version === linkVersion && location.hash.slice(1) === hash) notice(error.message);
  }
}

gallery.addEventListener('click', () => chooseTab('gallery'));
mine.addEventListener('click', () => chooseTab('mine'));
byId('new-theme').addEventListener('click', () => editLibraryTheme());
search.addEventListener('submit', event => {
  event.preventDefault();
  query = byId('theme-query').value.trim();
  start = 0;
  return list();
});
next.addEventListener('click', () => { start += pageSize; return list(); });
previous.addEventListener('click', () => { start = Math.max(0, start - pageSize); return list(); });
document.addEventListener('lcpc:library-saved', () => chooseTab('mine'));
window.addEventListener('hashchange', openLink);
window.addEventListener('lcpc-sync', () => { if (collection === 'mine' && navigator.onLine) return list(); });
for (const control of [gallery, mine, byId('new-theme'), search.querySelector('button')]) control.disabled = false;
if (location.hash === '#mine') collection = 'mine';
list().then(openLink).catch(error => notice(error.message));
