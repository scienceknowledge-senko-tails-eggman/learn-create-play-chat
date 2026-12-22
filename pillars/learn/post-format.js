/*
 * Learn Pillar — Post format
 * What it does: Describes one shared format for every topic, post, article, book, board, game and video.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./library.js, ./post-viewer.js, ../create/composer.js, community/uploads.py
 */

// The category chips people see. `id` matches KINDS in community/uploads.py.
export const POST_KINDS = [
  { id: 'topic', icon: '🌍', name: 'Topic', many: 'Topics', start: ['world', 'text', 'quiz'], note: 'A 3D world with text and a quiz' },
  { id: 'game', icon: '🎮', name: 'Game', many: 'Games', start: ['game', 'text'], note: 'Build a small 3D game' },
  { id: 'animation', icon: '✨', name: 'Animation', many: 'Animations', start: ['scene'], studio: 'animation', note: 'Move 3D, text and drawings over time' },
  { id: 'video', icon: '🎬', name: 'Video', many: 'Videos', start: ['scene'], studio: 'video', note: 'Cut, colour and caption your clips' },
  { id: 'picture', icon: '🖼️', name: 'Picture', many: 'Pictures', start: ['scene'], studio: 'picture', note: 'Edit photos and paint in 8 art styles' },
  { id: 'music', icon: '🎵', name: 'Music', many: 'Music & sound', start: ['scene'], studio: 'music', note: 'Make beats, melodies and recordings' },
  { id: 'book', icon: '📖', name: '3D book', many: 'Books', start: ['book'], note: 'Write or import pages to flip' },
  { id: 'board', icon: '🖍️', name: 'Whiteboard', many: 'Whiteboards', start: ['board'], note: 'Draw, add notes and plan' },
  { id: 'article', icon: '📰', name: 'Article', many: 'Articles', start: ['text', 'text'], note: 'A longer blog text with media' },
  { id: 'post', icon: '💬', name: 'Post', many: 'Posts', start: ['text'], note: 'A quick thought to share' },
];
export const postKind = (id) => POST_KINDS.find((kind) => kind.id === id) || POST_KINDS.at(-1);

export const BLOCKS = {
  text: { icon: '¶', name: 'Text' },
  world: { icon: '🌍', name: '3D world' },
  game: { icon: '🎮', name: 'Game' },
  scene: { icon: '✨', name: 'Studio scene' },
  book: { icon: '📖', name: '3D book' },
  board: { icon: '🖍️', name: 'Whiteboard' },
  quiz: { icon: '✓', name: 'Quiz' },
  file: { icon: '📎', name: 'Photo, video, sound or file' },
  youtube: { icon: '▶', name: 'YouTube video' },
};
export const MAX_BLOCKS = 40;
export const MAX_CONTENT = 200_000;

export function newBlock(type) {
  const id = globalThis.crypto.randomUUID();
  const starts = {
    text: { text: '' },
    world: { world: 'science', style: '', level: 'easy' },
    game: { game: null },
    scene: { project: null },
    book: { title: '', colour: '#6d5bff', pages: [{ body: '' }, { body: '' }] },
    board: { marks: [] },
    quiz: { question: '', choices: ['', '', ''], correct: 0, why: '' },
    file: { file: '', name: '', words: '' },
    youtube: { video: '', list: '' },
  };
  return { id, type, ...starts[type] };
}

/* Turns saved text into blocks. Older entries were plain text, so they become one text block. */
export function readPost(content, files = []) {
  let blocks = [];
  if (typeof content === 'string' && content.startsWith('{"version":')) {
    try {
      const saved = JSON.parse(content);
      if (Array.isArray(saved.blocks)) blocks = saved.blocks.filter((block) => block && Object.hasOwn(BLOCKS, block.type)).slice(0, MAX_BLOCKS);
    } catch {
      // Not our format after all. Show it as plain text below.
    }
  }
  if (!blocks.length && content && !content.startsWith('{"version":')) blocks = [{ id: 'text', type: 'text', text: content }];
  const used = new Set(blocks.flatMap((block) => blockFiles(block)));
  for (const file of files) if (!used.has(file.id)) blocks.push({ id: 'file-' + file.id, type: 'file', file: file.id, name: file.name, words: '' });
  return blocks;
}

export function writePost(blocks) {
  return JSON.stringify({ version: 1, blocks });
}

/* The uploaded files a block needs. */
export function blockFiles(block) {
  if (block.type === 'file') return block.file ? [block.file] : [];
  if (block.type === 'scene') return (block.project?.layers || []).map((layer) => layer.file).filter(Boolean);
  return [];
}

export function blockIsEmpty(block) {
  switch (block.type) {
    case 'text': return !block.text.trim();
    case 'scene': return !block.project?.layers?.length;
    case 'game': return !block.game;
    case 'book': return !block.pages.some((page) => page.body.trim());
    case 'board': return !block.marks.length;
    case 'quiz': return !block.question.trim();
    case 'file': return !block.file;
    case 'youtube': return !block.video && !block.list;
    default: return false;
  }
}

/* A built-in lesson in the same format as everybody's posts. */
export function lessonAsPost(lesson, translate = (text) => text) {
  const words = (text) => translate(text);
  const quiz = (level) => ({
    type: 'quiz', question: words(level.prompt), choices: level.choices.map(([label]) => words(label)), correct: level.correct, why: words(level.choices[0][1]),
  });
  const levels = [lesson, lesson.levels.medium, lesson.levels.hard];
  return [
    { type: 'world', world: lesson.id, style: '', level: 'easy' },
    ...levels.flatMap((level) => [{ type: 'text', text: `# ${words(level.title)}\n${words(level.idea)}` }, quiz(level)]),
    { type: 'youtube', video: lesson.youtube.id, list: '' },
  ].map((block) => ({ id: globalThis.crypto.randomUUID(), ...block }));
}
