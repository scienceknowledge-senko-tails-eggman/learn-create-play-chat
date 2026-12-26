## Which folder does this change?
<!-- Tick all that apply; stay focused on one folder when possible. -->
- [ ] Home (`site/home/`)
- [ ] World Atlas (`site/atlas/`)
- [ ] Explore (`site/explore/`)
- [ ] Workshop (`site/workshop/`)
- [ ] Games (`site/games/`)
- [ ] Rooms (`site/rooms/`)
- [ ] Shared Core (`site/shared/` — only if 2+ folders need it)
- [ ] Tools, tests, or docs only

## Summary (short & plain English)
- What changed for people using the site:
- Why:
- Made by: <!-- your name, or the AI tool, like "Claude Code" or "OpenAI Codex" -->

## Guidelines followed
<!-- The Regression tests check fails until the AGENTS.md box is ticked and a folder is ticked above. -->
- [ ] Read `AGENTS.md` and the folder's `AGENTS.md` before editing
- [ ] No unrelated folders or existing features were overwritten
- [ ] Names are whole English words, and the code makes sense without an AI explaining it (`python3 tools/check_names.py`)
- [ ] Verified locally (`node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, `npm run build`)
- [ ] No other open PR does the same work (`python3 tools/check_pr_overlap.py`)
- [ ] AI changes: every commit has a `Co-Authored-By:` line, and I will ask the community to vote in the Town Square only after every check passes
