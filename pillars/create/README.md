# Create Pillar (`pillars/create/`)

**Branch:** `pillar/create` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/media.html](https://learn-create-play-chat.vercel.app/media.html)

The **Create** pillar holds all creative, building, and coding tools: Media Studio (photo, audio, video), interactive dashboards, the Godot Web Editor wrapper, the Theme Library, the AI Task Helper, and the browser/CLI terminal.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/media.html` | `media.html`, `media.js`, `media-editor.js`, `media-creator.js`, `media-render-worker.js`, `media.css` | Create and edit images, beats, and videos right in the browser with offline rendering |
| `/dashboards.html` | `dashboards.html`, `dashboards.js`, `lesson-datasets.json` | Turn datasets or uploads into interactive SVG charts and tables |
| `/games/godot/` | `games/godot/index.html`, `games/godot/isolation.js`, `games/godot/launch.js` | Launches the browser-based Godot game editor (heavy WASM bundle stays in `prototype/games/godot/editor/`) |
| `/themes.html` | `themes.html`, `theme-library.js`, `theme-library-session.js`, `theme-library.css` | Browse, create, save, and share custom themes with other people |
| `/task.html` | `task.html`, `app.js`, `helper-ai.js`, `helper-ai.css`, `styles.css` | Plain-English AI task helper supporting local Ollama, LM Studio, or user API keys |
| `/terminal.html` | `terminal.html`, `terminal.js`, `terminal-commands.mjs`, `terminal-setup.js`, `terminal.css`, `cli.mjs`, `install-cli.sh`, `install-cli.ps1` | Browser playground terminal plus one-command local CLI installers |

## Connected Backend Modules

- `community/media_studio.py` — Media project storage and helpers
- `community/themes.py` — Public, private, and invite-only theme library API
- `community/helper_ai.py` — Safe helper AI routing

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
