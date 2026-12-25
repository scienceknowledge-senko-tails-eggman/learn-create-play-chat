/*
 * Home Pillar — Town Square
 * What it does: The community hub at the top of the homepage. Tabs for Votes (governance.js),
 * Ideas people support, the community Roadmap, volunteer Stewards, Realities (community-run
 * copies of the site), and how to Run your own copy.
 * Branch: main (Home pillar)
 * Connects to: /api/square, community/town_square.py, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { t } from './i18n.js';

const TAB_NAMES = ['votes', 'ideas', 'roadmap', 'stewards', 'realities', 'run-your-own'];

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function safeLink(raw, allowedHost) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (allowedHost && parsed.hostname !== allowedHost) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function supporterCount(count) {
  return `👍 ${count}`;
}

function outsideLink(text, href) {
  const link = makeElement('a', text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function mountTownSquare(root) {
  const tabs = new Map([...root.querySelectorAll('[data-square-tab]')].map((tab) => [tab.dataset.squareTab, tab]));
  const panels = new Map([...root.querySelectorAll('[data-square-panel]')].map((panel) => [panel.dataset.squarePanel, panel]));
  let square = null;
  let sessionReady = false;
  let message = '';
  // Unsent idea text survives a redraw, for example after an error.
  const ideaDraft = { title: '', body: '' };

  async function ensureSession() {
    if (sessionReady) return;
    await request('/api/session', {});
    sessionReady = true;
  }

  function selectTab(name, { focus = false } = {}) {
    for (const [tabName, tab] of tabs) {
      const selected = tabName === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels.get(tabName).hidden = !selected;
      if (selected && focus) tab.focus();
    }
    if (name !== 'votes' && name !== 'run-your-own' && !square) loadSquare().catch(() => {});
  }

  for (const [name, tab] of tabs) {
    tab.addEventListener('click', () => {
      selectTab(name);
      history.replaceState(null, '', `#${name}`);
    });
    // Arrow keys, Home, and End move between tabs, like other tab lists.
    tab.addEventListener('keydown', (event) => {
      const index = TAB_NAMES.indexOf(name);
      const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TAB_NAMES.length - 1 };
      // On narrow screens the tabs wrap. Follow the visible column with up and down.
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const first = tabs.get(TAB_NAMES[0]);
        const columns = TAB_NAMES.findIndex(key => tabs.get(key).offsetTop !== first.offsetTop);
        if (columns < 1) return;
        moves.ArrowUp = index - columns;
        moves.ArrowDown = index + columns;
      }
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      const next = TAB_NAMES[(moves[event.key] + TAB_NAMES.length) % TAB_NAMES.length];
      selectTab(next, { focus: true });
      history.replaceState(null, '', `#${next}`);
    });
  }

  function tabFromHash() {
    const name = location.hash.slice(1);
    return TAB_NAMES.includes(name) ? name : null;
  }

  async function loadSquare() {
    try {
      square = await request('/api/square');
      message = '';
    } catch (error) {
      message = t(error?.message || 'The Town Square is unavailable right now.');
    }
    renderAll();
  }

  async function act(path, payload) {
    try {
      await ensureSession();
      await request(path, payload);
      await loadSquare();
      return true;
    } catch (error) {
      message = t(error?.message || 'That did not work. Try again.');
      renderAll();
      return false;
    }
  }

  function statusLine() {
    const line = makeElement('p', message, 'governance-status');
    line.setAttribute('role', 'status');
    return line;
  }

  function signInNote(text) {
    const note = makeElement('p', undefined, 'town-square-note');
    const link = makeElement('a', t('Sign in with GitHub'));
    link.href = './account.html';
    note.append(link, ` ${text}`);
    return note;
  }

  function renderIdeas(panel) {
    panel.replaceChildren(makeElement('h2', t('Ideas')));
    panel.append(makeElement('p', `${t('Share an idea and support the ones you like. An idea with')} ${square?.supportsToPropose ?? 5} ${t('supporters becomes a vote automatically.')}`));
    panel.append(statusLine());
    if (!square) return;

    if (square.me?.github) {
      const form = makeElement('form', undefined, 'town-square-form');
      const titleLabel = makeElement('label', t('Idea'));
      const titleInput = makeElement('input');
      titleInput.maxLength = 120;
      titleInput.required = true;
      titleInput.value = ideaDraft.title;
      titleInput.addEventListener('input', () => { ideaDraft.title = titleInput.value; });
      titleLabel.append(titleInput);
      const bodyLabel = makeElement('label', t('Why it helps'));
      const bodyInput = makeElement('textarea');
      bodyInput.maxLength = 1000;
      bodyInput.rows = 2;
      bodyInput.required = true;
      bodyInput.value = ideaDraft.body;
      bodyInput.addEventListener('input', () => { ideaDraft.body = bodyInput.value; });
      bodyLabel.append(bodyInput);
      const sendButton = makeElement('button', t('Share idea'), 'primary');
      sendButton.type = 'submit';
      form.append(titleLabel, bodyLabel, sendButton);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        act('/api/square/ideas', { title: titleInput.value, body: bodyInput.value }).then((saved) => {
          if (!saved) return;
          ideaDraft.title = '';
          ideaDraft.body = '';
          renderAll();
        }).catch(() => {});
      });
      panel.append(form);
    } else {
      panel.append(signInNote(t('to share and support ideas. One GitHub account, one voice.')));
    }

    const list = makeElement('ul', undefined, 'town-square-list');
    for (const idea of square.ideas || []) {
      const item = makeElement('li', undefined, 'town-square-card');
      const title = makeElement('h3', idea.title);
      title.dir = 'auto';
      const body = makeElement('p', idea.body);
      body.dir = 'auto';
      const meta = makeElement('p', `${idea.authorLabel} · ${supporterCount(idea.supports)}`, 'town-square-meta');
      item.append(title, body, meta);
      const actions = makeElement('div', undefined, 'tool-actions');
      if (idea.proposalId) {
        const voteLink = makeElement('a', t('Now a vote: go to Votes'), 'tool-button');
        voteLink.href = '#votes';
        voteLink.addEventListener('click', () => selectTab('votes'));
        actions.append(voteLink);
      } else if (square.me?.github) {
        const supportButton = makeElement('button', idea.mySupport ? `✓ ${t('Supported')}` : t('Support'), 'tool-button');
        supportButton.type = 'button';
        supportButton.setAttribute('aria-pressed', String(idea.mySupport));
        supportButton.addEventListener('click', () => {
          act('/api/square/ideas/support', { idea: idea.id, support: !idea.mySupport }).catch(() => {});
        });
        actions.append(supportButton);
      }
      if (idea.removable) {
        const removeButton = makeElement('button', t('Remove'), 'tool-button');
        removeButton.type = 'button';
        removeButton.addEventListener('click', () => {
          act('/api/square/ideas/remove', { idea: idea.id }).catch(() => {});
        });
        actions.append(removeButton);
      }
      item.append(actions);
      list.append(item);
    }
    if (!square.ideas?.length) list.append(makeElement('li', t('No ideas yet. Be the first.'), 'town-square-meta'));
    panel.append(list);
  }

  function renderRoadmap(panel) {
    panel.replaceChildren(makeElement('h2', t('Roadmap')));
    panel.append(makeElement('p', t('Built only from votes and ideas. Nobody plans it alone.')));
    panel.append(statusLine());
    if (!square) return;
    const columns = [
      ['now', t('Now'), t('Approved and being applied')],
      ['next', t('Next'), t('Open votes, most supported first')],
      ['later', t('Later'), t('Top ideas that are not votes yet')],
      ['done', t('Done'), t('Approved and live')],
    ];
    const grid = makeElement('div', undefined, 'town-square-roadmap');
    for (const [key, label, hint] of columns) {
      const column = makeElement('section', undefined, 'town-square-column');
      column.append(makeElement('h3', label), makeElement('p', hint, 'town-square-meta'));
      const list = makeElement('ul');
      for (const entry of square.roadmap?.[key] || []) {
        const item = makeElement('li');
        const link = safeLink(entry.url, 'github.com');
        item.append(link ? outsideLink(entry.title, link) : makeElement('span', entry.title));
        const counts = key === 'later'
          ? supporterCount(entry.supports)
          : `+${entry.approvals} / -${entry.rejections}`;
        item.append(makeElement('small', ` ${counts}`));
        list.append(item);
      }
      if (!list.children.length) list.append(makeElement('li', t('Nothing here yet.'), 'town-square-meta'));
      column.append(list);
      grid.append(column);
    }
    panel.append(grid);
  }

  function moderatorApproval({ handle, approved, approvals, needed, mine, canApprove }) {
    const state = approved ? t('Approved steward') : `${t('Steward waiting for approval')}: ${approvals}/${needed}`;
    const parts = [makeElement('p', state, 'town-square-meta')];
    if (canApprove) {
      const button = makeElement('button', mine ? t('Take back my approval') : t('Approve as steward'), 'tool-button');
      button.type = 'button';
      button.setAttribute('aria-label', `${button.textContent}: @${handle}`);
      button.addEventListener('click', () => {
        act('/api/square/stewards/approve', { handle, approve: !mine }).catch(() => {});
      });
      parts.push(button);
    }
    return parts;
  }

  function renderStewards(panel) {
    panel.replaceChildren(makeElement('h2', t('Stewards')));
    panel.append(makeElement('p', t('Stewards are volunteers who answer reports, check accessibility and security, review changes, and welcome people. Anyone signed in with GitHub can become one, and can stop any time. Moderators can remove other people’s posts, and moderation and security stewards can put a vote on hold for 24 hours, so the site owner or 10 people must approve them first.')));
    panel.append(statusLine());
    if (!square) return;

    const list = makeElement('ul', undefined, 'town-square-list');
    for (const steward of square.stewards || []) {
      const item = makeElement('li', undefined, 'town-square-card');
      item.append(makeElement('h3', steward.label));
      item.append(makeElement('p', steward.roles.map((role) => t(role)).join(' · '), 'town-square-meta'));
      if (steward.note) {
        const note = makeElement('p', steward.note);
        note.dir = 'auto';
        item.append(note);
      }
      if (steward.moderator) item.append(...moderatorApproval(steward.moderator));
      list.append(item);
    }
    if (!square.stewards?.length) list.append(makeElement('li', t('No stewards yet. You could be the first.'), 'town-square-meta'));
    panel.append(list);

    if (!square.me?.github) {
      panel.append(signInNote(t('to become a steward.')));
      return;
    }
    const form = makeElement('form', undefined, 'town-square-form');
    const roleSet = makeElement('fieldset');
    roleSet.append(makeElement('legend', t('I can help with')));
    const mine = new Set(square.me.roles || []);
    for (const [role, description] of Object.entries(square.roles || {})) {
      const label = makeElement('label', undefined, 'town-square-check');
      const box = makeElement('input');
      box.type = 'checkbox';
      box.value = role;
      box.checked = mine.has(role);
      label.append(box, ` ${t(role)}: ${t(description)}`);
      roleSet.append(label);
    }
    const noteLabel = makeElement('label', t('When you are around, or anything else (optional)'));
    const noteInput = makeElement('input');
    noteInput.maxLength = 200;
    noteInput.value = square.me.note || '';
    noteLabel.append(noteInput);
    const saveButton = makeElement('button', mine.size ? t('Update my steward roles') : t('Become a steward'), 'primary');
    saveButton.type = 'submit';
    form.append(roleSet, noteLabel, saveButton);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const roles = [...roleSet.querySelectorAll('input:checked')].map((box) => box.value);
      act('/api/square/stewards', { roles, note: noteInput.value }).catch(() => {});
    });
    panel.append(form);
    if (mine.size) {
      const leaveButton = makeElement('button', t('Stop being a steward'), 'tool-button');
      leaveButton.type = 'button';
      leaveButton.addEventListener('click', () => {
        act('/api/square/stewards/leave', {}).catch(() => {});
      });
      panel.append(leaveButton);
    }
  }

  function renderRealities(panel) {
    panel.replaceChildren(makeElement('h2', t('Realities')));
    panel.append(makeElement('p', t('Other versions of this site, run by community members on their own free accounts. Each one can look and work completely differently. Visit one, then come back any time from its own Realities tab.')));
    panel.append(statusLine());
    if (!square) return;
    const list = makeElement('ul', undefined, 'town-square-list');
    for (const reality of square.realities || []) {
      const site = safeLink(reality.url);
      const code = safeLink(reality.repository, 'github.com');
      if (!site || !code) continue;
      const item = makeElement('li', undefined, 'town-square-card');
      const here = new URL(site).origin === location.origin;
      item.append(makeElement('h3', here ? `${reality.name} (${t('you are here')})` : reality.name));
      if (reality.summary) item.append(makeElement('p', reality.summary));
      if (reality.host) item.append(makeElement('p', `${t('Runs on')} ${reality.host}`, 'town-square-meta'));
      const actions = makeElement('div', undefined, 'tool-actions');
      if (!here) {
        const visit = makeElement('a', `${t('Visit')} ${reality.name} →`, 'primary');
        visit.href = site;
        visit.rel = 'noopener';
        actions.append(visit);
      }
      actions.append(outsideLink(t('See its code'), code));
      item.append(actions);
      list.append(item);
    }
    panel.append(list);
    const addNote = makeElement('p', undefined, 'town-square-note');
    const runLink = makeElement('a', t('Run your own copy'));
    runLink.href = '#run-your-own';
    runLink.addEventListener('click', () => selectTab('run-your-own'));
    addNote.append(runLink, ` ${t('and add it to the list with a pull request. The community votes on it like any other change.')}`);
    panel.append(addNote);
  }

  function renderAll() {
    renderIdeas(panels.get('ideas'));
    renderRoadmap(panels.get('roadmap'));
    renderStewards(panels.get('stewards'));
    renderRealities(panels.get('realities'));
  }

  renderAll();
  selectTab(tabFromHash() || 'votes');
  globalThis.addEventListener('hashchange', () => {
    const name = tabFromHash();
    if (name) selectTab(name);
    if (location.hash === '#town-square' || name) root.scrollIntoView({ block: 'start' });
  });
}

for (const root of document.querySelectorAll('[data-town-square-root]')) {
  mountTownSquare(root);
}
