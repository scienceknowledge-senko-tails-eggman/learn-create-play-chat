/*
 * Create Pillar — Code coach
 * What it does: Gives friendly tips for clear and beautiful code: whole-word names,
 * short lines, comments above functions, and tidy spacing. It also gives a 1 to 5 star score.
 * It only reads the code; it never changes it.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-studio.js, tests/code-studio.test.mjs
 */

// Short names that hide their meaning. Loop counters (i, j, k) and x, y are allowed.
const CRYPTIC_NAMES = new Set([
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'z',
  'tmp', 'temp', 'val', 'var', 'obj', 'arr', 'str', 'num', 'cnt', 'idx', 'btn', 'el', 'elem', 'cfg',
  'res', 'req', 'msg', 'ctx', 'fn', 'cb', 'foo', 'bar', 'baz', 'data1', 'x1', 'stuff', 'thing',
]);
const LONG_LINE = 90;
const LONG_FUNCTION = 40;

// Each pattern finds names that the code creates, per language.
const NAME_PATTERNS = {
  // "name = value" at the start of a line, "def name(", and "for name in".
  python: [/^[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)/gm, /\bdef\s+([A-Za-z_]\w*)/g, /\bfor\s+([A-Za-z_]\w*)\s+in\b/g],
  // "let/const/var name", "function name(", and arrow function parameters are skipped on purpose.
  javascript: [/\b(?:let|const|var)\s+([A-Za-z_$][\w$]*)/g, /\bfunction\s+([A-Za-z_$][\w$]*)/g],
  html: [],
};

// The start of a function, per language.
const FUNCTION_START = {
  // "def name(" in Python.
  python: /^\s*def\s+\w+/,
  // "function name(" in JavaScript.
  javascript: /^\s*(?:async\s+)?function\s+\w+/,
  html: null,
};
const COMMENT_START = { python: '#', javascript: '//', html: '<!--' };

function namesIn(code, language) {
  const names = new Set();
  for (const pattern of NAME_PATTERNS[language] || []) {
    for (const match of code.matchAll(pattern)) names.add(match[1]);
  }
  return [...names];
}

// A name is clear when it is a whole word or words, like "score" or "player_name".
export function isCrypticName(name) {
  return CRYPTIC_NAMES.has(name.toLowerCase());
}

function functionTips(lines, language) {
  const start = FUNCTION_START[language];
  if (!start) return [];
  const tips = [];
  lines.forEach((line, index) => {
    if (!start.test(line)) return;
    const above = (lines[index - 1] || '').trim();
    const below = (lines[index + 1] || '').trim();
    const documented = above.startsWith(COMMENT_START[language]) || below.startsWith('"""') || below.startsWith("'''");
    if (!documented) {
      tips.push({ line: index + 1, kind: 'comment', text: 'Add a one-line comment above line {number} that says what this function does.', fields: { number: index + 1 } });
    }
    // Leading spaces show how deeply a line is nested.
    const indent = line.match(/^\s*/)[0].length;
    let length = 1;
    for (let next = index + 1; next < lines.length; next += 1) {
      const text = lines[next];
      if (text.trim() && text.match(/^\s*/)[0].length <= indent && !text.trim().startsWith('}')) break;
      length += 1;
    }
    if (length > LONG_FUNCTION) {
      tips.push({ line: index + 1, kind: 'length', text: 'The function on line {number} is {length} lines long. Try splitting it into smaller functions with clear names.', fields: { number: index + 1, length } });
    }
  });
  return tips;
}

// Returns { stars, tips }. Stars go from 1 to 5. Tips are short, kind sentences.
// Show one with t(tip.text, tip.fields), which translates it and fills in {name} or {number}.
export function reviewCode(code, language) {
  const lines = code.split('\n');
  const tips = [];
  for (const name of namesIn(code, language)) {
    if (isCrypticName(name)) {
      tips.push({ kind: 'name', name, text: '“{name}” is hard to understand. Try a whole word that says what it holds, like “score” or “player_name”.', fields: { name } });
    }
  }
  lines.forEach((line, index) => {
    if (line.length > LONG_LINE) {
      tips.push({ line: index + 1, kind: 'long', text: 'Line {number} is long. Break it into two lines so it is easier to read.', fields: { number: index + 1 } });
    }
    // Spaces or tabs after the last character on a line.
    if (/\S[ \t]+$/.test(line)) {
      tips.push({ line: index + 1, kind: 'space', text: 'Line {number} has extra spaces at the end.', fields: { number: index + 1 } });
    }
  });
  tips.push(...functionTips(lines, language));
  // Three or more empty lines in a row.
  const blankRun = code.match(/\n{4,}/);
  if (blankRun) tips.push({ kind: 'blank', text: 'There are many empty lines in a row. One empty line is enough between parts.' });
  const hasComment = lines.some(line => line.trim().startsWith(COMMENT_START[language]));
  if (code.trim() && !hasComment) tips.push({ kind: 'comment', text: 'Add a comment at the top that says what this program does. Emojis are welcome in comments ✨' });

  const shown = tips.slice(0, 6);
  const stars = Math.max(1, 5 - Math.min(4, Math.ceil(tips.length / 2)));
  return { stars, tips: shown };
}
