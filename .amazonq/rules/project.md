# Amazon Q Developer Rules

Read `AGENTS.md` and `pillars/pillars.json` before modifying files.

1. Stay scoped to the requested pillar (`pillars/home/`, `pillars/learn/`, `pillars/create/`, `pillars/play/`, `pillars/chat/`) and read its `AGENTS.md`.
2. Never overwrite unrelated pillars, remove existing features, or move `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. Write plain, medium-length English names (`themeButton`, `makeElement`) and short, scannable explanations. See `docs/STYLE_GUIDE.md`.
4. Verify with `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build` before opening a PR into `main`. Never bypass required GitHub checks.
