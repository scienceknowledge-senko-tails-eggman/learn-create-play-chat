# Play Pillar Guide (`pillars/play/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Games only (`games.html`, `games.js`, `games-table.js`, `games/*`): Chess, Sudoku, Solitaire, RetroArch, Ruffle, itch.io and the Godot launcher.
- Each game has its own Play menu entry (`games.html#chess`, `#sudoku`, `#solitaire`, `#retroarch`, `#flash`, `#itch`, `games/godot/`). Keep those routes working when you add a game.
- The Listening Room, YouTube and Cloud Apps moved to the Chat pillar.

## Keep In Mind

1. **Preserve third-party licenses**, especially `pillars/play/games/CHESS-JS-LICENSE.txt`.
2. **Keep keyboard and reduced-motion support working** in games (`prefers-reduced-motion` and `[data-reduced-motion]`).

## Quick Check

```bash
node --test tests/*.mjs
npm run build
```
