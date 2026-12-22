# Learn Pillar Guide (`pillars/learn/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Explore (`sessions.html`, `library.js`, `post-card.js`, `posts.css`): built-in topics and shared posts in one list with filters.
- Topics (`lessons.json`, `topic-page.js`, `learn-stage.js`, `topic-worlds.js`, `worlds-*.js`, `world-game.js`, `cover-<topic>.webp`, `learning-progress.js`, `discussion.js`). The 3D engine and art styles are in `../shared/art-engine.js`, `art-styles.js`, and `world-kit.js`.
- Opening any post (`post-format.js`, `post-viewer.js`, `post-files.js`, `book-view.js`).
- Live sessions and quiz rounds (`sessions.html`, `sessions.js`, `learning-round.js`, `community/practice.py`).
- Languages (`languages.html`, `language-practice.json`), Study Space (`study.html`, `study-tools.js`), 3D Books (`books.html`, `book-import.js`), and Languages & Religion tabs (`uploads.html`, `religion.html`, `religions.json`).

## Keep In Mind

1. **Always keep `lessons.json` valid** across all 3 levels (`easy`, `medium`, `hard`) and translations—`tests/test_lesson_levels.py` and `tests/test_lesson_translations.py` verify every entry. `tests/topic-models.test.mjs` plays every game; update `tests/topic-wins.json` when a game changes.
2. **Keep `vercel.json` aware of `pillars/learn/lessons.json`**—the Python API reads this file at runtime on Vercel.
3. **Quiz submissions must stay retry-safe** (`learning-round.js`) so simultaneous answers never double-score or lose progress on a temporary 503.
4. **Heavy media stays in `prototype/media/`** so jsDelivr CDN URLs keep working.

## Quick Check

```bash
node --test tests/learning-round.test.mjs tests/media-and-comments.test.mjs tests/offline.test.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
