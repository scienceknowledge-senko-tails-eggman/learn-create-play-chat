# Explore Guide (`site/explore/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Explore (`sessions.html`, `library.js`, `post-card.js`, `posts.css`): built-in topics and shared posts in one list with filters.
- Topics (`lessons.json`, `topic-page.js`, `learn-stage.js`, `topic-worlds.js`, `worlds-*.js`, `world-game.js`, `cover-<topic>.webp`, `learning-progress.js`, `discussion.js`). The 3D engine and art styles are in `../shared/art-engine.js`, `art-styles.js`, and `world-kit.js`.
- Opening any post (`post-format.js`, `post-viewer.js`, `post-files.js`, `book-view.js`).
- Live sessions and quiz rounds (`sessions.html`, `sessions.js`, `learning-round.js`, `community/practice.py`).
- Study Space (`study.html`, `study-tools.js`) and 3D Books (`books.html`, `book-import.js`).
- Languages & Religion tabs (`uploads.html`). Both use `learning-games.js` (match, quiz, sentence building) and `learning-record.js` (progress saved only on the device).
  - Languages: `languages.js` (page), `language-activities.js` (games, letters, culture), `phrase-practice.js` (speak and write), `say-aloud.js` (voices), `language-practice.json` (words).
  - Religion: `religion.js` (page), `religion-activities.js` (shared ideas, festivals, quizzes), `religions.json` (traditions).
- AI Guide (`ai.html`, `ai-guide.css`). `ai-guide.js` starts the page and its 5 tabs: `ai-layers.js`, `ai-compare.js`, `ai-settings.js`, `ai-steps.js`, `ai-costs.js`. `ai-facts.js` does the sums, `ai-record.js` saves on the device only, and `ai-parts.js` has the shared pieces.
  - Facts and prices: `ai-tools.json`. Lessons, settings and steps: `ai-lessons.json`. Words: `prototype/i18n/ai/`.

## Keep In Mind

1. **Always keep `lessons.json` valid** across all 3 levels (`easy`, `medium`, `hard`) and translations—`tests/test_lesson_levels.py` and `tests/test_lesson_translations.py` verify every entry. `tests/topic-models.test.mjs` plays every game; update `tests/topic-wins.json` when a game changes.
2. **Keep `vercel.json` aware of `site/explore/lessons.json`**—the Python API reads this file at runtime on Vercel.
3. **Quiz submissions must stay retry-safe** (`learning-round.js`) so simultaneous answers never double-score or lose progress on a temporary 503.
4. **A new word needs all 7 languages** in `language-practice.json`, and a picture nobody else in its set uses. Words speak with the voice of the device.
5. **A new tradition needs every part** of the others in `religions.json`, a real source for each quote, and respectful words like "many people believe". Then add its texts to `prototype/i18n/`. `tests/languages-and-religion.test.mjs` checks both.
6. **AI prices get old.** Check each price on the company's own page, change `ai-tools.json`, then set `checked` to that day. After 60 days the page warns people. If a price comes from another website, keep `"priceFrom": "news"`. Stay neutral: tools are always in A–Z order.
7. **Heavy media stays in `prototype/media/`** so jsDelivr CDN URLs keep working.

## Quick Check

```bash
node --test tests/ai-guide.test.mjs tests/languages-and-religion.test.mjs tests/learning-round.test.mjs tests/media-and-comments.test.mjs tests/offline.test.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
