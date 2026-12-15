# Claude Code Instructions (`CLAUDE.md`)

Read [`AGENTS.md`](AGENTS.md) and [`pillars/pillars.json`](pillars/pillars.json) first before making any edits.

## Non-Negotiable Quick Rules

1. **Detect scope first:** Find the owning pillar in `pillars/pillars.json` (`home`, `learn`, `create`, `play`, `chat`, or `shared`) and read `pillars/<pillar>/AGENTS.md`.
2. **No accidental overrides:** Never overwrite unrelated pillars, remove working features, or touch `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. **Plain, balanced English:** Use clear names (`themeButton`, `makeElement`)—never cryptic (`sw`, `el`) and never bloated. Keep replies short and easy to skim for autistic/ADHD readers.
4. **Never bypass GitHub checks:** Work on a branch, run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`, then open a PR into `main` and wait for required checks (`Regression tests` + `SonarCloud Code Analysis`).
