/*
 * Create and Learn — Studio, posts, games and shared editing tests
 * What it does: Checks the parts that must never lose or break somebody's work.
 * Branch: pillar/create
 * Connects to: flat-site.mjs, post-format.js, studio-project.js, studio-idea.js, game-maker.js, composer-room.js
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as Y from 'yjs';
import { flatSite, pretendBrowser } from './flat-site.mjs';

pretendBrowser();

test('old plain entries and new posts both open', async (context) => {
  const { readPost, writePost, newBlock, blockFiles, blockIsEmpty, lessonAsPost } = await (await flatSite(context))('post-format.js');
  assert.deepEqual(readPost('Hello', [{ id: 'photo', name: 'photo.png' }]).map((block) => block.type), ['text', 'file']);
  const blocks = [{ ...newBlock('text'), text: 'Hi' }, { ...newBlock('file'), file: 'photo' }];
  assert.deepEqual(readPost(writePost(blocks), [{ id: 'photo', name: 'photo.png' }]), blocks);
  assert.deepEqual(readPost('{"version":1,"blocks":[{"type":"script"}]}'), []);
  assert.deepEqual(readPost('{"version":broken'), []);
  assert.deepEqual(blockFiles({ type: 'scene', project: { layers: [{ file: 'clip' }, {}] } }), ['clip']);
  for (const type of ['text', 'game', 'scene', 'book', 'board', 'quiz', 'file', 'youtube']) assert.ok(blockIsEmpty(newBlock(type)), type);
  const lesson = JSON.parse(readFileSync('pillars/learn/lessons.json', 'utf8'))[0];
  assert.deepEqual(lessonAsPost(lesson).map((block) => block.type), ['world', 'text', 'quiz', 'text', 'quiz', 'text', 'quiz', 'youtube']);
});

test('Studio edits keep video and sound in step', async (context) => {
  const studio = await (await flatSite(context))('studio-project.js');
  const clip = studio.newLayer('video', { file: 'clip', length: 10 });
  let project = studio.addLayer(studio.newProject('video'), clip);
  project = studio.trimLayer(project, clip.id, 'start', 2);
  assert.deepEqual([project.layers[0].start, project.layers[0].from, project.layers[0].length], [2, 2, 8]);
  project = studio.splitLayer(project, clip.id, 5);
  assert.equal(project.layers.length, 2);
  assert.deepEqual([project.layers[1].start, project.layers[1].from, project.layers[1].length], [5, 5, 5]);
  assert.equal(studio.splitLayer(project, clip.id, 4.99), project);
  const history = studio.createHistory(project);
  history.change({ ...project, back: '#111111' }, 'back');
  history.change({ ...project, back: '#222222' }, 'back');
  history.undo();
  assert.equal(history.now, project);
  history.redo();
  assert.equal(history.now.back, '#222222');
});

test('a broken Studio project opens without crashing', async (context) => {
  const { newMusic, readProject } = await (await flatSite(context))('studio-project.js');
  const fresh = newMusic();
  for (const broken of [null, 'text', { layers: 'no' }, { seconds: 9999, shape: 'star', layers: [null, { type: 'virus' }, { type: 'music', drums: 4, notes: [] }] }]) {
    const project = readProject(broken);
    assert.ok(project.seconds <= 120);
    assert.ok(project.layers.every((layer) => layer.type === 'music' && layer.drums.length === fresh.drums.length));
  }
});

test('words become a scene on this device', async (context) => {
  const load = await flatSite(context);
  const { planFromWords, projectFromPlan, surprisePlan } = await load('studio-idea.js');
  const { newProject } = await load('studio-project.js');
  const plan = planFromWords('A red rocket flying over Mars, pixel art "Go"');
  assert.deepEqual([plan.style, plan.world, plan.title, plan.things[0].thing, plan.things[0].colour], ['pixel', 'robotics', 'Go', 'rocket', '#ff4d5e']);
  const before = { ...newProject(), layers: [{ id: 'mine', type: 'text' }] };
  assert.equal(projectFromPlan(before, surprisePlan()).layers.at(-1).id, 'mine');
});

test('the scene helper and the server know the same names', async (context) => {
  const load = await flatSite(context);
  const { ART_STYLES } = await load('art-styles.js');
  const { TOPIC_WORLDS } = await load('topic-worlds.js');
  const { MOVES } = await load('studio-project.js');
  const { OBJECTS, PARTICLES } = await load('studio-layers.js');
  const { POST_KINDS } = await load('post-format.js');
  const server = readFileSync('community/media_studio.py', 'utf8');
  for (const name of [...ART_STYLES.map((style) => style.id), ...Object.keys(TOPIC_WORLDS), ...Object.keys(MOVES), ...Object.keys(OBJECTS), ...Object.keys(PARTICLES)]) assert.ok(server.includes(`"${name}"`), name);
  const uploads = readFileSync('community/uploads.py', 'utf8');
  for (const kind of POST_KINDS) assert.ok(uploads.includes(`"${kind.id}"`), kind.id);
});

test('a made game reports problems and can be won', async (context) => {
  const { buildGameWorld, cleanGame, mapProblem, newGame, MAP_SIZE } = await (await flatSite(context))('game-maker.js');
  assert.equal(mapProblem(newGame().map), '');
  assert.equal(mapProblem('.'.repeat(81)), 'Add a start.');
  assert.match(mapProblem(('sw' + '.'.repeat(7) + 'w' + '.'.repeat(70) + 'g')), /cannot be reached/);
  assert.deepEqual(cleanGame({ map: 'short', hero: 'javascript:', sky: 'x' }), newGame());
  const map = ('sig' + '.'.repeat(MAP_SIZE * MAP_SIZE - 3));
  const world = buildGameWorld({ ...newGame(), map })(null);
  world.game.act('right');
  assert.equal(world.game.solved, false);
  world.game.act('right');
  assert.equal(world.game.solved, true);
});

test('two people edit different blocks without undoing each other', async (context) => {
  const load = await flatSite(context);
  const people = await Promise.all(['?host', '?guest'].map((copy) => load('composer-room.js', copy)));
  const start = { kind: 'post', subject: '', topic: 'Ours', blocks: [{ id: 'words', type: 'text', text: 'Hi' }, { id: 'board', type: 'board', marks: [{ id: 'one' }] }] };
  const docs = [new Y.Doc(), new Y.Doc()];
  docs.forEach((doc, i) => doc.on('update', (update, origin) => { if (origin !== 'other') Y.applyUpdate(docs[1 - i], update, 'other'); }));
  const editors = [start, null].map((post) => ({ post, files: { get() {}, addPreview() {} }, setRoom() {}, receive(next) { this.post = { ...this.post, ...next }; } }));
  people[1].postRoom.connect({ doc: docs[1], host: false });
  people[1].postRoom.setEditable(true);
  people[1].onSharedPost((post) => { editors[1].post = post; people[1].shareComposer(editors[1]); });
  people[0].shareComposer(editors[0]);
  people[0].postRoom.connect({ doc: docs[0], host: true });
  assert.equal(people[1].isGuest(), true);
  assert.equal(editors[1].post.topic, 'Ours');

  const [host, guest] = editors;
  host.post = { ...host.post, blocks: host.post.blocks.map((block) => (block.id === 'words' ? { ...block, text: 'Hello' } : block)) };
  guest.post = { ...guest.post, blocks: guest.post.blocks.map((block) => (block.id === 'board' ? { ...block, marks: [...block.marks, { id: 'two' }] } : block)) };
  people[0].postChanged();
  people[1].postChanged();
  await new Promise((resolve) => { setTimeout(resolve, 450); });
  for (const { post } of editors) {
    assert.equal(post.blocks[0].text, 'Hello');
    assert.deepEqual(post.blocks[1].marks.map((mark) => mark.id), ['one', 'two']);
  }
  people.forEach((person) => person.postRoom.disconnect());
});

test('a guest who was only watching can still share edits later', async (context) => {
  const load = await flatSite(context);
  const { postRoom, postChanged, shareComposer } = await load('composer-room.js');
  const doc = new Y.Doc();
  const post = { kind: 'post', subject: '', topic: 'Mine', blocks: [] };
  const wait = () => new Promise((resolve) => { setTimeout(resolve, 400); });
  postRoom.connect({ doc, host: false });
  shareComposer({ post, files: { get() {} }, setRoom() {}, receive() {} });
  postChanged();
  await wait();
  assert.equal(doc.getMap('post').size, 0, 'watching never changes the shared post');
  postRoom.setEditable(true);
  postChanged();
  await wait();
  assert.equal(doc.getMap('post').get('topic'), 'Mine');
  postRoom.disconnect();
});

test('files are saved in groups that fit one request', async (context) => {
  const { bitsToFit, groupFiles } = await (await flatSite(context))('composer.js');
  assert.deepEqual(groupFiles([{ size: 2 }, { size: 2 }, { size: 1 }], 3).map((group) => group.length), [1, 2]);
  assert.deepEqual(groupFiles([]), [[]]);
  assert.ok(bitsToFit(120) * 120 / 8 < 3 * 1024 * 1024);
});

test('shared post previews reject non-image URLs, SVG, and malformed JSON', async (context) => {
  const { readSharedPreview } = await (await flatSite(context))('composer-room.js');
  const valid = JSON.stringify({ name: 'cat.webp', preview: 'data:image/webp;base64,UklGRh4AAABXRUJQ' });
  assert.deepEqual(readSharedPreview(valid), {
    name: 'cat.webp',
    preview: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
  });
  assert.equal(readSharedPreview('not-json'), null);
  assert.equal(readSharedPreview(JSON.stringify({ name: 'x', preview: 'https://evil.example/track' })), null);
  assert.equal(readSharedPreview(JSON.stringify({ name: 'x', preview: '/api/profile' })), null);
  assert.equal(readSharedPreview(JSON.stringify({ name: 'x', preview: 'data:image/svg+xml;base64,PHN2Zz4=' })), null);
  assert.equal(readSharedPreview(JSON.stringify({ name: 'x', preview: 'data:image/png;base64,' + 'A'.repeat(50_000) })), null);
});
