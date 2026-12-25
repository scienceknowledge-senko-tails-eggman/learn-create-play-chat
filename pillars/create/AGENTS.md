# Create Pillar Guide (`pillars/create/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Create page (`media.html`, `media.js`, `media.css`): start tiles, My work, and one composer (`composer.js`, `block-editors.js`, `post-drafts.js`, `post-cover.js`). A post is a list of blocks; the format lives in `../learn/post-format.js`.
- Studio (`studio.js` and `studio-*.js`): layers and a timeline for photos, video, 3D, drawing, text, and sound. `studio-project.js` holds the rules without any page code, so test new edits there.
- Game maker (`game-maker.js`) and whiteboard (`board.js`).
- Editing one post together (`composer-room.js`) goes through `deploy/vercel/activity.js` (`channel: 'post'`).
- Theme Library (`themes.html`, `theme-library.js`, `theme-library-session.js`, `community/themes.py`).
- Merged Code, Terminal & AI (`terminal.html`, `terminal.js`, `terminal-commands.mjs`, `app.js`, `helper-ai.js`, `cli.mjs`).
- Code Studio (`code-studio.js/.css`, `code-languages.mjs`, `code-coach.mjs`, `code-run.js`, `python-worker.js`): runs code only in workers (Python through Pyodide at `/vendor/pyodide/`), never with `eval`. Live co-coding goes through `deploy/vercel/activity.js` (`channel: 'code'`).
- Cloud Apps (computer.html, computer.css, api/launch.mjs, deploy/vercel/computer.js, deploy/apps/) runs Linux, Windows and Android together. Each person has one app at a time (api/_one-app.mjs).
- Godot launcher wrapper (`games/godot/index.html`, `isolation.js`, `launch.js` — linked from Games → Web tools).

## Keep In Mind

1. **Everything on the Create page is ours.** Do not embed editors from other sites; add a block or a Studio layer instead.
2. **Names are shared with the server.** Post kinds are also in `community/uploads.py`, and scene names (styles, worlds, things) in `community/media_studio.py`. `tests/studio-and-posts.test.mjs` checks both.
3. **Do NOT move `prototype/games/godot/editor/`**—those large binaries are served through `vercel.json` jsDelivr rewrites.
4. **Never store or log user AI API keys on the server.** Keep personal keys local or passed only as requested.
5. **Never allow private network/SSRF access in Cloud Apps**—keep `api/launch.mjs` network policies blocking private subnets when public internet is enabled.
6. **Only list modern, maintained apps in Cloud Apps.** Do not add old apps just to fill the page. New apps go into the Vercel snapshot (see `deploy/apps/README.md`).

## Quick Check

```bash
node --test tests/*.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
