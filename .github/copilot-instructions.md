# GitHub Copilot Instructions

Read [`AGENTS.md`](../AGENTS.md) and [`pillars/pillars.json`](../pillars/pillars.json) before suggesting or editing code.

1. **Scope to one pillar:** Identify the owning pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`. Only edit `pillars/shared/` when 2+ pillars share the change.
2. **Prevent overrides:** Never overwrite unrelated files, delete existing features, or move `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. **Simple English, not verbose:** Write plain, medium-length names (`themeButton`, `sendRequest`) and short, scannable responses suitable for autistic/ADHD readers. See [`docs/STYLE_GUIDE.md`](../docs/STYLE_GUIDE.md).
4. **Verify before PR:** Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`. Never bypass required GitHub checks.
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: the owner approves in Votes, or 10 community members do. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
