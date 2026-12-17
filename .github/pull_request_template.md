## Which pillar does this change?
<!-- Check all that apply; stay focused on one pillar when possible. -->
- [ ] Home (`pillars/home/`)
- [ ] Learn (`pillars/learn/`)
- [ ] Create (`pillars/create/`)
- [ ] Play (`pillars/play/`)
- [ ] Chat (`pillars/chat/`)
- [ ] Shared Core (`pillars/shared/` — only if 2+ pillars need it)

## Summary (short & plain English)
- What changed:
- Why:

## Safety & Readability Check
- [ ] Read `AGENTS.md` and the pillar's `AGENTS.md` before editing
- [ ] No unrelated pillars or existing features were overwritten
- [ ] Names are whole English words, and the code makes sense without an AI explaining it (`python3 tools/check_names.py`)
- [ ] Verified locally (`node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, `npm run build`)
- [ ] Required GitHub checks (`Regression tests` + `SonarCloud Code Analysis`) pass before merge
