# World Atlas Guide (`site/atlas/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- World Atlas (`atlas.html` and the `atlas*.js` scripts). [`README.md`](README.md) says what each file does.

## Rules for This Folder

- **Words:** Show every word through `t()`. Add each new sentence to all 6 files in `prototype/i18n/atlas/`, and remove sentences nobody uses.
- **Stories:** Write them in `atlas-stories.js`. Every story needs a source, and made-up examples must say so.
- **Numbers:** Never count a missing number as zero.
- **Buttons:** Give each button a `data-action` with a matching action in the scripts.
- **Check your work:** `node --test tests/atlas.test.mjs` and `python3 tools/check_translations.py`.
