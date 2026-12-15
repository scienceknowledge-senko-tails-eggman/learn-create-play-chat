# Play Pillar (`pillars/play/`)

**Branch:** `pillar/play` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/games.html](https://learn-create-play-chat.vercel.app/games.html)

The **Play** pillar is for relaxing, playing, watching, and hanging out together: classic tabletop games (Chess, Sudoku, Solitaire), the shared Listening Room music player, the YouTube watch room, and sandboxed Shared Apps.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/games.html` | `games.html`, `games.js`, `games-table.js`, `games.css`, `games/chess-engine.js`, `games/chess-ai.js`, `games/puzzles.js`, `games/web-tools.js` | Chess (with optional AI), Sudoku, Solitaire, 3D table view, and web game tools |
| `/music.html` | `music.html`, `music-room.js`, `music-room.css`, `music-sources.js`, `music.js` | Listening Room for built-in tracks, local audio files, or shared music links, plus header music button |
| `/youtube.html` | `youtube.html`, `youtube.js`, `youtube-player.js`, `youtube.css` | Calm, distraction-free YouTube watch room for lesson videos or shared links |
| `/computer.html` | `computer.html`, `computer.css` (plus hosted launcher in `deploy/vercel/computer.js`) | Shared Apps launcher for Linux, Windows (Wine), and Android (Robolectric) sandboxes |

## Connected Backend Modules

- `api/launch.mjs` — Vercel Sandbox launcher and live network access policy controller for Shared Apps

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
