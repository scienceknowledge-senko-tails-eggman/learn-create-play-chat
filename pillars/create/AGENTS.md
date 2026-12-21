# Create Pillar Guide (`pillars/create/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Unified embedded Media Studio (`media.html`, `media.js`, `media.css` — Drawing via Sketchpad, Images via Photopea, Video via OmniClip, combined Sound & Music via UltraBox).
- Embedded Dashboards (`dashboards.html`, `dashboards.js` — RAWGraphs, Desmos, Mermaid Live, Excalidraw, Vega Editor).
- Theme Library (`themes.html`, `theme-library.js`, `theme-library-session.js`, `community/themes.py`).
- Merged Code, Terminal & AI (`terminal.html`, `terminal.js`, `terminal-commands.mjs`, `app.js`, `helper-ai.js`, `cli.mjs`).
- Code Studio (`code-studio.js/.css`, `code-languages.mjs`, `code-coach.mjs`, `code-run.js`, `python-worker.js`): runs code only in workers (Python through Pyodide at `/vendor/pyodide/`), never with `eval`. Live co-coding goes through `deploy/vercel/activity.js` (`channel: 'code'`).
- Godot launcher wrapper (`games/godot/index.html`, `isolation.js`, `launch.js` — linked from Games → Web tools).

## Keep In Mind

1. **Keep `vercel.json` CSP `frame-src` updated** whenever adding or changing an embedded tool on `/media.html` or `/dashboards.html`.
2. **Keep `media-editor.js` intact**—`pillars/learn/uploads.js` still imports `asBase64` and `createMediaEditor` for upload attachments.
3. **Do NOT move `prototype/games/godot/editor/`**—those large binaries are served through `vercel.json` jsDelivr rewrites.
4. **Never store or log user AI API keys on the server.** Keep personal keys local or passed only as requested.

## Quick Check

```bash
node --test tests/*.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
