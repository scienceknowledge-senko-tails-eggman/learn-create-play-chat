# Games (`site/games/`)

**Live Site:** [https://life-in-play.vercel.app/games.html](https://life-in-play.vercel.app/games.html)

This folder holds the games. Each one is its own thing in the list: Chess, Block Battle, Color Clash, Sudoku, Solitaire, Retro consoles (RetroArch), Flash games (Ruffle), itch.io games, Roblox (with Roblox Studio), and the Godot game maker. The Listening Room and YouTube are in [Rooms](../rooms/README.md), and Cloud Apps is in [Workshop](../workshop/README.md).

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/games.html` (`#chess`, `#block-battle`, `#color-clash`, `#sudoku`, `#solitaire`, `#retroarch`, `#flash`, `#itch`, `#roblox`) | `games.html`, `games.js`, `games-table.js`, `games.css`, `games/chess-engine.js`, `games/chess-ai.js`, `games/puzzles.js`, `games/block-battle.js`, `games/block-battle-board.js`, `games/block-battle-rules.js`, `block-battle-room.js`, `games/color-clash.js`, `games/color-clash-rules.js`, `games/color-clash-cards.js`, `color-clash-table.js`, `color-clash-room.js`, `game-room.js`, `games/online-panel.js`, `games/web-tools.js`, `games/roblox.js`, `games/roblox-link.js` | Chess (with optional AI), Block Battle (alone, two on one device, or up to 8 online), Sudoku, Solitaire, 3D table view, and web games; each hash opens one game |

## Connected Backend Modules

- None of its own. Games run in the browser. Online Block Battle and Color Clash use the Work together room (`deploy/vercel/activity.js`, `community/hosted_voice.py`).

## Other Folders

- [Home](../home/README.md) · [World Atlas](../atlas/README.md) · [Explore](../explore/README.md) · [Workshop](../workshop/README.md) · [Rooms](../rooms/README.md) · [Shared Core](../shared/README.md)
