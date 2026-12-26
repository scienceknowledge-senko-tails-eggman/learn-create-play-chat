# Shared Core Guide (`site/shared/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules. The list of files is in [`README.md`](README.md).

## What You Own Here

- Everything that every page uses: menus, themes, the moving 3D world, sounds, languages, offline work, and `/api/` requests.
- The Work together room (`activity-loader.js` here, `deploy/vercel/activity.js` for the room itself).
- The space: `space-state.js` (the rules, no page needed), `space.js` (tabs, panes, links), `pane.js` (what a page inside the space may ask), and `space.css`.
- The menu and search are built in `tools/build_hosted_assets.py` from [`site/things.json`](../things.json). Each thing needs an address, a picture in `game-icons.svg`, tags, and a folder.

## Keep In Mind

1. **A change here reaches every page.** Only put code here when 2 or more folders need it, and check one page of each folder.
2. **Keep file names flat.** The build puts the files of every folder together, so pages import `./api.js`, not `../shared/api.js`. Two files must never share a name.
3. **Keep pages fast.** `site.js` runs on every page. Load big features only when someone opens them.
4. **Ask `motionIsReduced()` before you animate anything**, and rest while the tab is hidden.
5. **Theme colors live in two places.** Change `theme.js` and `boot-appearance.js` together (`tests/test_site_guardrails.py` checks this).
6. **Rooms are shared by many features.** In `deploy/vercel/activity.js`, give each feature its own packet names (`code-`, `block-battle-`, `color-clash-`) and check every packet, because other people's browsers send them.

7. **Waiting things keep running.** A page in the space is hidden, not closed. Use `inSpace` and `whenShownChanges()` from `pane.js` to rest heavy work, never to lose what someone was doing.

## Quick Check

```bash
node --test tests/*.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
