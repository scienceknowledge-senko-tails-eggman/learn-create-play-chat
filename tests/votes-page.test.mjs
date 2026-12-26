/* Checks the Votes page with a tiny stand-in for the browser: who sees which button, and that problems stay readable. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

class FakeElement {
  constructor(tag) {
    Object.assign(this, { tag, children: [], words: '', dataset: {}, style: {}, listeners: {}, attributes: {}, className: '' });
  }
  get textContent() { return this.words + this.children.map((child) => child.textContent ?? child).join(' '); }
  set textContent(words) { this.words = String(words); this.children = []; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, action) { this.listeners[name] = action; }
  getBoundingClientRect() { return { left: 0 }; }
  closest() { return null; }
  contains() { return false; }
  querySelector() { return null; }
  find(matches) { return matches(this) ? this : this.children.map((child) => child.find?.(matches)).find(Boolean); }
}

const openVote = {
  id: 'x', title: 'Bigger buttons', status: 'in_progress', githubState: 'open', approvals: 1, rejections: 0, threshold: 10,
  approvalPct: 10, rejectionPct: 0, progressPct: 5, canVote: true, canApprove: true, logs: [],
};
const button = (words) => (node) => node.tag === 'button' && node.textContent.includes(words);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/* Starts the page's own code with these answers from the server. */
async function openVotesPage(answer, vote = openVote, language = 'en') {
  const root = new FakeElement('section');
  const sent = [];
  const request = async (path, data) => {
    if (path.startsWith('/api/governance') && !data) return { canVote: true, proposals: [vote], ...answer };
    sent.push([path, data]);
    if (path === '/api/session') return {};
    throw new Error('You are changing your vote very often.');
  };
  const page = { createElement: (tag) => new FakeElement(tag), querySelectorAll: () => [root], activeElement: null, documentElement: { lang: 'en' } };
  const scripts = ['vote-words.js', 'governance.js'].map((name) => readFile(new URL(`../site/home/${name}`, import.meta.url), 'utf8'));
  const source = (await Promise.all(scripts)).join('\n').replaceAll(/^import .*$/gm, '').replaceAll(/^export /gm, '');
  const start = new Function('appLanguage', 'request', 't', 'motionIsReduced', 'document', 'Option', 'setInterval', 'globalThis', source);
  start(language, request, (words, fields = {}) => words.replaceAll(/{(\w+)}/g, (_, name) => fields[name]), () => true, page, class extends FakeElement {}, () => {}, { addEventListener() {} });
  await settle();
  return { root, sent };
}

test('a vote that is refused says why, and the words stay on the page', async () => {
  const { root } = await openVotesPage({});
  root.find(button('Approve')).listeners.click();
  await settle();
  const status = root.find((node) => node.className === 'governance-status');
  assert.equal(status.textContent, 'You are changing your vote very often.');
  assert.equal(root.find(button('Approve')).disabled, false);
});

test('approving rests after too many edits, but rejecting still works', async () => {
  const { root } = await openVotesPage({}, { ...openVote, canApprove: false });
  assert.equal(root.find(button('Approve')).disabled, true);
  assert.equal(root.find(button('Reject')).disabled, false);
  assert.match(root.textContent, /approving rests until 24 hours pass/);
});

test('someone with a new GitHub account reads when they can vote', async () => {
  const { root } = await openVotesPage({ votingOpensAt: Date.UTC(2027, 0, 24, 12) / 1000 });
  assert.equal(root.find(button('Reject')).disabled, true);
  assert.match(root.textContent, /you can vote after January 24, 2027\./);
});

test('only approved stewards see the hold button, and a hold needs a reason', async () => {
  const visitor = await openVotesPage({ canHold: false });
  assert.equal(visitor.root.find(button('Pause for safety')), undefined);
  const { root, sent } = await openVotesPage({ canHold: true });
  root.find(button('Pause for safety')).listeners.click();
  await settle();
  assert.equal(sent.length, 0);
  const reason = root.find((node) => node.tag === 'input');
  reason.value = 'Ten votes in one minute';
  reason.listeners.input();
  root.find(button('Pause for safety')).listeners.click();
  await settle();
  assert.deepEqual(sent.at(-1), ['/api/governance/hold', { proposalId: 'x', reason: 'Ten votes in one minute', hold: true }]);
});

test('the owner can lift a hold', async () => {
  const held = { ...openVote, status: 'paused', stewardHold: { by: '@sam', reason: 'Strange votes', until: 1 } };
  const { root } = await openVotesPage({ isOwner: true }, held);
  assert.ok(root.find(button('Lift safety pause')));
});

test('a vote shows easy words in the language of the reader, with the original one tap away', async () => {
  const vote = {
    ...openVote,
    title: 'Refactor governance payload', summary: 'Adds a `plainWords` **column**.',
    plainWords: { en: { title: 'Easy votes', text: 'Votes are easier to read.' }, es: { title: 'Votos fáciles', text: 'Los votos se leen mejor.' } },
  };
  const title = (root) => root.find((node) => node.tag === 'h3').textContent;
  const spanish = await openVotesPage({}, vote, 'es');
  assert.equal(title(spanish.root), 'Votos fáciles');
  const original = spanish.root.find((node) => node.className.includes('proposal-original'));
  assert.match(original.textContent, /Show the original.*Refactor governance payload Adds a plainWords column\./);
  // Nobody wrote it in Hindi, so English is the closest easy text.
  assert.equal(title((await openVotesPage({}, vote, 'hi')).root), 'Easy votes');
});

test('a vote without easy words shows the original, and robot updates explain themselves', async () => {
  const plain = await openVotesPage({});
  assert.equal(plain.root.find((node) => node.tag === 'h3').textContent, 'Bigger buttons');
  assert.equal(plain.root.find((node) => node.className.includes('proposal-original')), undefined);
  const robot = { ...openVote, title: 'Bump three from 1 to 2', summary: 'Bumps [three](https://a.example). [![Score](https://b.example)](https://c.example)', attribution: { privacy: 'both', requester: 'dependabot[bot]' } };
  const { root } = await openVotesPage({}, robot);
  assert.match(root.textContent, /Update for code made by others Automatic update/);
  assert.match(root.textContent, /Bump three from 1 to 2 Bumps three\./);
  assert.doesNotMatch(root.textContent, /example/);
});
