/*
 * Home Pillar — Votes, the heart of the Town Square
 * What it does: Shows proposed site changes, lets people signed in with GitHub vote and
 * confirm after the timer, holds a discussion under each change, and shows the public history.
 * The community decides: 10 approvals, or most of 3+ voters after 7 days. The owner can only
 * pause a change for safety, with a public reason.
 * Branch: main (Home pillar)
 * Connects to: /api/governance, /api/square/comments, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { t } from './i18n.js';

const REFRESH_INTERVAL_MS = 120000;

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

function renderLogList(logs, includeProposalTitle) {
  const logList = makeElement('ul', undefined, 'governance-log-list');
  for (const entry of logs) {
    const logItem = makeElement('li', undefined, 'governance-log-item');
    const main = makeElement('div', undefined, 'governance-log-main');
    if (includeProposalTitle && entry.proposalTitle) {
      main.append(makeElement('span', entry.proposalTitle, 'governance-log-title'));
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
  const openDetailsIds = new Set();
  const openCommentIds = new Set();
  // Comments and unsent drafts survive the regular refresh, which redraws every card.
  const commentCache = new Map();
  const commentDrafts = new Map();
  const pauseDrafts = new Map();
  const countdownNodes = new Map();

  const bar = makeElement('div', undefined, 'governance-bar');
  const barTitle = makeElement('div', undefined, 'governance-bar-title');
  const dot = makeElement('span', undefined, 'governance-live-dot');
  dot.setAttribute('aria-hidden', 'true');
  const heading = makeElement('h3', t('Votes'));
  heading.id = 'governance-heading';
  const rulePill = makeElement('span', t('10 Yes apply it · 10 No stop it · After 7 days, most of 3+ voters decides · 1 GitHub account = 1 vote'), 'governance-rule-pill');
  barTitle.append(dot, heading, rulePill);

  const controls = makeElement('div', undefined, 'governance-bar-controls');
  const proposeLink = makeElement('a', t('Suggest a change'), 'tool-button');
  proposeLink.href = './feedback.html';
  const signInLink = makeElement('a', t('Sign in with GitHub to vote'), 'primary');
  signInLink.href = './account.html';
  signInLink.hidden = true;
  controls.append(signInLink, proposeLink);
  bar.append(barTitle, controls);

  const body = makeElement('div', undefined, 'governance-body');
  const toolbar = makeElement('div', undefined, 'governance-toolbar');
  const filtersWrap = makeElement('div', undefined, 'governance-filters');
  const statusLine = makeElement('p', t('Loading votes…'), 'governance-status');
  statusLine.setAttribute('role', 'status');
  const listWrap = makeElement('div', undefined, 'governance-list');
  const historyWrap = makeElement('div', undefined, 'governance-history');
  historyWrap.hidden = true;

  const filterDefinitions = [
    ['all', t('All')],
    ['in_progress', t('Open')],
    ['approved', t('Approved')],
    ['denied', t('Not approved')],
    ['paused', t('Paused for safety')],
    ['history', t('Past Votes & History')],
  ];
  const filterButtons = new Map();
  for (const [key, label] of filterDefinitions) {
    const button = makeElement('button', label, 'governance-filter');
    button.type = 'button';
    button.setAttribute('aria-pressed', key === activeFilter ? 'true' : 'false');
    button.addEventListener('click', () => {
      activeFilter = key;
      for (const [filterKey, node] of filterButtons) {
        node.setAttribute('aria-pressed', filterKey === activeFilter ? 'true' : 'false');
      }
      renderProposals();
    });
    filterButtons.set(key, button);
    filtersWrap.append(button);
  }

  const refreshButton = makeElement('button', t('Refresh'), 'tool-button');
  refreshButton.type = 'button';
  // Refresh asks the site to check GitHub again now, so new PRs and merges show up.
  refreshButton.addEventListener('click', () => {
    loadGovernance({ fresh: true }).catch(() => {});
  });
  toolbar.append(filtersWrap, refreshButton);
  body.append(toolbar, statusLine, listWrap, historyWrap);
  root.replaceChildren(bar, body);

  async function ensureSession() {
    if (sessionReady) return;
    await request('/api/session', {});
    sessionReady = true;
  }

  async function handleVote(proposal, desiredVote) {
    if (busyId) return;
    busyId = proposal.id;
    renderProposals();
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
      statusLine.textContent = '';
      loadGovernance().catch(() => {});
    } catch (error) {
      statusLine.textContent = error?.message || t('Could not record your vote right now.');
    } finally {
      busyId = null;
      renderProposals();
    }
  }

  async function handleOwnerBackup(proposal, decision) {
    if (busyId) return;
    const reason = (pauseDrafts.get(proposal.id) || '').trim();
    if (decision === 'paused' && !reason) {
      statusLine.textContent = t('Write a public reason before pausing a change.');
      return;
    }
    busyId = proposal.id;
    renderProposals();
    try {
      await ensureSession();
      const result = await request('/api/governance/owner', {
        proposalId: proposal.id,
        decision,
        reason,
      });
      pauseDrafts.delete(proposal.id);
      if (result?.proposal && latestData) {
        latestData.proposals = latestData.proposals.map((item) =>
          item.id === result.proposal.id ? result.proposal : item);
      }
      statusLine.textContent = '';
    } catch (error) {
      statusLine.textContent = error?.message || t('Could not update the owner backup controls.');
    } finally {
      busyId = null;
      renderProposals();
    }
  }

  async function loadComments(proposalId) {
    try {
      const result = await request(`/api/square/comments?proposal=${encodeURIComponent(proposalId)}`);
      commentCache.set(proposalId, result.comments || []);
    } catch (error) {
      commentCache.set(proposalId, { error: error?.message || t('Comments are unavailable right now.') });
    }
    renderProposals();
  }

  async function sendComment(proposalId, path, payload) {
    try {
      await ensureSession();
      const result = await request(path, payload);
      commentCache.set(proposalId, result.comments || []);
      if (path === '/api/square/comments') commentDrafts.delete(proposalId);
    } catch (error) {
      statusLine.textContent = error?.message || t('Could not save your comment.');
    }
    renderProposals();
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

    if (!cached) {
      details.append(makeElement('p', t('Loading comments…'), 'governance-log-detail'));
      return details;
    }
    if (cached.error) {
      details.append(makeElement('p', cached.error, 'governance-log-detail'));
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
    details.append(list);

    if (!latestData?.canVote) {
      const signIn = makeElement('a', t('Sign in with GitHub to join the discussion'));
      signIn.href = './account.html';
      details.append(signIn);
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
    details.append(form);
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
          ? `✓ ${t('Vote confirmed')} (${proposal.confirmedCount} ${t('confirmed')})`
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

  function renderProposalCard(proposal, isOwner) {
    const card = makeElement('article', undefined, 'proposal-card');

    const head = makeElement('div', undefined, 'proposal-head');
    const badges = makeElement('div', undefined, 'proposal-badges');
    badges.append(
      makeElement('span', kindLabel(proposal), 'proposal-badge is-kind'),
      makeElement('span', proposal.statusLabel || proposal.status, `proposal-badge is-${proposal.status}`),
    );
    if (proposal.overrodeOwner) {
      badges.append(makeElement('span', t('Community Override'), 'proposal-badge is-override'));
    }
    head.append(badges);

    const title = makeElement('h3', proposal.title, 'proposal-title');
    title.dir = 'auto';

    const attribution = makeElement('p', proposal.attribution?.label || t('Community member'), 'proposal-attribution');

    card.append(head, title, attribution);
    if (proposal.summary) {
      const summary = makeElement('p', proposal.summary.length > 180 ? `${proposal.summary.slice(0, 177)}…` : proposal.summary, 'proposal-summary');
      summary.dir = 'auto';
      card.append(summary);
    }

    if (proposal.pauseReason) {
      const pauseNote = makeElement('p', `${t('Paused for safety')}: ${proposal.pauseReason}`, 'proposal-pause-note');
      pauseNote.dir = 'auto';
      card.append(pauseNote);
    }

    if (proposal.confirming && proposal.confirmUntil) {
      card.append(renderCountdownBox(proposal));
    }

    const rollout = makeElement('div', undefined, 'proposal-rollout');
    const rolloutRow = makeElement('div', undefined, 'proposal-rollout-row');
    rolloutRow.append(
      makeElement('span', proposal.syncNote || proposal.stage, 'proposal-stage'),
      makeElement('span', `${proposal.progressPct}%`, 'proposal-pct'),
    );
    const meter = makeElement('div', undefined, 'proposal-meter');
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', `${proposal.title} progress`);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', '100');
    meter.setAttribute('aria-valuenow', String(proposal.progressPct));
    const fill = makeElement('div', undefined, `proposal-meter-fill is-${proposal.status}`);
    fill.style.width = `${proposal.progressPct}%`;
    meter.append(fill);
    rollout.append(rolloutRow, meter);
    card.append(rollout);

    const votes = makeElement('div', undefined, 'proposal-votes');
    const approveButton = makeElement('button', undefined, `vote-btn is-approve${proposal.myVote === 'approve' ? ' is-active' : ''}`);
    approveButton.type = 'button';
    const mayVote = proposal.canVote && Boolean(latestData?.canVote);
    approveButton.disabled = !mayVote || busyId === proposal.id;
    const approveFill = makeElement('span', undefined, 'vote-btn-fill');
    approveFill.style.width = `${proposal.approvalPct}%`;
    approveButton.append(
      approveFill,
      makeElement('span', `${proposal.myVote === 'approve' ? '✓ ' : ''}${t('Approve')}`, 'vote-btn-top'),
      makeElement('span', `${proposal.approvals}/${proposal.threshold} · ${proposal.approvalPct}%`, 'vote-btn-sub'),
    );
    approveButton.addEventListener('click', () => {
      handleVote(proposal, 'approve').catch(() => {});
    });

    const rejectButton = makeElement('button', undefined, `vote-btn is-reject${proposal.myVote === 'reject' ? ' is-active' : ''}`);
    rejectButton.type = 'button';
    rejectButton.disabled = !mayVote || busyId === proposal.id;
    const rejectFill = makeElement('span', undefined, 'vote-btn-fill');
    rejectFill.style.width = `${proposal.rejectionPct}%`;
    rejectButton.append(
      rejectFill,
      makeElement('span', `${proposal.myVote === 'reject' ? '✕ ' : ''}${t('Reject')}`, 'vote-btn-top'),
      makeElement('span', `${proposal.rejections}/${proposal.threshold} · ${proposal.rejectionPct}%`, 'vote-btn-sub'),
    );
    rejectButton.addEventListener('click', () => {
      handleVote(proposal, 'reject').catch(() => {});
    });

    votes.append(approveButton, rejectButton);
    card.append(votes);

    const logs = Array.isArray(proposal.logs) ? proposal.logs : [];
    const details = makeElement('details', undefined, 'proposal-details');
    if (openDetailsIds.has(proposal.id)) details.open = true;
    details.addEventListener('toggle', () => {
      if (details.open) openDetailsIds.add(proposal.id);
      else openDetailsIds.delete(proposal.id);
    });
    details.append(
      makeElement(
        'summary',
        `${t('Vote log & history')} (${proposal.approvals} ${t('approved')} · ${proposal.rejections} ${t('rejected')} · ${logs.length} ${t('events')})`,
      ),
    );
    const votersWrap = makeElement('div', undefined, 'proposal-voters');
    votersWrap.append(
      renderVoterGroup(t('Approved by'), proposal.approvers || [], 'is-approve'),
      renderVoterGroup(t('Rejected by'), proposal.rejectors || [], 'is-reject'),
    );
    details.append(votersWrap);
    if (logs.length) {
      details.append(renderLogList(logs, false));
    }
    if (isOwner && proposal.githubState !== 'merged' && !proposal.finalOutcome) {
      card.append(renderOwnerBackup(proposal));
    }

    card.append(details, renderComments(proposal));

    const footer = makeElement('div', undefined, 'proposal-footer');
    footer.append(makeElement('span', proposal.canVote ? t('Mid-vote changes allowed until countdown ends') : t('Community vote finalized')));
    const ghUrl = safeGitHubUrl(proposal.githubUrl);
    if (ghUrl) {
      const link = makeElement('a', `${t('Follow on GitHub')} →`);
      link.href = ghUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      footer.append(link);
    }
    card.append(footer);
    return card;
  }

  function renderProposals() {
    countdownNodes.clear();
    const proposals = latestData?.proposals || [];
    signInLink.hidden = !latestData || Boolean(latestData.canVote);

    if (activeFilter === 'history') {
      listWrap.hidden = true;
      historyWrap.hidden = false;
      const historyLogs = latestData?.historyLogs || [];
      historyWrap.replaceChildren();
      if (!historyLogs.length) {
        statusLine.textContent = t('No site change history logs recorded yet.');
        return;
      }
      statusLine.textContent = t('Full reference log of site changes, approvals, rejections, and mid-vote switches.');
      historyWrap.append(renderLogList(historyLogs, true));
      return;
    }

    listWrap.hidden = false;
    historyWrap.hidden = true;
    const visible = activeFilter === 'all'
      ? proposals
      : proposals.filter((item) => item.status === activeFilter);

    listWrap.replaceChildren();
    if (!visible.length) {
      statusLine.textContent = proposals.length
        ? t('No changes match this filter right now.')
        : t('No active site changes yet. Submit a feature request or bug report in Feedback or open a GitHub PR to start a community vote.');
      return;
    }
    statusLine.textContent = '';
    for (const proposal of visible.slice(0, 8)) {
      listWrap.append(renderProposalCard(proposal, Boolean(latestData?.isOwner)));
    }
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
        statusLine.textContent = error?.message || t('Live voting is temporarily unavailable.');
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
