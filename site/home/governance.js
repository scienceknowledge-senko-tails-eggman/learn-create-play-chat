/*
 * Home — Votes, the heart of the Town Square
 * What it does: Shows one proposed site change in the middle and the others around it, lets people signed in with GitHub vote and
 * confirm after the timer, holds a discussion under each change, and shows the public history.
 * The community decides: 10 approvals, or most of 3+ voters after 7 days. The owner can only
 * pause a change for safety, with a public reason. An approved steward can put a vote on hold for 24 hours.
 * Branch: main
 * Connects to: /api/governance, /api/square/comments, ./api.js, ./i18n.js, ./vote-words.js
 */

import { request } from './api.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';
import { isByRobot, madeBy, stageOf, withoutMarks, wordsFor } from './vote-words.js';

const REFRESH_INTERVAL_MS = 120000;
// This many votes fit in the row under the main one. Open votes are always shown, even when there are more.
const VOTES_IN_ROW = 6;
// Votes that still need people come first. Everything else keeps its order, newest first.
const STATUS_ORDER = { in_progress: 1, paused: 2 };

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function safeGitHubUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed URLs.
  }
  return null;
}

function formatCountdown(seconds) {
  const clamped = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(clamped / 60);
  const secondsLeft = clamped % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secondsLeft).padStart(2, '0')}`;
}

function formatTimestamp(epochSeconds) {
  if (!epochSeconds) return '';
  const date = new Date(epochSeconds * 1000);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function kindLabel(proposal) {
  if (proposal.githubKind === 'pr' && proposal.githubNumber) {
    return `PR #${proposal.githubNumber}`;
  }
  if (proposal.kind === 'bug') return t('Bug report');
  if (proposal.kind === 'feature') return t('Feature request');
  return t('Site change');
}

function placeInLine(proposal) {
  if (proposal.githubState === 'merged') return 3;
  return proposal.confirming ? 0 : STATUS_ORDER[proposal.status] || 3;
}

// Approving waits after too many edits. Rejecting still works.
const isResting = (proposal) => proposal.canVote && !proposal.canApprove;
const restNote = () => t('This was edited too often, so approving rests until 24 hours pass without edits. You can still reject it.');

function waitingNote(opensAt) {
  const date = new Date(opensAt * 1000).toLocaleDateString(document.documentElement.lang, { dateStyle: 'long' });
  return t('Your GitHub account is new, so you can vote after {date}. This stops people from making many accounts to vote many times.', { date });
}

function progressNote(proposal) {
  if (proposal.stewardHold) {
    const date = formatTimestamp(proposal.stewardHold.until);
    return t('On hold by a steward until {date}. Votes still count and apply when the hold ends.', { date });
  }
  return isResting(proposal) ? restNote() : proposal.syncNote || stageOf(proposal);
}

const isOpen = (proposal) => placeInLine(proposal) < 2;

function renderVoterGroup(label, voters, chipClass) {
  const row = makeElement('div', undefined, 'voter-group');
  row.append(makeElement('span', `${label} (${voters.length}):`, 'voter-group-label'));
  if (!voters.length) {
    row.append(makeElement('span', t('None yet'), 'governance-log-detail'));
    return row;
  }
  for (const voter of voters) {
    const suffix = voter.confirmed ? ' ✓' : '';
    row.append(makeElement('span', `${voter.label}${suffix}`, `voter-chip ${chipClass}`));
  }
  return row;
}

/* "titleOf" gives the title of the change. Leave it out when all lines are about the same change. */
function renderLogList(logs, titleOf) {
  const logList = makeElement('ul', undefined, 'governance-log-list');
  for (const entry of logs) {
    const logItem = makeElement('li', undefined, 'governance-log-item');
    const main = makeElement('div', undefined, 'governance-log-main');
    const changeTitle = titleOf?.(entry);
    if (changeTitle) {
      main.append(makeElement('span', changeTitle, 'governance-log-title'));
    }
    const textLine = entry.detail || `${entry.actor}: ${entry.event}`;
    main.append(makeElement('span', textLine, 'governance-log-detail'));

    const meta = makeElement('span', undefined, 'governance-log-meta');
    meta.append(
      makeElement('span', `+${entry.approvals} / -${entry.rejections}`),
      makeElement('span', formatTimestamp(entry.created)),
    );
    logItem.append(main, meta);
    logList.append(logItem);
  }
  return logList;
}

function mountGovernance(root) {
  let activeFilter = 'all';
  let latestData = null;
  let sessionReady = false;
  let busyId = null;
  let finalizePending = false;
  let ownerToolsAreOpen = false;
  let stewardToolsAreOpen = false;
  const openDetailsIds = new Set();
  const openOriginalIds = new Set();
  const openCommentIds = new Set();
  // Comments and unsent drafts survive the regular refresh, which redraws every card.
  const commentCache = new Map();
  const commentDrafts = new Map();
  const pauseDrafts = new Map();
  const countdownNodes = new Map();
  // The vote in the middle. It starts with one that still needs this person's vote.
  let mainId = null;

  const rules = makeElement('details', undefined, 'vote-rules');
  const summary = makeElement('summary', t('How voting works'));
  const heading = makeElement('h2', t('Votes'));
  heading.id = 'governance-heading';
  heading.hidden = Boolean(root.closest('#town-square'));
  rules.append(summary, makeElement('p', t('Each GitHub account gets one vote. Ten approvals pass a change and ten rejections stop it. After seven days, a majority decides if at least three people voted. Ties stay open.')),
    makeElement('p', t('Your GitHub account must be at least 30 days old to vote. When a change is edited too often, approving it rests for 24 hours. An approved moderation or security steward can put a vote on hold for 24 hours, with a public reason.')));

  const proposeLink = makeElement('a', t('Suggest a change'), 'tool-button');
  proposeLink.href = './feedback.html';
  const signInLink = makeElement('a', t('Sign in with GitHub to vote'), 'primary');
  signInLink.href = './account.html';
  signInLink.hidden = true;

  const body = makeElement('div', undefined, 'governance-body');
  const toolbar = makeElement('div', undefined, 'governance-toolbar');
  const filter = makeElement('select');
  filter.setAttribute('aria-label', t('Filter votes'));
  const statusLine = makeElement('p', t('Loading votes…'), 'governance-status');
  statusLine.setAttribute('role', 'status');
  const listWrap = makeElement('div', undefined, 'vote-stage');
  const picker = makeElement('div', undefined, 'vote-picker');
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', t('All votes'));
  const position = makeElement('span', undefined, 'vote-position');
  position.setAttribute('role', 'status');
  const stepper = makeElement('div', undefined, 'vote-stepper');
  stepper.append(makeStepButton(-1), position, makeStepButton(1));
  const historyWrap = makeElement('div', undefined, 'governance-history');
  historyWrap.hidden = true;

  const filterDefinitions = [
    ['all', t('All votes')],
    ['in_progress', t('Open')],
    ['approved', t('Approved')],
    ['denied', t('Not approved')],
    ['paused', t('Paused for safety')],
    ['history', t('Past Votes & History')],
  ];
  for (const [key, label] of filterDefinitions) {
    filter.append(new Option(label, key));
  }
  filter.addEventListener('change', () => {
    activeFilter = filter.value;
    renderProposals();
  });

  const refreshButton = makeElement('button', t('Refresh'), 'tool-button');
  refreshButton.type = 'button';
  // Refresh asks the site to check GitHub again now, so new PRs and merges show up.
  refreshButton.addEventListener('click', () => {
    loadGovernance({ fresh: true }).catch(() => {});
  });
  toolbar.append(filter, refreshButton, signInLink);
  const bottom = makeElement('div', undefined, 'vote-bottom');
  bottom.append(rules, proposeLink);
  body.append(toolbar, statusLine, listWrap, stepper, picker, historyWrap);
  root.replaceChildren(heading, body, bottom);

  async function ensureSession() {
    if (sessionReady) return;
    await request('/api/session', {});
    sessionReady = true;
  }

  /* Drawing the votes again clears the line under the toolbar, so a problem is written after that. */
  function redrawWith(problem) {
    renderProposals();
    if (problem) statusLine.textContent = problem;
  }

  /* Says why a vote was refused, in the person's own language. */
  function explainRefusal(error, proposalId) {
    // The line under the toolbar already says when this person can vote.
    if (latestData?.votingOpensAt) return '';
    const proposal = latestData?.proposals.find((item) => item.id === proposalId);
    if (error?.status === 409 && proposal && isResting(proposal)) return restNote();
    return t(error?.message || 'Could not record your vote right now.');
  }

  async function handleVote(proposal, desiredVote) {
    if (busyId) return;
    busyId = proposal.id;
    renderProposals();
    let problem = '';
    try {
      await ensureSession();
      const nextVote = desiredVote === 'confirm'
        ? 'confirm'
        : (proposal.myVote === desiredVote ? 'clear' : desiredVote);
      const result = await request('/api/governance/vote', {
        proposalId: proposal.id,
        vote: nextVote,
      });
      if (result?.proposal && latestData) {
        latestData.proposals = latestData.proposals.map((item) =>
          item.id === result.proposal.id ? result.proposal : item);
      }
      loadGovernance().catch(() => {});
    } catch (error) {
      await loadGovernance();
      problem = explainRefusal(error, proposal.id);
    } finally {
      busyId = null;
      redrawWith(problem);
    }
  }

  function handleOwnerBackup(proposal, decision) {
    return sendPause(proposal, '/api/governance/owner', { decision }, decision === 'paused');
  }

  /* Sends an owner or steward decision. Pausing always needs a public reason. */
  async function sendPause(proposal, path, choice, needsReason) {
    if (busyId) return;
    const reason = (pauseDrafts.get(proposal.id) || '').trim();
    if (needsReason && !reason) {
      statusLine.textContent = t('Write a public reason before pausing a change.');
      return;
    }
    busyId = proposal.id;
    renderProposals();
    let problem = '';
    try {
      await ensureSession();
      const result = await request(path, { proposalId: proposal.id, reason, ...choice });
      pauseDrafts.delete(proposal.id);
      if (result?.proposal && latestData) {
        latestData.proposals = latestData.proposals.map((item) =>
          item.id === result.proposal.id ? result.proposal : item);
      }
    } catch (error) {
      problem = t(error?.message || 'Could not update the owner backup controls.');
    } finally {
      busyId = null;
      redrawWith(problem);
    }
  }

  async function loadComments(proposalId) {
    try {
      const result = await request(`/api/square/comments?proposal=${encodeURIComponent(proposalId)}`);
      commentCache.set(proposalId, result.comments || []);
    } catch (error) {
      commentCache.set(proposalId, { error: t(error?.message || 'Comments are unavailable right now.') });
    }
    renderProposals();
  }

  async function sendComment(proposalId, path, payload) {
    let problem = '';
    try {
      await ensureSession();
      const result = await request(path, payload);
      commentCache.set(proposalId, result.comments || []);
      if (path === '/api/square/comments') commentDrafts.delete(proposalId);
    } catch (error) {
      problem = t(error?.message || 'Could not save your comment.');
    }
    redrawWith(problem);
  }

  function renderComments(proposal) {
    const cached = commentCache.get(proposal.id);
    const details = makeElement('details', undefined, 'proposal-comments');
    details.open = openCommentIds.has(proposal.id);
    const count = Array.isArray(cached) ? ` (${cached.length})` : '';
    details.append(makeElement('summary', `${t('Discuss this change')}${count}`));
    details.addEventListener('toggle', () => {
      if (details.open) {
        openCommentIds.add(proposal.id);
        if (!commentCache.has(proposal.id)) loadComments(proposal.id).catch(() => {});
      } else {
        openCommentIds.delete(proposal.id);
      }
    });
    if (!details.open) return details;
    const inside = makeElement('div', undefined, 'proposal-inside');
    details.append(inside);

    if (!cached) {
      inside.append(makeElement('p', t('Loading comments…'), 'governance-log-detail'));
      return details;
    }
    if (cached.error) {
      inside.append(makeElement('p', cached.error, 'governance-log-detail'));
      return details;
    }
    const list = makeElement('ul', undefined, 'proposal-comment-list');
    for (const comment of cached) {
      const item = makeElement('li', undefined, 'proposal-comment');
      const meta = makeElement('span', `${comment.authorLabel} · ${formatTimestamp(comment.created)}`, 'governance-log-meta');
      const words = makeElement('p', comment.body);
      words.dir = 'auto';
      item.append(meta, words);
      if (comment.removable) {
        const removeButton = makeElement('button', t('Remove'), 'tool-button');
        removeButton.type = 'button';
        removeButton.addEventListener('click', () => {
          sendComment(proposal.id, '/api/square/comments/remove', { comment: comment.id }).catch(() => {});
        });
        item.append(removeButton);
      }
      list.append(item);
    }
    if (!cached.length) list.append(makeElement('li', t('No comments yet. Start the conversation.'), 'governance-log-detail'));
    inside.append(list);

    if (!latestData?.canVote) {
      const signIn = makeElement('a', t('Sign in with GitHub to join the discussion'));
      signIn.href = './account.html';
      inside.append(signIn);
      return details;
    }
    const form = makeElement('form', undefined, 'proposal-comment-form');
    const label = makeElement('label', t('Your comment'));
    const box = makeElement('textarea');
    box.maxLength = 1000;
    box.rows = 2;
    box.value = commentDrafts.get(proposal.id) || '';
    box.addEventListener('input', () => commentDrafts.set(proposal.id, box.value));
    label.append(box);
    const sendButton = makeElement('button', t('Post comment'), 'tool-button');
    sendButton.type = 'submit';
    form.append(label, sendButton);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!box.value.trim()) return;
      sendComment(proposal.id, '/api/square/comments', { proposal: proposal.id, body: box.value }).catch(() => {});
    });
    inside.append(form);
    return details;
  }

  function renderOwnerBackup(proposal) {
    const pauseBar = makeElement('div', undefined, 'proposal-owner-bar');
    if (proposal.ownerDecision === 'paused') {
      pauseBar.append(makeElement('span', t('You paused this change for safety. Lifting the pause lets the vote decide again.')));
      const liftButton = makeElement('button', t('Lift safety pause'), 'tool-button');
      liftButton.type = 'button';
      liftButton.disabled = busyId === proposal.id;
      liftButton.addEventListener('click', () => {
        handleOwnerBackup(proposal, 'clear').catch(() => {});
      });
      pauseBar.append(liftButton);
      return pauseBar;
    }
    const label = makeElement('label', t('Owner safety pause (only for safety or legal problems). Public reason:'));
    const reasonInput = makeElement('input');
    reasonInput.type = 'text';
    reasonInput.maxLength = 200;
    reasonInput.value = pauseDrafts.get(proposal.id) || '';
    reasonInput.addEventListener('input', () => pauseDrafts.set(proposal.id, reasonInput.value));
    label.append(reasonInput);
    const pauseButton = makeElement('button', t('Pause for safety'), 'tool-button');
    pauseButton.type = 'button';
    pauseButton.disabled = busyId === proposal.id;
    pauseButton.addEventListener('click', () => {
      handleOwnerBackup(proposal, 'paused').catch(() => {});
    });
    pauseBar.append(label, pauseButton);

    // Backup approval keeps the owner from being locked out while nobody else is voting.
    if (proposal.ownerDecision === 'backup') {
      pauseBar.append(makeElement('span', t('You gave a backup approval. Any community rejection cancels it.')));
      const clearButton = makeElement('button', t('Remove backup approval'), 'tool-button');
      clearButton.type = 'button';
      clearButton.disabled = busyId === proposal.id;
      clearButton.addEventListener('click', () => {
        handleOwnerBackup(proposal, 'clear').catch(() => {});
      });
      pauseBar.append(clearButton);
    } else if (!proposal.rejections) {
      const backupButton = makeElement('button', t('Backup approve (nobody has objected)'), 'tool-button');
      backupButton.type = 'button';
      backupButton.disabled = busyId === proposal.id;
      backupButton.addEventListener('click', () => {
        handleOwnerBackup(proposal, 'backup').catch(() => {});
      });
      pauseBar.append(backupButton);
    } else {
      pauseBar.append(makeElement('span', t('Someone rejected this change, so the community vote decides.')));
    }
    return pauseBar;
  }

  function renderCountdownBox(proposal) {
    const box = makeElement('div', undefined, 'proposal-countdown');
    const topRow = makeElement('div', undefined, 'proposal-countdown-row');
    const actionText = proposal.pendingOutcome === 'approved'
      ? t('Timer before applying this change:')
      : t('Timer before canceling this change:');
    const remaining = proposal.confirmUntil
      ? Math.max(0, proposal.confirmUntil - Math.floor(Date.now() / 1000))
      : proposal.secondsRemaining || 0;
    const timerBadge = makeElement('span', formatCountdown(remaining), 'proposal-countdown-timer');
    countdownNodes.set(proposal.id, { node: timerBadge, confirmUntil: proposal.confirmUntil });
    topRow.append(makeElement('strong', actionText), timerBadge);

    const hint = makeElement(
      'span',
      t('You can still change your vote or confirm it before the timer ends.'),
    );
    box.append(topRow, hint);

    if (proposal.myVote) {
      const confirmButton = makeElement(
        'button',
        proposal.myConfirmed
          ? `✓ ${t('Vote confirmed')} (${proposal.confirmedCount})`
          : `${t('Confirm my vote')} (${proposal.myVote})`,
        'tool-button',
      );
      confirmButton.type = 'button';
      confirmButton.disabled = proposal.myConfirmed || busyId === proposal.id;
      confirmButton.addEventListener('click', () => {
        handleVote(proposal, 'confirm').catch(() => {});
      });
      box.append(confirmButton);
    }
    return box;
  }

  function renderVoteButton(proposal, vote) {
    const approves = vote === 'approve';
    const chosen = proposal.myVote === vote;
    const count = approves ? proposal.approvals : proposal.rejections;
    const percent = approves ? proposal.approvalPct : proposal.rejectionPct;
    const button = makeElement('button', undefined, `vote-btn is-${vote}${chosen ? ' is-active' : ''}`);
    button.type = 'button';
    button.dataset.keepFocus = vote;
    button.setAttribute('aria-pressed', String(chosen));
    const isAllowed = approves ? proposal.canApprove : proposal.canVote;
    button.disabled = !isAllowed || !latestData?.canVote || Boolean(latestData.votingOpensAt) || busyId === proposal.id;
    const fill = makeElement('span', undefined, 'vote-btn-fill');
    fill.style.width = `${percent}%`;
    const mark = approves ? '✓' : '✕';
    button.append(
      fill,
      makeElement('span', `${chosen ? `${mark} ` : ''}${t(approves ? 'Approve' : 'Reject')}`, 'vote-btn-top'),
      makeElement('span', `${count}/${proposal.threshold} · ${percent}%`, 'vote-btn-sub'),
    );
    button.addEventListener('click', () => {
      handleVote(proposal, vote).catch(() => {});
    });
    return button;
  }

  function renderHead(proposal) {
    const head = makeElement('div', undefined, 'proposal-head');
    const badges = makeElement('div', undefined, 'proposal-badges');
    badges.append(
      makeElement('span', kindLabel(proposal), 'proposal-badge is-kind'),
      makeElement('span', t(proposal.statusLabel || proposal.status), `proposal-badge is-${proposal.status}`),
    );
    if (proposal.overrodeOwner) {
      badges.append(makeElement('span', t('Community Override'), 'proposal-badge is-override'));
    }
    head.append(badges);
    const githubUrl = safeGitHubUrl(proposal.githubUrl);
    if (githubUrl) {
      const link = makeElement('a', `${t('Follow on GitHub')} ↗`, 'proposal-link');
      link.href = githubUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      head.append(link);
    }
    return head;
  }

  function renderProgress(proposal) {
    const rollout = makeElement('div', undefined, 'proposal-rollout');
    const words = makeElement('div', undefined, 'proposal-rollout-row');
    words.append(
      makeElement('span', progressNote(proposal), 'proposal-stage'),
      makeElement('span', `${proposal.progressPct}%`, 'proposal-pct'),
    );
    const meter = makeElement('div', undefined, 'proposal-meter');
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', wordsFor(proposal).title);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', '100');
    meter.setAttribute('aria-valuenow', String(proposal.progressPct));
    const fill = makeElement('div', undefined, `proposal-meter-fill is-${proposal.status}`);
    fill.style.width = `${proposal.progressPct}%`;
    meter.append(fill);
    rollout.append(words, meter);
    return rollout;
  }

  function renderVoteLog(proposal) {
    const logs = Array.isArray(proposal.logs) ? proposal.logs : [];
    const details = makeElement('details', undefined, 'proposal-details');
    details.open = openDetailsIds.has(proposal.id);
    details.addEventListener('toggle', () => {
      if (details.open) openDetailsIds.add(proposal.id);
      else openDetailsIds.delete(proposal.id);
    });
    const voters = makeElement('div', undefined, 'proposal-voters');
    voters.append(
      renderVoterGroup(t('Approved by'), proposal.approvers || [], 'is-approve'),
      renderVoterGroup(t('Rejected by'), proposal.rejectors || [], 'is-reject'),
    );
    const note = proposal.canVote ? t('Mid-vote changes allowed until countdown ends') : t('Community vote finalized');
    const inside = makeElement('div', undefined, 'proposal-inside');
    inside.append(voters, renderLogList(logs), makeElement('p', note, 'governance-log-detail'));
    details.append(makeElement('summary', `${t('Vote log & history')} (${logs.length})`), inside);
    return details;
  }

  /* Approved moderation and security stewards can hold a vote for 24 hours when it looks abused. */
  function renderStewardTools(proposal) {
    const details = makeElement('details', undefined, 'proposal-owner');
    details.open = stewardToolsAreOpen;
    details.addEventListener('toggle', () => { stewardToolsAreOpen = details.open; });
    const bar = makeElement('div', undefined, 'proposal-owner-bar');
    const starting = !proposal.stewardHold;
    if (starting) {
      const label = makeElement('label', t('Write a public reason before pausing a change.'));
      const reasonInput = makeElement('input');
      reasonInput.type = 'text';
      reasonInput.maxLength = 200;
      reasonInput.value = pauseDrafts.get(proposal.id) || '';
      reasonInput.addEventListener('input', () => pauseDrafts.set(proposal.id, reasonInput.value));
      label.append(reasonInput);
      bar.append(label);
    }
    const holdButton = makeElement('button', starting ? t('Pause for safety') : t('Lift safety pause'), 'tool-button');
    holdButton.type = 'button';
    holdButton.disabled = busyId === proposal.id;
    holdButton.addEventListener('click', () => {
      sendPause(proposal, '/api/governance/hold', { hold: starting }, starting).catch(() => {});
    });
    bar.append(holdButton);
    details.append(makeElement('summary', t('Stewards')), bar);
    return details;
  }

  function renderOwnerTools(proposal) {
    const details = makeElement('details', undefined, 'proposal-owner');
    details.open = ownerToolsAreOpen;
    details.addEventListener('toggle', () => { ownerToolsAreOpen = details.open; });
    details.append(makeElement('summary', t('Owner tools')), renderOwnerBackup(proposal));
    return details;
  }

  /* The words from GitHub, for people who want to check the easy ones. */
  function renderOriginal(proposal) {
    const details = makeElement('details', undefined, 'proposal-details proposal-original');
    details.open = openOriginalIds.has(proposal.id);
    details.addEventListener('toggle', () => {
      if (details.open) openOriginalIds.add(proposal.id);
      else openOriginalIds.delete(proposal.id);
    });
    const inside = makeElement('div', undefined, 'proposal-inside');
    for (const words of [proposal.title, withoutMarks(proposal.summary)]) {
      const line = makeElement(words === proposal.title ? 'strong' : 'p', words);
      line.dir = 'auto';
      inside.append(line);
    }
    if (!isByRobot(proposal)) {
      inside.append(makeElement('p', t('The easy words come from the author of the change. “Follow on GitHub” shows everything.'), 'governance-log-detail'));
    }
    details.append(makeElement('summary', t('Show the original')), inside);
    return details;
  }

  /* The vote in the middle, with everything a person needs to decide. */
  function renderMainVote(proposal) {
    const card = makeElement('article', undefined, 'proposal-card is-main');
    const words = wordsFor(proposal);
    const title = makeElement('h3', words.title, 'proposal-title');
    title.dir = 'auto';
    card.append(renderHead(proposal), title, makeElement('p', madeBy(proposal.attribution), 'proposal-attribution'));
    if (words.text) {
      const text = makeElement('p', words.text, words.isEasy ? 'proposal-easy-words' : 'proposal-summary');
      text.dir = 'auto';
      card.append(text);
    }
    if (words.isEasy) card.append(renderOriginal(proposal));
    if (proposal.pauseReason) {
      const pauseNote = makeElement('p', `${t('Paused for safety')}: ${proposal.pauseReason}`, 'proposal-pause-note');
      pauseNote.dir = 'auto';
      card.append(pauseNote);
    }
    if (proposal.confirming && proposal.confirmUntil) card.append(renderCountdownBox(proposal));

    const votes = makeElement('div', undefined, 'proposal-votes');
    votes.append(renderVoteButton(proposal, 'approve'), renderVoteButton(proposal, 'reject'));
    card.append(votes, renderProgress(proposal));

    // These stay closed until someone wants them, so the vote fits on one screen.
    const more = makeElement('div', undefined, 'proposal-more');
    more.append(renderComments(proposal), renderVoteLog(proposal));
    if (latestData?.isOwner && proposal.githubState !== 'merged' && !proposal.finalOutcome) {
      more.append(renderOwnerTools(proposal));
    }
    if (!proposal.finalOutcome && (latestData?.canHold || (latestData?.isOwner && proposal.stewardHold))) {
      more.append(renderStewardTools(proposal));
    }
    card.append(more);
    return card;
  }

  // --- Moving between votes ---

  function shownProposals() {
    const proposals = latestData?.proposals || [];
    const matching = proposals
      .filter((item) => activeFilter === 'all' || item.status === activeFilter)
      .sort((first, second) => placeInLine(first) - placeInLine(second));
    return matching.slice(0, Math.max(VOTES_IN_ROW, matching.filter(isOpen).length));
  }

  /* After the last vote comes the first one again, so there is a vote on both sides. */
  function neighborOf(shown, index, step) {
    return shown[(index + step + shown.length) % shown.length];
  }

  function makeStepButton(step) {
    const button = makeElement('button', step < 0 ? '←' : '→', 'vote-step');
    button.type = 'button';
    button.setAttribute('aria-label', t(step < 0 ? 'Previous vote' : 'Next vote'));
    button.addEventListener('click', () => {
      const shown = shownProposals();
      const next = neighborOf(shown, shown.findIndex((item) => item.id === mainId), step);
      if (next) showVote(next.id, step);
    });
    return button;
  }

  /* step is -1 or 1, so the card can slide in from the side it came from. */
  function showVote(id, step) {
    mainId = id;
    renderProposals();
    if (motionIsReduced()) return;
    const fromSide = step * (document.documentElement.dir === 'rtl' ? -1 : 1);
    listWrap.querySelector('.is-main')?.animate(
      [{ transform: `translateX(${fromSide * 60}px) scale(.96)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }],
      { duration: 240, easing: 'ease-out' },
    );
  }

  /* A neighbor of the main vote, faded behind it. */
  function renderNeighbor(proposal, step) {
    const side = step < 0 ? 'previous' : 'next';
    if (!proposal) return makeElement('span', undefined, `vote-neighbor is-${side} is-empty`);
    const button = makeElement('button', undefined, `vote-neighbor is-${side}`);
    button.type = 'button';
    button.dataset.keepFocus = side;
    button.setAttribute('aria-label', `${t(step < 0 ? 'Previous vote' : 'Next vote')}: ${wordsFor(proposal).title}`);
    const title = makeElement('strong', wordsFor(proposal).title);
    title.dir = 'auto';
    button.append(makeElement('span', kindLabel(proposal), 'proposal-badge is-kind'), title);
    button.addEventListener('click', () => showVote(proposal.id, step));
    return button;
  }

  function renderPick(proposal, step) {
    const button = makeElement('button', undefined, 'vote-pick');
    button.type = 'button';
    button.dataset.keepFocus = proposal.id;
    if (!step) button.setAttribute('aria-current', 'true');
    const title = makeElement('strong', wordsFor(proposal).title);
    title.dir = 'auto';
    const state = makeElement('span', undefined, 'vote-pick-state');
    state.append(makeElement('span', kindLabel(proposal)), makeElement('span', `✓ ${proposal.approvals} · ✕ ${proposal.rejections}`));
    const needsVote = isOpen(proposal) && !proposal.myVote;
    const badge = needsVote ? t('Open') : t(proposal.statusLabel || proposal.status);
    button.append(state, title, makeElement('span', badge, `proposal-badge is-${proposal.status}`));
    button.addEventListener('click', () => { if (step) showVote(proposal.id, Math.sign(step)); });
    return button;
  }

  function showVotes(shown) {
    const main = shown.find((item) => item.id === mainId)
      || shown.find((item) => isOpen(item) && !item.myVote) || shown[0];
    mainId = main.id;
    const index = shown.indexOf(main);
    const previous = shown.length > 2 ? neighborOf(shown, index, -1) : null;
    const next = shown.length > 1 ? neighborOf(shown, index, 1) : null;
    listWrap.replaceChildren(renderNeighbor(previous, -1), renderMainVote(main), renderNeighbor(next, 1));
    picker.replaceChildren(...shown.map((item, place) => renderPick(item, place - index)));
    picker.hidden = stepper.hidden = shown.length < 2;
    const place = t('Vote {number} of {count}', { number: index + 1, count: shown.length });
    if (position.textContent !== place) position.textContent = place;
    // Bring the small card into view inside its own row, without moving the page.
    const current = picker.children[index];
    picker.scrollLeft += current.getBoundingClientRect().left - picker.getBoundingClientRect().left
      - (picker.clientWidth - current.offsetWidth) / 2;
  }

  function showHistory() {
    const historyLogs = latestData?.historyLogs || [];
    historyWrap.replaceChildren();
    if (!historyLogs.length) {
      statusLine.textContent = t('No site change history logs recorded yet.');
      return;
    }
    statusLine.textContent = t('Full reference log of site changes, approvals, rejections, and mid-vote switches.');
    const titles = new Map(latestData.proposals.map((proposal) => [proposal.id, wordsFor(proposal).title]));
    historyWrap.append(renderLogList(historyLogs, (entry) => titles.get(entry.proposalId) || entry.proposalTitle));
  }

  function renderProposals() {
    // Everything is drawn again, so the keyboard goes back to the same button after that.
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.keepFocus : undefined;
    countdownNodes.clear();
    signInLink.hidden = !latestData || Boolean(latestData.canVote);
    const isHistory = activeFilter === 'history';
    historyWrap.hidden = !isHistory;
    const shown = isHistory ? [] : shownProposals();
    listWrap.hidden = picker.hidden = stepper.hidden = !shown.length;
    if (isHistory) {
      showHistory();
      return;
    }
    if (!shown.length) {
      statusLine.textContent = latestData?.proposals?.length
        ? t('No changes match this filter right now.')
        : t('No active site changes yet. Submit a feature request or bug report in Feedback or open a GitHub PR to start a community vote.');
      return;
    }
    const quietNote = activeFilter === 'all' && !shown.some(isOpen) ? t('Nothing needs a vote right now. These are the newest changes.') : '';
    statusLine.textContent = latestData.votingOpensAt ? waitingNote(latestData.votingOpensAt) : quietNote;
    showVotes(shown);
    if (focused) root.querySelector(`[data-keep-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  function tickCountdowns() {
    if (!countdownNodes.size) return;
    const nowSec = Math.floor(Date.now() / 1000);
    let expired = false;
    for (const { node, confirmUntil } of countdownNodes.values()) {
      const left = Math.max(0, confirmUntil - nowSec);
      node.textContent = formatCountdown(left);
      if (left === 0) expired = true;
    }
    if (expired && !finalizePending) {
      finalizePending = true;
      loadGovernance().catch(() => {}).finally(() => {
        finalizePending = false;
      });
    }
  }

  async function loadGovernance({ fresh = false } = {}) {
    try {
      const data = await request(fresh ? '/api/governance?fresh=1' : '/api/governance');
      latestData = data;
      // Do not redraw while someone is typing a comment or a pause reason.
      if (root.contains(document.activeElement) && document.activeElement.matches('textarea, input')) return;
      renderProposals();
    } catch (error) {
      if (!latestData) {
        statusLine.textContent = t(error?.message || 'Live voting is temporarily unavailable.');
      }
    }
  }

  loadGovernance().catch(() => {});
  globalThis.addEventListener('lcpc:governance-refresh', () => {
    loadGovernance().catch(() => {});
  });
  setInterval(tickCountdowns, 1000);
  setInterval(() => {
    if (!document.hidden && !root.closest('[hidden]')) {
      loadGovernance().catch(() => {});
    }
  }, REFRESH_INTERVAL_MS);
}

for (const root of document.querySelectorAll('[data-governance-root]')) {
  mountGovernance(root);
}
