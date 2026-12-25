# GitHub Copilot Instructions

Read [`AGENTS.md`](../AGENTS.md) and [`pillars/pillars.json`](../pillars/pillars.json) before suggesting or editing code.

1. **Scope to one pillar:** Identify the owning pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`. Only edit `pillars/shared/` when 2+ pillars share the change.
2. **Prevent overrides:** Never overwrite unrelated files, delete existing features, or move `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. **Plain words, readable alone:** Use whole English names (`closeButton`, `makeElement`)—never short forms (`btn`, `el`, `cfg`, `e`, `s`) and never bloated. A person must understand the code without asking an AI to explain it: if you would explain a name or trick in chat, rename it or add a one-line comment instead. `tools/check_names.py` checks names in the tests. Keep replies short and easy to skim for autistic/ADHD readers.
4. **Verify before PR:** Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`. Never bypass required GitHub checks.
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: 10 community members approve in Votes, or most of 3+ voters after 7 days (one GitHub account, one vote). The community comes first; the owner is only a backup (a backup approval works while nobody has rejected the change) and can pause a change for safety. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
6. **Follow the PR rules in `AGENTS.md` section 6:** say which guidelines you follow, fill in the PR template (`tools/check_pr_description.py` checks it), run `tools/check_pr_overlap.py` to choose between updating an open PR and opening a separate one, ask for approval only when every check is green, and never push to an approved PR without asking.
