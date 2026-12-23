# Play Pillar Guide (`pillars/play/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Games only (`games.html`, `games.js`, `games-table.js`, `tetris-room.js`, `games/*`): Chess, Tetris, Sudoku, Solitaire, RetroArch, Ruffle, itch.io, Roblox links and the Godot launcher.
- Each game has its own Play menu entry (`games.html#chess`, `#tetris`, `#sudoku`, `#solitaire`, `#retroarch`, `#flash`, `#itch`, `#roblox`, `games/godot/`). Keep those routes working when you add a game.
- `games.html` without a hash opens Chess. It has no menu entry of its own, because it would repeat Chess.
- Tetris: `games/tetris-rules.js` (rules only, no page code), `games/tetris-board.js` (drawing), `games/tetris.js` (players and controls), and `tetris-room.js` (online matches through `deploy/vercel/activity.js`).
- The Listening Room and YouTube are in the Chat pillar. Cloud Apps is in the Create pillar.

## Keep In Mind

1. **Preserve third-party licenses**, especially `pillars/play/games/CHESS-JS-LICENSE.txt`.
2. **Keep keyboard and reduced-motion support working** in games (`prefers-reduced-motion` and `[data-reduced-motion]`).

3. **Roblox opens in Roblox.** Roblox blocks other sites from showing its games in a frame, so `games/roblox.js` only builds links to roblox.com. Do not add Roblox to `frame-src`.
4. **Test Tetris rules without a page.** Put rule changes in `tetris-rules.js` or `tetris-room.js`, and add a test in `tests/tetris.test.mjs`. Every packet from another player must be checked before use.

## Quick Check

```bash
node --test tests/*.mjs
npm run build
```
