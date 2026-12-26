# Play Pillar Guide (`pillars/play/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Games only (`games.html`, `games.js`, `games-table.js`, `game-room.js`, `block-battle-room.js`, `color-clash-room.js`, `color-clash-table.js`, `games/*`): Chess, Block Battle, Color Clash, Sudoku, Solitaire, RetroArch, Ruffle, itch.io, Roblox links and the Godot launcher.
- Each game is its own thing in `pillars/things.json` (`games.html#chess`, `#block-battle`, `#color-clash`, `#sudoku`, `#solitaire`, `#retroarch`, `#flash`, `#itch`, `#roblox`, `games/godot/`). Keep those routes working when you add a game.
- `games.html` without a hash opens Chess. It is not in the list of things, because it would repeat Chess.
- Block Battle: `games/block-battle-rules.js` (rules only, no page code), `games/block-battle-board.js` (drawing), `games/block-battle.js` (players and controls), and `block-battle-room.js` (online matches through `deploy/vercel/activity.js`).
- Color Clash: `games/color-clash-rules.js` (rules only), `games/color-clash-cards.js` (card pictures and names), `color-clash-table.js` (3D table), `games/color-clash.js` (players and buttons), and `color-clash-room.js` (online matches).
- Online games share `game-room.js` (opening a room, who is here) and `games/online-panel.js` (its buttons). Start there when you add another online game.
- The Listening Room and YouTube are in the Chat pillar. Cloud Apps is in the Create pillar.

## Keep In Mind

1. **Preserve third-party licenses**, especially `pillars/play/games/CHESS-JS-LICENSE.txt`.
2. **Keep keyboard and reduced-motion support working** in games (`prefers-reduced-motion` and `[data-reduced-motion]`).

3. **Roblox opens in Roblox.** Roblox blocks other sites from showing its games in a frame, so `games/roblox.js` only builds links to roblox.com. Do not add Roblox to `frame-src`.
4. **Test Block Battle rules without a page.** Put rule changes in `block-battle-rules.js` or `block-battle-room.js`, and add a test in `tests/block-battle.test.mjs`. Every packet from another player must be checked before use.
5. **Color Clash cards are secret.** Only the host's device has the whole game. Send each player `game.view(seat)` and nothing more, and never send the seed of the deck. Every color also has a shape, so nobody has to tell colors apart.

## Quick Check

```bash
node --test tests/*.mjs
npm run build
```
