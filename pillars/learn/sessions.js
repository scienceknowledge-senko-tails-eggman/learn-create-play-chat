/*
 * Learn Pillar — Live Study Sessions & Quiz Rounds
 * What it does: Runs shared learning rooms, timed quiz rounds, score
 * updates, and live participant sync.
 * Branch: pillar/learn (merges to main)
 * Connects to: /api/learning/*, ./learning-round.js, ./api.js
 */

import { t } from './i18n.js';
import { request } from './api.js';
import { submitSessionAction } from './learning-round.js';

const onVercel = document.documentElement.hasAttribute('data-vercel');
const themes = onVercel ? await import('./theme.js') : null;

const byId = (id) => document.getElementById(id);
const notice = byId('session-status');
const home = byId('session-home');
const view = byId('session-view');
const createForm = byId('create-session');
const sessionTheme = byId('session-theme');
const roundContent = byId('round-content');
const stateUrl = '/api/learning/';
const secondFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
let current = null;
let revision = 0;
let routeVersion = 0;
let working = false;

function textNode(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function modeName(mode) {
  return mode === 'competitive' ? t('Competitive') : t('Casual');
}

function sessionLabel(session) {
  const difficulty = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  return modeName(session.mode) + ' · ' + t(difficulty[session.level] || 'Easy');
}

function title(session) {
  return session.capacity === 1 ? t('Solo session') : t('{n}-person session', { n: session.capacity });
}

function announce(text, error = false) {
  notice.textContent = t(text);
  notice.classList.toggle('session-error', error);
}

function modeRules(session) {
  if (session.mode === 'casual') return t('Work at your own pace. You’ll see feedback after each answer.');
  return session.speed
    ? t('Correct answers rank first. Time spent on correct answers breaks ties.')
    : t('Correct answers determine rank. Equal scores share a rank.');
}

function renderPlayers(session) {
  byId('players-count').textContent = t('{n} of {total} places filled', { n: session.players.length, total: session.capacity });
  const list = byId('players');
  const signature = JSON.stringify([session.started, session.players]);
  if (list.dataset.signature === signature) return;
  list.dataset.signature = signature;
  list.replaceChildren(...session.players.map((player) => {
    const item = textNode('li', player.name + (player.you ? ' ' + t('(you)') : ''));
    const labels = [player.host ? t('Host') : '', session.started ? t('{n}/{total} answered', { n: player.answered, total: session.total }) : ''];
    item.append(textNode('small', labels.filter(Boolean).join(' · ')));
    return item;
  }));
}

function renderLeaderboard(session) {
  const panel = byId('leaderboard');
  panel.hidden = session.mode !== 'competitive' || !session.started;
  if (panel.hidden) return;
  byId('score-time').hidden = !session.speed;
  byId('leaderboard-title').textContent = session.finished ? t('Final leaderboard') : t('Live leaderboard');
  const body = byId('score-rows');
  const signature = JSON.stringify(session.leaderboard);
  if (body.dataset.signature === signature) return;
  body.dataset.signature = signature;
  body.replaceChildren(...session.leaderboard.map((player) => {
    const row = textNode('tr');
    row.append(textNode('td', player.rank), textNode('td', player.name + (player.you ? ' ' + t('(you)') : '')),
      textNode('td', player.correct + ' / ' + session.total));
    if (session.speed) row.append(textNode('td', t('{n} s', { n: secondFormat.format(player.time / 1000) })));
    return row;
  }));
}

function runRoundAction(action, body, button) {
  return perform(action, body, button, true);
}

function openQuestion(position, label) {
  const button = textNode('button', label, 'primary');
  button.type = 'button';
  button.addEventListener('click', () => runRoundAction('question', { position }, button));
  return button;
}

function renderQuestion(session) {
  const { question, position } = session;
  const questionForm = textNode('form', undefined, 'round-question');
  const group = textNode('fieldset');
  group.append(textNode('legend', t(question.prompt)));
  for (const [index, choice] of question.choices.entries()) {
    const option = textNode('label');
    const radio = textNode('input');
    radio.type = 'radio';
    radio.name = 'answer';
    radio.value = String(index);
    radio.required = true;
    option.append(radio, textNode('span', t(choice)));
    group.append(option);
  }
  const submit = textNode('button', t('Check answer'), 'primary');
  submit.type = 'submit';
  questionForm.append(textNode('p', t(question.subject), 'session-note'), group, submit);
  questionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    runRoundAction('answer', { position, choice: Number(new FormData(questionForm).get('answer')) }, submit).catch(error => announce(error.message, true));
  });
  roundContent.append(questionForm);
}

function renderRound(session, focus) {
  const { position, total, game } = session;
  byId('round-count').textContent = t('{n} of {total} answered', { n: position, total });
  const signature = [game, position, Boolean(session.question)].join(':');
  if (roundContent.dataset.signature === signature) return;
  roundContent.dataset.signature = signature;
  roundContent.replaceChildren();

  if (session.question) {
    byId('round-title').textContent = t('Question {n}', { n: position + 1 });
    renderQuestion(session);
  } else {
    byId('round-title').textContent = position === total ? t('You finished') : position ? t('Answer feedback') : t('Ready when you are');
    if (session.feedback) {
      const feedback = textNode('p', undefined, 'round-feedback');
      feedback.append(textNode('strong', session.feedback.correct ? t('Correct') : t('Here’s the explanation')),
        document.createTextNode(t(session.feedback.text)));
      roundContent.append(feedback);
    }
    if (position < total) {
      if (!position) roundContent.append(textNode('p', t('Open the first question when you’re ready.'), 'session-note'));
      roundContent.append(openQuestion(position, position ? t('Next question') : t('Open first question')));
    } else {
      const link = textNode('a', t('Return to your sessions'), 'session-secondary');
      link.href = '#';
      roundContent.append(link);
    }
  }

  if (focus) byId('round-title').focus();
}

function renderSession(session, focus = false) {
  const previous = current;
  current = session;
  view.dataset.mode = session.mode;
  if (themes) {
    sessionTheme.hidden = session.capacity <= 1;
    themes.updateRoomTheme('learning', session.capacity > 1 ? session.game : null,
      session.theme, session.host ? publishSessionTheme : null);
  }
  home.hidden = true;
  view.hidden = false;
  byId('session-mode').textContent = sessionLabel(session);
  byId('session-title').textContent = title(session);
  byId('session-rule').textContent = modeRules(session);
  byId('session-lobby').hidden = session.started;
  byId('session-round').hidden = !session.started;
  byId('start-session').hidden = !session.host;
  byId('delete-session').hidden = !session.host;
  byId('lobby-speed-label').hidden = !session.host || session.mode !== 'competitive';
  byId('lobby-speed').checked = session.speed;
  byId('lobby-info').textContent = session.host
    ? session.capacity > 1 ? t('Share the invite, then start when your group is ready.') : t('Start when you’re ready.')
    : t('The host will start the session when the group is ready.');
  const invitePanel = byId('invite-panel');
  invitePanel.hidden = !session.invite;
  if (session.invite) {
    const link = new URL('./sessions.html', location.href);
    link.hash = 'join=' + session.invite;
    const input = byId('session-link');
    if (input.value !== link.href) input.value = link.href;
  }
  if (!focus && previous?.game === session.game && !previous.started && session.started) {
    announce('The host started the session.');
  }
  if (session.started) renderRound(session, focus);
  else if (focus) byId('session-title').focus({ preventScroll: true });
  renderPlayers(session);
  renderLeaderboard(session);
}

async function perform(action, fields, control, focus = false) {
  if (working) {
    if (action === 'theme') throw new Error('Session update in progress');
    return;
  }
  working = true;
  revision += 1;
  const activeRoute = routeVersion;
  control.disabled = true;
  announce('');
  try {
    const fieldsWithGame = current ? { game: current.game, ...fields } : fields;
    const result = await submitSessionAction(action,
      () => request(stateUrl + action, fieldsWithGame),
      () => activeRoute === routeVersion);
    if (activeRoute !== routeVersion) return;
    if (action === 'create') {
      history.replaceState(null, '', '#session=' + result.game);
    }
    renderSession(result, focus || action === 'create');
  } catch (error) {
    if (activeRoute === routeVersion) {
      if (action === 'speed' && current) byId('lobby-speed').checked = current.speed;
      announce(error.message, true);
    }
    if (action === 'theme') throw error;
  } finally {
    control.disabled = false;
    working = false;
  }
}

function publishSessionTheme(theme) {
  return perform('theme', { theme }, sessionTheme);
}

const deleteDialog = byId('delete-dialog');
let pendingDelete;

function askToDelete(session, control) {
  if (working) return;
  pendingDelete = { game: session.game ?? session.id, control, route: routeVersion };
  byId('delete-name').textContent = sessionLabel(session) + ' · ' + title(session);
  deleteDialog.returnValue = 'cancel';
  deleteDialog.showModal();
}

byId('delete-session').addEventListener('click', event => {
  if (current?.host) askToDelete(current, event.currentTarget);
});

async function returnToSessions(message) {
  history.replaceState(null, '', location.pathname + location.search);
  byId('saved-sessions').replaceChildren();
  await openRoute(true);
  if (!current && !location.hash && !notice.textContent) announce(message);
}

deleteDialog.addEventListener('close', async () => {
  const choice = pendingDelete;
  pendingDelete = null;
  if (deleteDialog.returnValue !== 'delete' || choice?.route !== routeVersion || working) return;
  working = true;
  revision++;
  choice.control.disabled = true;
  try {
    await request(stateUrl + 'delete', { game: choice.game });
    if (choice.route === routeVersion) await returnToSessions('Session deleted.');
  } catch (error) {
    if (choice.route !== routeVersion) return;
    if (error.status === 404) await returnToSessions(error.message);
    else announce(error.message, true);
  } finally {
    working = false;
    choice.control.disabled = false;
  }
});

async function loadHome() {
  const active = routeVersion;
  const { sessions } = await request(stateUrl + 'sessions');
  const params = new URLSearchParams(location.hash.slice(1));
  if (active !== routeVersion || current || params.has('session') || params.has('join')) return;
  byId('saved-empty').hidden = sessions.length > 0;
  byId('saved-sessions').replaceChildren(...sessions.map((session) => {
    const link = textNode('a', sessionLabel(session) + ' · ' + title(session) +
      (session.capacity > 1 ? ' · ' + session.host : '') + (session.started ? '' : ' · ' + t('Lobby')));
    link.href = '#session=' + session.id;
    const item = textNode('li');
    item.append(link);
    if (session.owned) {
      const remove = textNode('button', t('Delete session'), 'session-secondary delete-session');
      remove.type = 'button';
      remove.setAttribute('aria-label', t('Delete session') + ' · ' + link.textContent);
      remove.addEventListener('click', () => askToDelete(session, remove));
      item.append(remove);
    }
    return item;
  }));
}

async function openRoute(moveFocus) {
  const active = ++routeVersion;
  if (deleteDialog.open) deleteDialog.close('cancel');
  current = null;
  themes?.updateRoomTheme('learning', null);
  roundContent.dataset.signature = '';
  announce('');
  const params = new URLSearchParams(location.hash.slice(1));
  try {
    let result;
    if (params.has('join')) {
      const invite = params.get('join');
      result = await request(stateUrl + 'join', { invite });
      if (active === routeVersion) history.replaceState(null, '', '#session=' + result.game);
    } else if (params.has('session')) {
      result = await request(stateUrl + 'state?game=' + encodeURIComponent(params.get('session')));
    }
    if (active !== routeVersion) return;
    if (result) renderSession(result, moveFocus);
    else {
      view.hidden = true;
      home.hidden = false;
      if (moveFocus) byId('home-title').focus({ preventScroll: true });
      await loadHome();
    }
  } catch (error) {
    if (active === routeVersion) {
      history.replaceState(null, '', location.pathname);
      view.hidden = true;
      home.hidden = false;
      announce(error.message, true);
      await loadHome().catch(() => {});
    }
  }
}

let lastSessionSignature = '';
let idleSessionPolls = 0;

async function poll() {
  const active = routeVersion;
  const snapshot = revision;
  let changed = false;
  try {
    if (current && !working && (!current.finished || (themes && current.capacity > 1)) && (!onVercel || !document.hidden)) {
      const result = await request(stateUrl + 'state?game=' + encodeURIComponent(current.game));
      if (active === routeVersion && snapshot === revision && !working) {
        const nextSignature = JSON.stringify(result);
        changed = nextSignature !== lastSessionSignature;
        lastSessionSignature = nextSignature;
        idleSessionPolls = changed ? 0 : Math.min(idleSessionPolls + 1, 3);
        renderSession(result);
      }
    }
  } catch (error) {
    if (active === routeVersion && snapshot === revision) {
      if (error.status === 404) await returnToSessions(error.message);
      else announce(error.message, true);
    }
  } finally {
    const delay = onVercel ? (changed ? 3000 : Math.min(10000, 4000 + idleSessionPolls * 2000)) : 1000;
    setTimeout(poll, delay);
  }
}

createForm.addEventListener('change', () => {
  byId('create-speed-label').hidden = new FormData(createForm).get('mode') !== 'competitive';
});
createForm.addEventListener('submit', (event) => {
  event.preventDefault();
  perform('create', {
    mode: new FormData(createForm).get('mode'), capacity: Number(byId('session-size').value),
    speed: byId('create-speed').checked, level: byId('session-level').value,
  }, byId('create-submit')).catch(error => announce(error.message, true));
});
byId('lobby-speed').addEventListener('change', (event) => {
  perform('speed', { speed: event.target.checked }, event.target).catch(error => announce(error.message, true));
});
byId('start-session').addEventListener('click', (event) => perform('start', {}, event.target, true));
sessionTheme.addEventListener('click', () => themes?.openThemes('learning'));

byId('copy-link').addEventListener('click', async () => {
  const input = byId('session-link');
  try {
    await navigator.clipboard.writeText(input.value);
    announce('Invite link copied.');
  } catch {
    input.select();
    announce('The invite link is selected. Copy it to share.');
  }
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('sessions-main').focus();
});

const sessionsTabButtons = [...document.querySelectorAll('[data-sessions-tab]')];
const subjectsTabPanel = byId('subjects-tab-panel');
const sessionsTabPanel = byId('sessions-tab-panel');
let sessionsInitialized = false;

async function initialize() {
  if (sessionsInitialized) return;
  sessionsInitialized = true;
  try {
    await request('/api/session', {});
    byId('create-submit').disabled = false;
    window.addEventListener('hashchange', () => openRoute(true));
    await openRoute(false);
    poll().catch(error => announce(error.message, true));
  } catch (error) {
    sessionsInitialized = false;
    announce(error.message, true);
  }
}

function selectLearnTab(tabId) {
  const activeTab = tabId === 'sessions' ? 'sessions' : 'subjects';
  if (subjectsTabPanel) subjectsTabPanel.hidden = activeTab !== 'subjects';
  if (sessionsTabPanel) sessionsTabPanel.hidden = activeTab !== 'sessions';
  for (const button of sessionsTabButtons) {
    button.setAttribute('aria-selected', String(button.dataset.sessionsTab === activeTab));
  }
  if (activeTab === 'sessions') void initialize();
}

function syncTabFromHash() {
  const hash = location.hash;
  if (hash.startsWith('#session=') || hash.startsWith('#join=') || hash === '#sessions') {
    selectLearnTab('sessions');
  } else if (hash.startsWith('#lesson-') || hash === '#subjects') {
    selectLearnTab('subjects');
  }
}

for (const button of sessionsTabButtons) {
  button.addEventListener('click', () => {
    selectLearnTab(button.dataset.sessionsTab);
    if (button.dataset.sessionsTab === 'sessions' && (location.hash.startsWith('#lesson-') || location.hash === '#subjects')) {
      history.replaceState(null, '', '#sessions');
    } else if (button.dataset.sessionsTab === 'subjects' && location.hash === '#sessions') {
      history.replaceState(null, '', '#subjects');
    }
  });
}

window.addEventListener('hashchange', syncTabFromHash);
syncTabFromHash();
if (!sessionsTabButtons.length) {
  void initialize();
}
