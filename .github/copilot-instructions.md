# GitHub Copilot Instructions

Read [`AGENTS.md`](../AGENTS.md) and [`pillars/pillars.json`](../pillars/pillars.json) before suggesting or editing code.

1. **Scope to one pillar:** Identify the owning pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`. Only edit `pillars/shared/` when 2+ pillars share the change.
2. **Prevent overrides:** Never overwrite unrelated files, delete existing features, or move `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. **Plain words, readable alone:** Use whole English names (`closeButton`, `makeElement`)—never short forms (`btn`, `el`, `cfg`, `e`, `s`) and never bloated. A person must understand the code without asking an AI to explain it: if you would explain a name or trick in chat, rename it or add a one-line comment instead. `tools/check_names.py` checks names in the tests. Keep replies short and easy to skim for autistic/ADHD readers.
4. **Verify before PR:** Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`. Never bypass required GitHub checks.
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: the owner approves in Votes, or 10 community members do. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
6. **Follow the PR rules in `AGENTS.md` section 6:** say which guidelines you follow, fill in the PR template (`tools/check_pr_description.py` checks it), keep one open PR at a time, ask for approval only when every check is green, and never push to an approved PR without asking.
