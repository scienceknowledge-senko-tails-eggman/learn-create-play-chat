import { request } from './api.js';
import { t } from './i18n.js';

const VIEW_STORAGE_KEY = 'lcpc:governance-view';
const REFRESH_INTERVAL_MS = 30000;

function el(tag, text, className) {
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
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

function renderVoterGroup(label, voters, cls) {
  const row = el('div', undefined, 'voter-group');
  row.append(el('span', `${label} (${voters.length}):`, 'voter-group-label'));
  if (!voters.length) {
    row.append(el('span', t('None yet'), 'governance-log-detail'));
    return row;
  }
  for (const voter of voters) {
    const suffix = voter.confirmed ? ' ✓' : '';
    row.append(el('span', `${voter.label}${suffix}`, `voter-chip ${cls}`));
  }
  return row;
}

function renderLogList(logs, includeProposalTitle) {
  const ul = el('ul', undefined, 'governance-log-list');
  for (const entry of logs) {
    const li = el('li', undefined, 'governance-log-item');
    const main = el('div', undefined, 'governance-log-main');
    if (includeProposalTitle && entry.proposalTitle) {
      main.append(el('span', entry.proposalTitle, 'governance-log-title'));
    }
    const textLine = entry.detail || `${entry.actor}: ${entry.event}`;
    main.append(el('span', textLine, 'governance-log-detail'));

    const meta = el('span', undefined, 'governance-log-meta');
    meta.append(
      el('span', `+${entry.approvals} / -${entry.rejections}`),
      el('span', formatTimestamp(entry.created)),
    );
    li.append(main, meta);
    ul.append(li);
  }
  return ul;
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

  const restoreBar = el('div', undefined, 'governance-hidden-restore');
  const restoreBtn = el('button', t('Show live changes & community voting'), 'tool-button');
  restoreBtn.type = 'button';
  restoreBar.append(restoreBtn);
  root.after(restoreBar);

  const bar = el('div', undefined, 'governance-bar');
  const barTitle = el('div', undefined, 'governance-bar-title');
  const dot = el('span', undefined, 'governance-live-dot');
  dot.setAttribute('aria-hidden', 'true');
  const heading = el('h2', t('Live Site Changes & Community Voting'));
  heading.id = 'governance-heading';
  const rulePill = el('span', t('10 approvals applies · 10 rejections declines · Countdown confirmation'), 'governance-rule-pill');
  barTitle.append(dot, heading, rulePill);

  const controls = el('div', undefined, 'governance-bar-controls');
  const proposeLink = el('a', t('Propose a change'), 'tool-button');
  proposeLink.href = './feedback.html';
  const toggleMinBtn = el('button', t('Minimize'), 'tool-button');
  toggleMinBtn.type = 'button';
  const hideBtn = el('button', t('Hide'), 'tool-button');
  hideBtn.type = 'button';
  controls.append(proposeLink, toggleMinBtn, hideBtn);
  bar.append(barTitle, controls);

  const miniSummary = el('div', undefined, 'governance-mini-summary');
  const body = el('div', undefined, 'governance-body');
  const toolbar = el('div', undefined, 'governance-toolbar');
  const filtersWrap = el('div', undefined, 'governance-filters');
  const statusLine = el('p', t('Loading live changes & votes…'), 'governance-status');
  statusLine.setAttribute('role', 'status');
  const listWrap = el('div', undefined, 'governance-list');
  const historyWrap = el('div', undefined, 'governance-history');
  historyWrap.hidden = true;

  const filterDefs = [
    ['all', t('All')],
    ['in_progress', t('In Progress')],
    ['approved', t('Approved')],
    ['denied', t('Denied')],
    ['history', t('Changes History & Logs')],
  ];
  const filterButtons = new Map();
  for (const [key, label] of filterDefs) {
    const btn = el('button', label, 'governance-filter');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', key === activeFilter ? 'true' : 'false');
    btn.addEventListener('click', () => {
      activeFilter = key;
      for (const [k, node] of filterButtons) {
        node.setAttribute('aria-pressed', k === activeFilter ? 'true' : 'false');
      }
      renderProposals();
    });
    filterButtons.set(key, btn);
    filtersWrap.append(btn);
  }

  const refreshBtn = el('button', t('Refresh live status'), 'tool-button');
  refreshBtn.type = 'button';
  refreshBtn.addEventListener('click', () => {
    loadGovernance().catch(() => {});
  });
  toolbar.append(filtersWrap, refreshBtn);
  body.append(toolbar, statusLine, listWrap, historyWrap);
  root.replaceChildren(bar, miniSummary, body);

  function applyViewMode() {
    root.hidden = viewMode === 'hidden';
    restoreBar.hidden = viewMode !== 'hidden';
    miniSummary.hidden = viewMode !== 'minimized';
    body.hidden = viewMode !== 'expanded';
    toggleMinBtn.textContent = viewMode === 'minimized' ? t('Expand') : t('Minimize');
    toggleMinBtn.setAttribute('aria-expanded', viewMode === 'expanded' ? 'true' : 'false');
  }

  toggleMinBtn.addEventListener('click', () => {
    viewMode = viewMode === 'minimized' ? 'expanded' : 'minimized';
    saveViewPreference(viewMode);
    applyViewMode();
  });

  hideBtn.addEventListener('click', () => {
    viewMode = 'hidden';
    saveViewPreference(viewMode);
    applyViewMode();
  });

  restoreBtn.addEventListener('click', () => {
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
    const box = el('div', undefined, 'proposal-countdown');
    const topRow = el('div', undefined, 'proposal-countdown-row');
    const actionText = proposal.pendingOutcome === 'approved'
      ? t('Confirmation countdown before applying change:')
      : t('Confirmation countdown before declining change:');
    const remaining = proposal.confirmUntil
      ? Math.max(0, proposal.confirmUntil - Math.floor(Date.now() / 1000))
      : proposal.secondsRemaining || 0;
    const timerBadge = el('span', formatCountdown(remaining), 'proposal-countdown-timer');
    countdownNodes.set(proposal.id, { node: timerBadge, confirmUntil: proposal.confirmUntil });
    topRow.append(el('strong', actionText), timerBadge);

    const hint = el(
      'span',
      t('You can still switch your vote mid-vote or confirm your selection before the timer ends.'),
    );
    box.append(topRow, hint);

    if (proposal.myVote) {
      const confirmBtn = el(
        'button',
        proposal.myConfirmed
          ? `✓ ${t('Selection confirmed')} (${proposal.confirmedCount} ${t('confirmed')})`
          : `${t('Confirm my selection')} (${proposal.myVote})`,
        'tool-button',
      );
      confirmBtn.type = 'button';
      confirmBtn.disabled = proposal.myConfirmed || busyId === proposal.id;
      confirmBtn.addEventListener('click', () => {
        handleVote(proposal, 'confirm').catch(() => {});
      });
      box.append(confirmBtn);
    }
    return box;
  }

  function renderProposalCard(proposal, isOwner) {
    const card = el('article', undefined, 'proposal-card');

    const head = el('div', undefined, 'proposal-head');
    const badges = el('div', undefined, 'proposal-badges');
    badges.append(
      el('span', kindLabel(proposal), 'proposal-badge is-kind'),
      el('span', proposal.statusLabel || proposal.status, `proposal-badge is-${proposal.status}`),
    );
    if (proposal.overrodeOwner) {
      badges.append(el('span', t('Community Override'), 'proposal-badge is-override'));
    }
    head.append(badges);

    const title = el('h3', proposal.title, 'proposal-title');
    title.dir = 'auto';

    const attribution = el('p', proposal.attribution?.label || t('Community member'), 'proposal-attribution');

    card.append(head, title, attribution);
    if (proposal.summary) {
      const summary = el('p', proposal.summary.length > 180 ? `${proposal.summary.slice(0, 177)}…` : proposal.summary, 'proposal-summary');
      summary.dir = 'auto';
      card.append(summary);
    }

    if (proposal.confirming && proposal.confirmUntil) {
      card.append(renderCountdownBox(proposal));
    }

    const rollout = el('div', undefined, 'proposal-rollout');
    const rolloutRow = el('div', undefined, 'proposal-rollout-row');
    rolloutRow.append(
      el('span', proposal.syncNote || proposal.stage, 'proposal-stage'),
      el('span', `${proposal.progressPct}%`, 'proposal-pct'),
    );
    const meter = el('div', undefined, 'proposal-meter');
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', `${proposal.title} progress`);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', '100');
    meter.setAttribute('aria-valuenow', String(proposal.progressPct));
    const fill = el('div', undefined, `proposal-meter-fill is-${proposal.status}`);
    fill.style.width = `${proposal.progressPct}%`;
    meter.append(fill);
    rollout.append(rolloutRow, meter);
    card.append(rollout);

    const votes = el('div', undefined, 'proposal-votes');
    const approveBtn = el('button', undefined, `vote-btn is-approve${proposal.myVote === 'approve' ? ' is-active' : ''}`);
    approveBtn.type = 'button';
    approveBtn.disabled = !proposal.canVote || busyId === proposal.id;
    const approveFill = el('span', undefined, 'vote-btn-fill');
    approveFill.style.width = `${proposal.approvalPct}%`;
    approveBtn.append(
      approveFill,
      el('span', `${proposal.myVote === 'approve' ? '✓ ' : ''}${t('Approve')}`, 'vote-btn-top'),
      el('span', `${proposal.approvals}/${proposal.threshold} · ${proposal.approvalPct}%`, 'vote-btn-sub'),
    );
    approveBtn.addEventListener('click', () => {
      handleVote(proposal, 'approve').catch(() => {});
    });

    const rejectBtn = el('button', undefined, `vote-btn is-reject${proposal.myVote === 'reject' ? ' is-active' : ''}`);
    rejectBtn.type = 'button';
    rejectBtn.disabled = !proposal.canVote || busyId === proposal.id;
    const rejectFill = el('span', undefined, 'vote-btn-fill');
    rejectFill.style.width = `${proposal.rejectionPct}%`;
    rejectBtn.append(
      rejectFill,
      el('span', `${proposal.myVote === 'reject' ? '✕ ' : ''}${t('Reject')}`, 'vote-btn-top'),
      el('span', `${proposal.rejections}/${proposal.threshold} · ${proposal.rejectionPct}%`, 'vote-btn-sub'),
    );
    rejectBtn.addEventListener('click', () => {
      handleVote(proposal, 'reject').catch(() => {});
    });

    votes.append(approveBtn, rejectBtn);
    card.append(votes);

    const logs = Array.isArray(proposal.logs) ? proposal.logs : [];
    const details = el('details', undefined, 'proposal-details');
    if (openDetailsIds.has(proposal.id)) details.open = true;
    details.addEventListener('toggle', () => {
      if (details.open) openDetailsIds.add(proposal.id);
      else openDetailsIds.delete(proposal.id);
    });
    details.append(
      el(
        'summary',
        `${t('Vote log & history')} (${proposal.approvals} ${t('approved')} · ${proposal.rejections} ${t('rejected')} · ${logs.length} ${t('events')})`,
      ),
    );
    const votersWrap = el('div', undefined, 'proposal-voters');
    votersWrap.append(
      renderVoterGroup(t('Approved by'), proposal.approvers || [], 'is-approve'),
      renderVoterGroup(t('Rejected by'), proposal.rejectors || [], 'is-reject'),
    );
    details.append(votersWrap);
    if (logs.length) {
      details.append(renderLogList(logs, false));
    }
    card.append(details);

    if (isOwner && proposal.canVote) {
      const ownerBar = el('div', undefined, 'proposal-owner-bar');
      ownerBar.append(el('span', t('Owner shortcut (community can override with 10 votes):')));
      const ownerApprove = el('button', proposal.ownerDecision === 'approved' ? t('Clear owner approval') : t('Owner approve'), 'tool-button');
      ownerApprove.type = 'button';
      ownerApprove.disabled = busyId === proposal.id;
      ownerApprove.addEventListener('click', () => {
        handleOwnerDecision(proposal, 'approved').catch(() => {});
      });
      const ownerDeny = el('button', proposal.ownerDecision === 'denied' ? t('Clear owner denial') : t('Owner deny'), 'tool-button');
      ownerDeny.type = 'button';
      ownerDeny.disabled = busyId === proposal.id;
      ownerDeny.addEventListener('click', () => {
        handleOwnerDecision(proposal, 'denied').catch(() => {});
      });
      ownerBar.append(ownerApprove, ownerDeny);
      card.append(ownerBar);
    }

    const footer = el('div', undefined, 'proposal-footer');
    footer.append(el('span', proposal.canVote ? t('Mid-vote changes allowed until countdown ends') : t('Community vote finalized')));
    const ghUrl = safeGitHubUrl(proposal.githubUrl);
    if (ghUrl) {
      const link = el('a', `${t('Follow on GitHub')} →`);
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
        el('span', `${activeCount} ${t('in progress')} · ${t('Latest')}: ${lead.title}`),
        el('span', `${lead.statusLabel} · ${lead.progressPct}%`, 'governance-mini-progress'),
      );
    } else {
      miniSummary.append(el('span', t('No proposed site changes yet. Submit one in Feedback!')));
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

  async function loadGovernance() {
    try {
      const data = await request('/api/governance');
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
