# Home Pillar Guide (`pillars/home/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Main homepage (`index.html`), 4-pillar navigation cards, and optional 3D clubhouse (`clubhouse-scene.js`).
- Community voting, announcements, confirmation countdown, and change history (`governance.js`, `community/governance.py`).
- Homepage show/hide customizer and party sync (`homepage-customizer.js`, `community/homepage_layouts.py`).
- Public feedback (`feedback.js`), account & privacy (`account.js`), and native app installer page (`downloads.js`, `api/releases.mjs`).

## Keep In Mind

1. **Keep the homepage calm and fast.** Visitors land here first—avoid clutter, popups, or heavy blocking requests on startup.
2. **Preserve the 4 pillar entry cards** (Learn, Create, Play, Chat) and keep their links pointing to the flat live URLs (`./sessions.html`, `./media.html`, `./games.html`, `./community.html`).
3. **Never change `manifest.webmanifest` or icon filenames** without checking `tools/build_vercel.mjs` and `tools/build_hosted_assets.py`.
4. **Owner rights come only from the linked GitHub account ID** (`DEFAULT_OWNER_GITHUB_IDS` in `community/governance.py`), never from a handle anyone could pick.
5. **Use plain English names** (for example `makeElement`, `renderVoterGroup`, `activeFilter`) and keep changes scoped to `pillars/home/` plus its backend modules.

## Quick Check

```bash
npm run build
PYTHONPATH=community python3 -m unittest discover -s tests
```
