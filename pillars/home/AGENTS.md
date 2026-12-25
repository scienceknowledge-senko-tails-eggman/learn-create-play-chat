# Home Pillar Guide (`pillars/home/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Main homepage (`index.html`), 4-pillar navigation cards, and optional 3D clubhouse (`clubhouse-scene.js`).
- The **island map** at the top of the homepage (`world-map.js`, `map-world.js`, `map-paths.js`): walk to Learn, Create, Play, or Chat, and collect stars. The four buttons below it always work without 3D.
- The **Town Square** right below the map (`town-square.js`, `town-square.css`, `community/town_square.py`): Votes, Ideas, Roadmap, Stewards, Realities (`community/realities.json`), and Run your own.
- Community voting, confirmation countdown, the 7-day rule, safety pauses, steward holds, protection against trolls and bots, comments, and change history (`governance.js`, `community/governance.py`).
- Homepage show/hide customizer and party sync (`homepage-customizer.js`, `community/homepage_layouts.py`).
- Public feedback (`feedback.js`), account & privacy (`account.js`), and native app installer page (`downloads.js`, `api/releases.mjs`).

## Keep In Mind

1. **Keep the homepage calm and fast.** Visitors land here first—avoid clutter, popups, or heavy blocking requests on startup.
2. **The Town Square comes first.** The community runs this site, so the Town Square stays the first thing on the homepage.
3. **Preserve the 4 pillar entry cards** (Learn, Create, Play, Chat) and keep their links pointing to the flat live URLs (`./sessions.html`, `./media.html`, `./games.html`, `./community.html`).
4. **Never change `manifest.webmanifest` or icon filenames** without checking `tools/build_vercel.mjs` and `tools/build_hosted_assets.py`.
5. **The community comes first; the owner is only a backup.** The owner can pause a change for safety, and can give a backup approval only while nobody has rejected the change. Owner rights come only from the linked GitHub account ID (`DEFAULT_OWNER_GITHUB_IDS` in `community/governance.py`), never from a handle anyone could pick. Never let a backup approval win over a community rejection. A steward has one vote; an approved moderation or security steward can only hold a vote for 24 hours, never decide it.
6. **Use plain English names** (for example `makeElement`, `renderVoterGroup`, `activeFilter`) and keep changes scoped to `pillars/home/` plus its backend modules.

## Quick Check

```bash
npm run build
PYTHONPATH=community python3 -m unittest discover -s tests
```
