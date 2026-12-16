---
name: Learn Create Play Chat Project Rules
description: Five-pillar scope detection, anti-override guardrails, and plain-English style
alwaysApply: true
---

Read `AGENTS.md` and `pillars/pillars.json` before making changes.

1. Detect the owning pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`.
2. Never overwrite unrelated pillars, remove working features, or move CDN bundles out of `prototype/`.
3. Keep code names and replies in plain, balanced English (never cryptic, never overly verbose). See `docs/STYLE_GUIDE.md`.
4. Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`, then open a PR into `main` without bypassing required GitHub checks.
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: the owner approves in Votes, or 10 community members do. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
