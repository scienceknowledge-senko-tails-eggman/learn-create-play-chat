/*
 * Home Pillar — Community Voting & Announcements
 * What it does: Shows active site proposals, lets people vote and confirm
 * choices after the timer, and displays the public change history log.
 * Branch: main (Home pillar)
 * Connects to: /api/governance, ./api.js, ./i18n.js
 */

import { request } from './api.js';
import { t } from './i18n.js';

const VIEW_STORAGE_KEY = 'lcpc:governance-view';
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

function readViewPreference() {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY);
    if (saved === 'minimized' || saved === 'hidden' || saved === 'expanded') {
      return saved;
    }
  } catch {
    // Default to compact banner so live votes stay visible without crowding the hero.
  }
  return 'minimized';
}

function saveViewPreference(mode) {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, mode);
  } catch {
    // Preference still applies for the current page session.
  }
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
  let viewMode = readViewPreference();
  let activeFilter = 'all';
  let latestData = null;
  let sessionReady = false;
  let busyId = null;
  let finalizePending = false;
  const openDetailsIds = new Set();
  const countdownNodes = new Map();

  const restoreBar = makeElement('div', undefined, 'governance-hidden-restore');
  const restoreButton = makeElement('button', t('Show site changes & votes'), 'tool-button');
  restoreButton.type = 'button';
  restoreBar.append(restoreButton);
  root.after(restoreBar);

  const bar = makeElement('div', undefined, 'governance-bar');
  const barTitle = makeElement('div', undefined, 'governance-bar-title');
  const dot = makeElement('span', undefined, 'governance-live-dot');
  dot.setAttribute('aria-hidden', 'true');
  const heading = makeElement('h2', t('Site Changes & Votes'));
  heading.id = 'governance-heading';
  const rulePill = makeElement('span', t('10 Yes votes apply it · 10 No votes cancel it · Timer to confirm'), 'governance-rule-pill');
  barTitle.append(dot, heading, rulePill);

  const controls = makeElement('div', undefined, 'governance-bar-controls');
  const proposeLink = makeElement('a', t('Suggest a change'), 'tool-button');
  proposeLink.href = './feedback.html';
  const minimizeButton = makeElement('button', t('Smaller'), 'tool-button');
  minimizeButton.type = 'button';
  const hideButton = makeElement('button', t('Hide'), 'tool-button');
  hideButton.type = 'button';
  controls.append(proposeLink, minimizeButton, hideButton);
  bar.append(barTitle, controls);

  const miniSummary = makeElement('div', undefined, 'governance-mini-summary');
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
  root.replaceChildren(bar, miniSummary, body);

  function applyViewMode() {
    root.hidden = viewMode === 'hidden';
    restoreBar.hidden = viewMode !== 'hidden';
    miniSummary.hidden = viewMode !== 'minimized';
    body.hidden = viewMode !== 'expanded';
    minimizeButton.textContent = viewMode === 'minimized' ? t('Open') : t('Smaller');
    minimizeButton.setAttribute('aria-expanded', viewMode === 'expanded' ? 'true' : 'false');
  }

  minimizeButton.addEventListener('click', () => {
    viewMode = viewMode === 'minimized' ? 'expanded' : 'minimized';
    saveViewPreference(viewMode);
    applyViewMode();
  });

  hideButton.addEventListener('click', () => {
    viewMode = 'hidden';
    saveViewPreference(viewMode);
    applyViewMode();
  });

  restoreButton.addEventListener('click', () => {
    viewMode = 'expanded';
    saveViewPreference(viewMode);
    applyViewMode();
  });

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

  async function handleOwnerDecision(proposal, decision) {
    if (busyId) return;
    busyId = proposal.id;
    renderProposals();
    try {
      await ensureSession();
      const next = proposal.ownerDecision === decision ? 'clear' : decision;
      const result = await request('/api/governance/owner', {
        proposalId: proposal.id,
        decision: next,
      });
      if (result?.proposal && latestData) {
        latestData.proposals = latestData.proposals.map((item) =>
          item.id === result.proposal.id ? result.proposal : item);
      }
      statusLine.textContent = '';
    } catch (error) {
      statusLine.textContent = error?.message || t('Could not update owner decision.');
    } finally {
      busyId = null;
      renderProposals();
    }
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
    approveButton.disabled = !proposal.canVote || busyId === proposal.id;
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
    rejectButton.disabled = !proposal.canVote || busyId === proposal.id;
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
    if (isOwner && proposal.canVote) {
      const ownerBar = makeElement('div', undefined, 'proposal-owner-bar');
      ownerBar.append(makeElement('span', t('Owner shortcut (community can override with 10 votes):')));
      const ownerApprove = makeElement('button', proposal.ownerDecision === 'approved' ? t('Clear owner approval') : t('Owner approve'), 'tool-button');
      ownerApprove.type = 'button';
      ownerApprove.disabled = busyId === proposal.id;
      ownerApprove.addEventListener('click', () => {
        handleOwnerDecision(proposal, 'approved').catch(() => {});
      });
      const ownerDeny = makeElement('button', proposal.ownerDecision === 'denied' ? t('Clear owner denial') : t('Owner deny'), 'tool-button');
      ownerDeny.type = 'button';
      ownerDeny.disabled = busyId === proposal.id;
      ownerDeny.addEventListener('click', () => {
        handleOwnerDecision(proposal, 'denied').catch(() => {});
      });
      ownerBar.append(ownerApprove, ownerDeny);
      card.append(ownerBar);
    }

    card.append(details);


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
    const activeCount = proposals.filter((item) => item.status === 'in_progress').length;
    const lead = proposals[0];

    miniSummary.replaceChildren();
    if (lead) {
      miniSummary.append(
        makeElement('span', `${activeCount} ${t('in progress')} · ${t('Latest')}: ${lead.title}`),
        makeElement('span', `${lead.statusLabel} · ${lead.progressPct}%`, 'governance-mini-progress'),
      );
    } else {
      miniSummary.append(makeElement('span', t('No proposed site changes yet. Submit one in Feedback!')));
    }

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
      renderProposals();
    } catch (error) {
      if (!latestData) {
        statusLine.textContent = error?.message || t('Live voting is temporarily unavailable.');
      }
    }
  }

  applyViewMode();
  loadGovernance().catch(() => {});
  globalThis.addEventListener('lcpc:governance-refresh', () => {
    loadGovernance().catch(() => {});
  });
  setInterval(tickCountdowns, 1000);
  setInterval(() => {
    if (!document.hidden && viewMode !== 'hidden') {
      loadGovernance().catch(() => {});
    }
  }, REFRESH_INTERVAL_MS);
}

for (const root of document.querySelectorAll('[data-governance-root]')) {
  mountGovernance(root);
}
