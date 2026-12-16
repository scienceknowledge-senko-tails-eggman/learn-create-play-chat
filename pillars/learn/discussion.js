/*
 * Learn Pillar — Lesson discussion
 * What it does: Shows and posts comments under lessons and uploads.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./library.js, ./uploads.js, ./api.js
 */
import { request } from './api.js';
import { appLanguage, t } from './i18n.js';

export function createDiscussion(root, getSession) {
  const heading = root.querySelector('h3');
  const form = root.querySelector('form');
  const list = root.querySelector('ol');
  const input = form.elements.body;
  const submit = form.querySelector('button');
  const more = root.querySelector('[data-more-comments]');
  const refresh = root.querySelector('[data-refresh-comments]');
  const status = root.querySelector('[role="status"]');
  const empty = root.querySelector('[data-empty-comments]');
  const date = new Intl.DateTimeFormat(appLanguage, { dateStyle: 'medium', timeStyle: 'short' });
  let target = null;
  let version = 0;
  let loadVersion = 0;
  let before = null;
  let posting = false;
  let session;
  const ready = getSession || (() => {
    session ??= request('/api/session', {}).catch((error) => {
      session = null;
      throw error;
    });
    return session;
  });

  const announce = (message = '') => { status.textContent = t(message); };

  function card(comment) {
    const item = document.createElement('li');
    const meta = document.createElement('div');
    meta.className = 'comment-meta';
    const author = document.createElement('strong');
    author.textContent = comment.name;
    author.dir = 'auto';
    const time = document.createElement('time');
    time.dateTime = new Date(comment.created).toISOString();
    time.textContent = date.format(comment.created);
    meta.append(author, time);
    const body = document.createElement('p');
    body.dir = 'auto';
    body.textContent = comment.body;
    item.append(meta, body);
    if (comment.removable) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'tool-button';
      remove.textContent = t('Remove comment');
      remove.addEventListener('click', async () => {
        if (!target || !confirm(t('Remove this comment?'))) return;
        const active = version;
        remove.disabled = true;
        try {
          await request('/api/comments/remove', { ...target, comment: comment.id });
          if (version === active) {
            item.remove();
            empty.hidden = list.childElementCount > 0;
            announce('Comment removed.');
            heading.focus();
          }
        } catch (error) {
          if (version === active) announce(error.message);
        } finally {
          remove.disabled = false;
        }
      });
      item.append(remove);
    }
    return item;
  }

  function render(data, append = false) {
    if (!append) list.replaceChildren();
    list.append(...data.comments.map(card));
    before = data.nextBefore;
    more.hidden = before === null;
    empty.hidden = list.childElementCount > 0;
  }

  async function load(append = false) {
    if (!target) return;
    const active = ++loadVersion;
    const params = new URLSearchParams(target);
    if (append) params.set('before', before);
    list.setAttribute('aria-busy', 'true');
    try {
      await ready();
      const data = await request('/api/comments?' + params);
      if (active === loadVersion) render(data, append);
    } catch (error) {
      if (active === loadVersion) announce(error.message);
    } finally {
      if (active === loadVersion) list.removeAttribute('aria-busy');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!target || posting || !body) return;
    const active = version;
    const params = { ...target, body };
    posting = submit.disabled = true;
    announce('');
    try {
      await ready();
      const data = await request('/api/comments/add', params);
      if (active === version) {
        ++loadVersion;
        list.removeAttribute('aria-busy');
        render(data);
        input.value = '';
        announce('Comment added.');
      }
    } catch (error) {
      if (active === version) announce(error.message);
    } finally {
      posting = submit.disabled = false;
    }
  });
  refresh.addEventListener('click', () => { announce(); return load(); });
  more.addEventListener('click', async () => {
    more.disabled = true;
    try { await load(true); } finally { more.disabled = false; }
  });

  return (value) => {
    if (value && target && JSON.stringify(value) === JSON.stringify(target)) return;
    target = value;
    ++version;
    ++loadVersion;
    root.hidden = !target;
    list.replaceChildren();
    list.removeAttribute('aria-busy');
    input.value = '';
    empty.hidden = more.hidden = true;
    announce();
    if (target) {
      const active = version;
      load().catch(error => {
        if (active === version) announce(error.message);
      });
    }
  };
}
