---
name: Learn Create Play Chat Project Rules
description: Five-pillar scope detection, anti-override guardrails, and plain-English style
alwaysApply: true
---

Read `AGENTS.md` and `pillars/pillars.json` before making changes.

1. Detect the owning pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`.
2. Never overwrite unrelated pillars, remove working features, or move CDN bundles out of `prototype/`.
3. **Plain words, readable alone:** Use whole English names (`closeButton`, `makeElement`)—never short forms (`btn`, `el`, `cfg`, `e`, `s`) and never bloated. A person must understand the code without asking an AI to explain it: if you would explain a name or trick in chat, rename it or add a one-line comment instead. `tools/check_names.py` checks names in the tests. Keep replies short and easy to skim for autistic/ADHD readers.
4. Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`, then open a PR into `main` without bypassing required GitHub checks.
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: the owner approves in Votes, or 10 community members do. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
6. **Follow the PR rules in `AGENTS.md` section 6:** say which guidelines you follow, fill in the PR template (`tools/check_pr_description.py` checks it), keep one open PR at a time, ask for approval only when every check is green, and never push to an approved PR without asking.
