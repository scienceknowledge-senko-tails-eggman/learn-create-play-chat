# Create Pillar (`pillars/create/`)

**Branch:** `pillar/create` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/media.html](https://learn-create-play-chat.vercel.app/media.html)

The **Create** pillar holds all creative, visualization, and terminal/AI tools in four clean sections: Media Studio (embedded Drawing, Images, Video, and combined Sound & Music), Dashboards (embedded charting and visual board tools), the Theme Library, and unified Code, Terminal & AI with the beginner-friendly Code Studio.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/media.html` | `media.html`, `media.js`, `media.css` | Unified embedded studio: Drawing (Sketchpad), Images (Photopea), Video (OmniClip), and combined Sound & Music (UltraBox) |
| `/dashboards.html` | `dashboards.html`, `dashboards.js` | Embedded data & visual dashboard tools (RAWGraphs, Desmos, Mermaid Live, Excalidraw, Vega Editor) |
| `/themes.html` | `themes.html`, `theme-library.js`, `theme-library-session.js`, `theme-library.css` | Browse, create, save, and share custom themes with other people |
| `/terminal.html` | `terminal.html`, `terminal.js`, `code-studio.js`, `code-studio.css`, `code-languages.mjs`, `code-coach.mjs`, `code-run.js`, `python-worker.js`, `terminal-commands.mjs`, `terminal-setup.js`, `terminal.css`, `app.js`, `helper-ai.js`, `helper-ai.css`, `styles.css`, `cli.mjs`, `install-cli.sh`, `install-cli.ps1` | Unified Code, Terminal & AI workspace with the Code Studio (Python, JavaScript, HTML; live co-coding through Work together), browser terminal, local CLI installers, and the AI task helper in one section |
| `/games/godot/` | `games/godot/index.html`, `games/godot/isolation.js`, `games/godot/launch.js` | Browser-based Godot game editor (opened from Games → Web tools; heavy WASM bundle stays in `prototype/games/godot/editor/`) |

## Connected Backend Modules

- `community/media_studio.py` — Media project storage and helpers
- `community/themes.py` — Public, private, and invite-only theme library API
- `community/helper_ai.py` — Safe helper AI routing

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
