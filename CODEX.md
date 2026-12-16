# ChatGPT & OpenAI Codex Instructions (`CODEX.md`)

OpenAI Codex reads [`AGENTS.md`](AGENTS.md) natively. Read [`AGENTS.md`](AGENTS.md) and [`pillars/pillars.json`](pillars/pillars.json) first before editing any code.

## Non-Negotiable Quick Rules

1. **Detect scope first:** Find the owning pillar in `pillars/pillars.json` (`home`, `learn`, `create`, `play`, `chat`, or `shared`) and read `pillars/<pillar>/AGENTS.md`.
2. **No accidental overrides:** Never overwrite unrelated pillars, remove working features, or move `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`.
3. **Plain, balanced English:** Use readable names (`themeButton`, `makeElement`)—never cryptic (`sw`, `el`) and never bloated. Keep replies short and calm for autistic/ADHD readers.
4. **Never bypass GitHub checks:** Work on a branch, run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`, then open a PR into `main` and wait for required checks (`Regression tests` + `SonarCloud Code Analysis`).
5. **AI changes need approval:** Credit yourself with a `Co-Authored-By:` line in every commit. Never merge until the `Community approval` check passes: the owner approves in Votes, or 10 community members do. Never edit the guardrail files to get around it. See `AGENTS.md` section 6.
