/*
 * Create Pillar — Code languages
 * What it does: Lists the languages the Code Studio can run, gives each a friendly starter
 * program, and colours code (keywords, names, text, numbers, comments, emojis).
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-studio.js, ./code-run.js, tests/code-studio.test.mjs
 */

export const LANGUAGES = {
  python: {
    label: 'Python',
    hint: 'Great first language. Reads almost like English.',
    file: 'main.py',
    comment: '#',
    starter: `# 🐍 My first Python program
# Press Run (or Ctrl+Enter) to see what it does.

player_name = "Robin"
star_count = 3

# Say hello and show how many stars we have.
def greet(name, stars):
    print(f"Hello, {name}! You have {stars} stars ⭐")

greet(player_name, star_count)

# Draw a smiley on the canvas below the code.
draw.background("#1b1440")
draw.circle(200, 150, 90, "#ffd84d")
draw.circle(170, 125, 12, "#1b1440")
draw.circle(230, 125, 12, "#1b1440")
draw.emoji(200, 200, "😄", 40)
`,
  },
  javascript: {
    label: 'JavaScript',
    hint: 'The language of web pages and games.',
    file: 'main.js',
    comment: '//',
    starter: `// 🎮 My first JavaScript program
// Press Run (or Ctrl+Enter) to see what it does.

const playerName = "Robin";
let score = 0;

// Add points and say the new score.
function addPoints(points) {
  score = score + points;
  print(\`\${playerName} scored! Score: \${score} 🏆\`);
}

addPoints(10);
addPoints(5);

// Draw a rainbow of circles on the canvas.
const colors = ["#ff5ea8", "#ffb347", "#ffd84d", "#7be07b", "#5ec8ff", "#a78bfa"];
draw.background("#10162f");
colors.forEach((color, position) => {
  draw.circle(60 + position * 56, 150, 26, color);
});
`,
  },
  html: {
    label: 'HTML & CSS',
    hint: 'Build a web page and see it right away.',
    file: 'index.html',
    comment: '<!--',
    starter: `<!-- 🌈 My first web page -->
<style>
  body { font-family: sans-serif; background: #fff6e8; text-align: center; }
  h1 { color: #ff5ea8; }
  .badge { display: inline-block; padding: 8px 16px; border-radius: 99px; background: #5ec8ff; }
</style>

<h1>Hello! 👋</h1>
<p>This is my page. I can change the words and colours.</p>
<span class="badge">Level 1 coder ⭐</span>
`,
  },
};

const PYTHON_KEYWORDS = 'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield print';
const JAVASCRIPT_KEYWORDS = 'async await break case catch class const continue default delete do else export extends false finally for function if import in instanceof let new null of return switch this throw true try typeof undefined var void while yield print';

// One pattern per language. The named groups are the kinds of code, in order of priority:
// comment, text in quotes, number, keyword or name, and emoji.
const TOKEN_PATTERNS = {
  python: /(?<comment>#[^\n]*)|(?<text>"""[\s\S]*?"""|'''[\s\S]*?'''|f?"(?:\\.|[^"\\\n])*"|f?'(?:\\.|[^'\\\n])*')|(?<number>\b\d+(?:\.\d+)?\b)|(?<word>\b[A-Za-z_]\w*\b)|(?<emoji>\p{Extended_Pictographic})/gu,
  javascript: /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<text>`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?<number>\b\d+(?:\.\d+)?\b)|(?<word>\b[A-Za-z_$][\w$]*\b)|(?<emoji>\p{Extended_Pictographic})/gu,
  // HTML: comments, tags with their name, attribute values in quotes, and emoji.
  html: /(?<comment><!--[\s\S]*?-->)|(?<tag><\/?[A-Za-z][\w-]*)|(?<text>"[^"\n]*"|'[^'\n]*')|(?<emoji>\p{Extended_Pictographic})/gu,
};
const KEYWORDS = {
  python: new Set(PYTHON_KEYWORDS.split(' ')),
  javascript: new Set(JAVASCRIPT_KEYWORDS.split(' ')),
  html: new Set(),
};

export function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// Turns code into HTML with <span class="code-token-…"> around each part.
export function highlightCode(code, language) {
  const pattern = TOKEN_PATTERNS[language] || TOKEN_PATTERNS.python;
  const keywords = KEYWORDS[language] || KEYWORDS.python;
  let html = '';
  let last = 0;
  for (const match of code.matchAll(pattern)) {
    html += escapeHtml(code.slice(last, match.index));
    const [kind] = Object.entries(match.groups).find(([, value]) => value !== undefined);
    let className = kind;
    if (kind === 'word') {
      const following = code.slice(match.index + match[0].length).trimStart();
      if (keywords.has(match[0])) className = 'keyword';
      else if (following.startsWith('(')) className = 'function';
      else className = 'name';
    }
    html += `<span class="code-token-${className}">${escapeHtml(match[0])}</span>`;
    last = match.index + match[0].length;
  }
  // A trailing new line needs a space after it, or the last empty line would not show.
  return html + escapeHtml(code.slice(last)) + ' ';
}
