# Create Pillar Guide (`pillars/create/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Media Studio (`media.html`, `media.js`, `media-editor.js`, `media-creator.js`, `media-render-worker.js`).
- Dashboards (`dashboards.html`, `dashboards.js`, `lesson-datasets.json`).
- Godot launcher wrapper (`games/godot/index.html`, `isolation.js`, `launch.js`).
- Theme Library (`themes.html`, `theme-library.js`, `theme-library-session.js`, `community/themes.py`).
- AI Task Helper (`task.html`, `app.js`, `helper-ai.js`) and Terminal / CLI (`terminal.html`, `terminal.js`, `terminal-commands.mjs`, `cli.mjs`).

## Keep In Mind

1. **Do NOT move `prototype/games/godot/editor/`**—those large WASM/PCK binaries are served through `vercel.json` jsDelivr rewrites.
2. **Keep `media-render-worker.js` and `cli.mjs` working standalone**, since `media-render-worker.js` runs in a Web Worker and `cli.mjs` runs in Node.js outside the browser.
3. **Never store or log user AI API keys on the server.** Keep personal keys local or passed only as requested.
4. **Keep `theme-library-session.js` compatible with `pillars/shared/theme.js`**, because the shared Look Studio links directly to `./themes.html`.

## Quick Check

```bash
node --test tests/*.mjs
npm run build
```
