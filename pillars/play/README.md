# Play Pillar (`pillars/play/`)

**Branch:** `pillar/play` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/games.html](https://learn-create-play-chat.vercel.app/games.html)

The **Play** pillar holds the games. Each one has its own Play menu entry: Chess, Block Battle, Color Clash, Sudoku, Solitaire, Retro consoles (RetroArch), Flash games (Ruffle), itch.io games, Roblox (with Roblox Studio), and the Godot game maker. The Listening Room and YouTube are in the [Chat pillar](../chat/README.md), and Cloud Apps is in the [Create pillar](../create/README.md).

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/games.html` (`#chess`, `#block-battle`, `#color-clash`, `#sudoku`, `#solitaire`, `#retroarch`, `#flash`, `#itch`, `#roblox`) | `games.html`, `games.js`, `games-table.js`, `games.css`, `games/chess-engine.js`, `games/chess-ai.js`, `games/puzzles.js`, `games/block-battle.js`, `games/block-battle-board.js`, `games/block-battle-rules.js`, `block-battle-room.js`, `games/color-clash.js`, `games/color-clash-rules.js`, `games/color-clash-cards.js`, `color-clash-table.js`, `color-clash-room.js`, `game-room.js`, `games/online-panel.js`, `games/web-tools.js`, `games/roblox.js`, `games/roblox-link.js` | Chess (with optional AI), Block Battle (alone, two on one device, or up to 8 online), Sudoku, Solitaire, 3D table view, and web games; each hash opens one game |

## Connected Backend Modules

- None of its own. Games run in the browser. Online Block Battle and Color Clash use the Work together room (`deploy/vercel/activity.js`, `community/hosted_voice.py`).

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
