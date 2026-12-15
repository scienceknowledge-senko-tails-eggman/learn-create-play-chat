# JetBrains Junie Guidelines

Read [`AGENTS.md`](../AGENTS.md) and [`pillars/pillars.json`](../pillars/pillars.json) before making edits.

1. **Detect scope first:** Find the owning pillar (`home`, `learn`, `create`, `play`, `chat`, or `shared`) and read `pillars/<pillar>/AGENTS.md`.
2. **No accidental overrides:** Never modify unrelated pillars, delete working features, or move CDN assets out of `prototype/`.
3. **Plain English:** Use clear names (`themeButton`, `makeElement`) and concise responses for autistic/ADHD readers. See [`docs/STYLE_GUIDE.md`](../docs/STYLE_GUIDE.md).
4. **Verify & PR cleanly:** Run `node --test tests/*.mjs`, `PYTHONPATH=community python3 -m unittest discover -s tests`, and `npm run build`. Never bypass required GitHub checks.
