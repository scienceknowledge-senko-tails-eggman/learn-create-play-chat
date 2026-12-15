# Contributor & AI Agent Guide (`AGENTS.md`)

Welcome! This guide is written for **both humans and AI coding agents**.
Our goal is a codebase that feels **calm, predictable, and easy to read**—especially for autistic and ADHD readers—without drowning you in rigid rules.

## 1. The Big Picture (5 Pillars + 1 Shared Core)

Every feature belongs to one of **five pillars**. All five pillars live in this repository, have their own dedicated branch, and build together into the same live website: [https://learn-create-play-chat.vercel.app/](https://learn-create-play-chat.vercel.app/).

| Pillar | Folder | Dedicated Branch | Purpose |
| --- | --- | --- | --- |
| **Home** | `pillars/home/` | `main` | Homepage, community voting & announcements, navigation, feedback, account, native downloads |
| **Learn** | `pillars/learn/` | `pillar/learn` | Lessons, live study sessions, languages, notebook/whiteboard, 3D books, uploads, religion library |
| **Create** | `pillars/create/` | `pillar/create` | Media Studio, dashboards, Godot web editor, theme library, AI task helper, terminal |
| **Play** | `pillars/play/` | `pillar/play` | Games (Chess, Sudoku, Solitaire), Listening Room, YouTube watch room, Shared Apps |
| **Chat** | `pillars/chat/` | `pillar/chat` | Community text/voice/video rooms, helper rooms, live presence, 3D Commons |
| **Shared** | `pillars/shared/` | `main` | Shared shell, themes/Look Studio, API helper, i18n, offline sync, accessibility |

Full manifest: [`pillars/pillars.json`](pillars/pillars.json).
Static CDN assets (`prototype/media/`, `prototype/i18n/`, `prototype/games/godot/editor/`) remain in `prototype/` so `vercel.json` CDN rewrites stay unbroken.

## 2. How Pillar Branches Work

- **`main`** is the live production branch that deploys to Vercel. It holds the **Home** pillar, the **Shared** core, and the latest merged work from all four other pillars.
- **`pillar/learn`**, **`pillar/create`**, **`pillar/play`**, and **`pillar/chat`** are focused working branches for each pillar.
- You can work on a pillar branch (or a short feature branch off it), then open a Pull Request into `main` so your changes go live on the shared site.
- Every pillar folder has its own short `README.md` and `AGENTS.md` explaining its exact pages, scripts, and backend files. Read that pillar's `AGENTS.md` first before making changes there.

## 3. Simple English Code Rule (Not Too Short, Not Too Long)

Write code in **plain, everyday English** that both a human scanning quickly and an AI agent reading cold can understand right away.

- **Avoid cryptic 1-2 letter names** like `sw`, `wp`, `el`, `cb`, `res2`, `tmp`.
- **Avoid bloated corporate names** like `handleUserInterfaceThemePresetSelectionClickEventCallback`.
- **Aim for the sweet spot**: `themeButton`, `wallpaperTab`, `makeElement`, `sendRequest`, `roomList`.
- **Add a short 4-line header** at the top of every main script (`What it does`, `Branch`, `Connects to`).
- **Keep comments helpful, not noisy**: explain *why* something tricky happens, not what `x = x + 1` does.

See [`docs/STYLE_GUIDE.md`](docs/STYLE_GUIDE.md) for quick examples.

## 4. Gentle Guardrails (Flexible, Not Rigid)

1. **Stay in your pillar when possible.** Put Learn features in `pillars/learn/`, Play features in `pillars/play/`, and so on.
2. **Only put code in `pillars/shared/` if 2+ pillars truly share it** (like theming, API calls, language translations, or offline sync).
3. **Keep live URLs working.** Pages are built flat into `dist/` (for example, `pillars/play/games.html` becomes `/games.html` on the live site). Use relative paths like `./games.html` and `./api.js`.
4. **Never bypass GitHub checks.** Always open a Pull Request into `main` and wait for required checks (`Regression tests` and `SonarCloud Code Analysis`) to pass before merging.
5. **Respect accessibility & calm defaults.** Keep Focus Mode, Reduce Motion, high contrast, and keyboard navigation working on every new page or dialog.

## 5. Quick Verification Commands

Run these before opening a Pull Request:

```bash
node --test tests/*.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```

If you touch build scripts or Cloudflare/GitHub Pages files, also run:

```bash
python3 tools/build_hosted_assets.py --platform cloudflare
```
