# Review of the first Code Studio scan

The original scan at commit `efe82be` reported 65 nested loops and five HTML assignments.
The locations below refer to that commit. Run `npm run check:code` to check the current files.

The follow-up scan still calls attention to 61 loops, including loops with new limits.
A nested loop can be necessary, particularly when drawing a grid or reading a file in chunks.
These notes record a code review. Actual performance varies by device.
No site paths or line numbers are excluded from future scans by this review.

| # | Original location | Decision |
|---|---|---|
| 1 | `pillars/shared/accessibility.js:28` | Changing a setting updates its own controls. The function runs on changes, separately from setup. |
| 2 | `pillars/shared/accessibility.js:40` | Each setting installs one listener per matching control. |
| 3 | `pillars/shared/art-engine.js:348` | Scene picking follows each hit up to its parents and returns at the first match. |
| 4 | `pillars/shared/i18n.js:58` | Translation checks three possible attributes on each matching element. |
| 5 | `pillars/shared/media-url.js:21` | Seven languages and six phrases give 42 packaged addresses. |
| 6 | `pillars/shared/offline.js:29` | The offline dialog uses fixed markup. The checker now parses fixed markup before deciding whether to warn. |
| 7 | `pillars/shared/pip-art.js:46` | The pixel brush fills each segment along its longest axis to avoid gaps. |
| 8 | `pillars/shared/scene.js:24` | The checkerboard texture visits one square per 16 pixels on each axis. |
| 9 | `pillars/shared/scene.js:383` | Picking stops at the nearest ancestor with an action. |
| 10 | `pillars/shared/theme.js:202` | The theme dialog uses fixed markup. No visitor data is inserted in the template. |
| 11 | `pillars/shared/workspace.js:273` | The filter visits each link in its own group once. Presence refreshes now preserve the link and icon. |
| 12 | `pillars/shared/workspace.js:786` | The filter buttons update on a later click. The checker now respects separate function bodies. |
| 13 | `pillars/shared/world-kit.js:111` | Rounding a mesh needs the three coordinates of each vertex. |
| 14 | `pillars/play/color-clash-table.js:167` | A room could request too many animated cards. Draw events now accept at most four, including partial draws. |
| 15 | `pillars/play/games-table.js:26` | A rook uses four corner blocks. |
| 16 | `pillars/play/games.js:420` | The columns partition a single deck. Each card is rendered once per redraw. |
| 17 | `pillars/play/games/block-battle-board.js:69` | Each preview piece has four squares. |
| 18 | `pillars/play/games/block-battle-board.js:135` | Each button needs three release events for touch, mouse and lost capture. |
| 19 | `pillars/play/games/block-battle-rules.js:170` | Each incoming row has ten columns. The game limits arrivals to eight rows per landing. |
| 20 | `pillars/play/games/block-battle.js:100` | Release visits the actions held by at most two local players. |
| 21 | `pillars/play/games/block-battle.js:105` | Held movement now skips stale repeats beyond a board width and preserves the next scheduled time. |
| 22 | `pillars/play/games/chess-ai.js:27` | Chess stops searching a reply on a tie and skips unused intermediate scores. The same moves won the search in eight comparison positions. |
| 23 | `pillars/play/games/chess-engine.js:1648` | The bundled chess library checks each character of a board row. |
| 24 | `pillars/play/games/chess-engine.js:2222` | The library walks a straight line to check for a blocking piece. |
| 25 | `pillars/play/games/chess-engine.js:2404` | A pawn has two capture directions. |
| 26 | `pillars/play/games/chess-engine.js:2422` | A sliding piece stops at a piece or the board edge. |
| 27 | `pillars/play/games/chess-engine.js:2419` | The library checks only directions legal for the piece. |
| 28 | `pillars/play/games/chess-engine.js:2844` | The library removes trailing spaces when wrapping a move list. Each successful removal shortens the text. |
| 29 | `pillars/play/games/color-clash-rules.js:29` | Deck construction follows a fixed recipe for 108 cards. |
| 30 | `pillars/play/games/color-clash-rules.js:70` | Turn selection skips departed players. The game declares a winner once only one remains. |
| 31 | `pillars/play/games/puzzles.js:175` | The hint search checks exposed cards in a single deck. |
| 32 | `pillars/learn/learning-progress.js:69` | Sync checks three formats per lesson and only sends completed entries. |
| 33 | `pillars/learn/learning-record.js:15` | Saved lists are read once under their own record section. |
| 34 | `pillars/learn/worlds-science.js:34` | The technology scene places four lights on each of 90 towers during setup. |
| 35 | `pillars/learn/worlds-science.js:41` | The scene needs one tile for each row and column of its map. |
| 36 | `pillars/learn/worlds-science.js:180` | The rover has six wheels. |
| 37 | `pillars/learn/worlds-science.js:273` | Each side of the bridge has nine cliff sections. |
| 38 | `pillars/learn/worlds-science.js:278` | Each side gets six trees. |
| 39 | `pillars/learn/worlds-science.js:294` | The bridge needs both side frames for each bay. |
| 40 | `pillars/home/town-square.js:233` | Roadmap entries belong to distinct columns. Each entry creates one list item. |
| 41 | `pillars/home/world-map.js:132` | Each direction button listens for release, cancellation and lost pointer capture. |
| 42 | `pillars/create/board.js:58` | Spray paint draws 14 dots per point. The editor limits each stroke to 600 points. |
| 43 | `pillars/create/board.js:112` | Wrapping measures successive words and resets on each new line. |
| 44 | `pillars/create/board.js:128` | The background uses a fixed 40-pixel grid. Live strokes use the cached board. |
| 45 | `pillars/create/composer-room.js:24` | Each board mark gets its own record so collaborators can edit separate marks. |
| 46 | `pillars/create/game-maker.js:62` | The map search checks four neighbors per reached cell. A set prevents duplicate visits. |
| 47 | `pillars/create/helper-ai.js:103` | The AI dialog now assigns its generated heading ID through the DOM. The template is fixed. |
| 48 | `pillars/create/studio-sound.js:102` | Music checks four drum rows per step. Project loading limits duration and tempo. |
| 49 | `pillars/create/studio-sound.js:103` | Music checks eight note rows per step within the same duration and tempo limits. |
| 50 | `pillars/create/studio-sound.js:116` | Cave layers now reuse the two-second stereo echo at the same sample rate. |
| 51 | `pillars/create/studio-sound.js:201` | Overlapping audio fades now meet at the midpoint. Duplicate and out-of-range ramp times are skipped. |
| 52 | `pillars/create/studio-sound.js:288` | Wave export uses indexed access to interleave channels without a fresh iterator per frame. |
| 53 | `pillars/create/code-coach.mjs:41` | Each language has at most three name patterns. Matching scans the editor text for each pattern. |
| 54 | `pillars/create/code-compiler.mjs:41` | Compilation skips variable collection unless debugging. Debugging stops gathering local names at the watch limit. |
| 55 | `pillars/create/code-compiler.mjs:55` | The debugger stops collecting outer names once the closest 20 are available. |
| 56 | `pillars/create/code-compiler.mjs:120` | The parser visits each child once. Repeated script warnings no longer crowd out later style errors. |
| 57 | `pillars/create/code-compiler.mjs:129` | Style text is parsed at its original source line. The notice limit applies to the combined results. |
| 58 | `pillars/chat/commons.js:307` | The Commons checks 16 candidate locations and skips the central four. |
| 59 | `pillars/chat/commons.js:387` | Style controls update only on click. Setup does not repeatedly rebuild the world. |
| 60 | `pillars/chat/music-room.js:340` | The volume handler updates the other copies only when a user changes volume. |
| 61 | `pillars/chat/music.js:23` | The background music dialog uses fixed markup. Track names are separate from the template. |
| 62 | `pillars/chat/presence.js:506` | Presence now formats each visitor once, keeps existing badges and removes only obsolete badges. |
| 63 | `deploy/vercel/activity-controls.js:104` | Each select control needs an option for each available choice. |
| 64 | `deploy/vercel/activity.js:37` | The activity panel uses fixed markup. Incoming participant data is separate. |
| 65 | `deploy/vercel/computer.js:178` | The upload deadline now covers connection, queue waits and installation. Progress updates only when the percentage changes. |
| 66 | `tools/build_vercel.mjs:84` | The build enumerates three PDF resource directories once. |
| 67 | `tools/bundle_site.mjs:63` | Each page is scanned for its own module tags. A set deduplicates entry points. |
| 68 | `tools/check_site_code.mjs:24` | The checker visits each returned notice once. |
| 69 | `tools/check_site_code.mjs:21` | The four source roots are separate. Files are checked once in their own root. |
| 70 | `tools/cleanup_vercel_deployments.mjs:99` | The cleanup tool counts each result once after a batch completes. No deletion rules changed. |
