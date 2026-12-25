# Create Pillar (`pillars/create/`)

**Branch:** `pillar/create` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/media.html](https://learn-create-play-chat.vercel.app/media.html)

The **Create** pillar holds the Create page (one composer for games, 3D books, whiteboards, topics, articles, and Studio scenes), the Theme Library, and unified Code, Terminal & AI with the beginner-friendly Code Studio.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/computer.html` | `computer.html`, `computer.css`, `deploy/vercel/computer.js`, `api/launch.mjs`, `deploy/apps/` | Cloud Apps runs Linux, Windows and Android with the browser editor alongside |
| `/media.html` | `media.html`, `media.js`, `media.css`, `composer.js`, `composer-room.js`, `block-editors.js`, `post-drafts.js`, `post-cover.js`, `game-maker.js`, `board.js`, `studio.js`, `studio-*.js` | Create page: make a topic, game, animation, video, picture, music, 3D book, whiteboard, article, or post, alone or together. Drafts stay on the device until saved |
| `/themes.html` | `themes.html`, `theme-library.js`, `theme-library-session.js`, `theme-library.css` | Browse, create, save, and share custom themes with other people |
| `/terminal.html` | `terminal.html`, `terminal.js`, `code-studio.js`, `code-studio.css`, `code-languages.mjs`, `code-coach.mjs`, `code-run.js`, `python-worker.js`, `terminal-commands.mjs`, `terminal-setup.js`, `terminal.css`, `app.js`, `helper-ai.js`, `helper-ai.css`, `styles.css`, `cli.mjs`, `install-cli.sh`, `install-cli.ps1` | Unified Code, Terminal & AI workspace with the Code Studio (Python, JavaScript, HTML; live co-coding through Work together), browser terminal, local CLI installers, and the AI task helper in one section |
| `/games/godot/` | `games/godot/index.html`, `games/godot/isolation.js`, `games/godot/launch.js` | Browser-based Godot game editor (opened from Games → Web tools; heavy WASM bundle stays in `prototype/games/godot/editor/`) |

## Connected Backend Modules

- `community/media_studio.py` — Turns a scene description into a safe Studio plan with the chosen AI
- `community/themes.py` — Public, private, and invite-only theme library API
- `community/helper_ai.py` — Safe helper AI routing

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)

## Compiler and debugger

Open **Tools → Compiler & debugger** on any page, or open Code Studio and expand the panel. The browser terminal accepts `compile` and `debug`. The command line installer on your computer does not control the browser editor.

- **Compile** checks the current file without executing it. Inspect Python bytecode, the JavaScript statement map, or HTML elements and CSS diagnostics. Select a message with a line number to move the cursor.
- **Debug** runs a trusted Python or JavaScript program once. It records up to 500 steps, with a 20 second run limit after startup. Stop keeps the partial recording. Side effects happen during the run. Breakpoints only navigate the replay.
- Enter line numbers separated by commas, or place the cursor and choose **Toggle at cursor**. **Continue** jumps to the next recorded match or the end. **Back**, **Step** and the slider move through the recording. When the browser provides a call stack, **Step over** skips a call and **Step out** returns to the caller. Values are shown before the recorded statement. A watch filters recorded names and never evaluates an expression.
- Each frame captures up to 20 simple bindings. Objects are summarized. JavaScript records statements in blocks, so an expression inside a single statement may have no separate step. Use **Run** for drawings and sandboxed HTML previews.
- Recordings stay in memory. Editing the source clears them. **Draft AI question** adds a diagnostic to the AI text box for review. Check for private information before sending. The usual live room still shares editor changes.
- Run `npm run check:code` to check web sources using the same parsers. Review hints are prompts to inspect code. Timings include local startup and instrumentation and cannot predict production speed.
