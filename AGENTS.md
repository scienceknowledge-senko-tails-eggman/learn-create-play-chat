# Contributor & AI Agent Guide (`AGENTS.md`)

Welcome! This is the **single source of truth** for both **humans and any AI coding agent** working on Life in Play.
Our goal is a codebase that stays **calm, predictable, and easy to read**—especially for autistic and ADHD readers—without rigid bureaucracy.

## 1. Stop & Detect Before Editing (Prevent Accidental Overrides!)

Before changing any file, always do these 4 quick checks:

1. **Read [`pillars/pillars.json`](pillars/pillars.json)** to find which pillar owns the user's request.
2. **Read that pillar's own `AGENTS.md`** (`pillars/<pillar>/AGENTS.md`) before editing files there.
3. **Check `git status` and existing features** so you never overwrite another pillar, delete working features, or revert recent changes.
4. **Stay scoped to the asked pillar.** Only edit `pillars/shared/` if 2+ pillars truly share the change.

## 2. One List of Things (Five Code Folders + Shared Core)

Live site: [https://life-in-play.vercel.app/](https://life-in-play.vercel.app/). People see **one flat list of things**, never five sections. [`pillars/things.json`](pillars/things.json) holds that list, its tags, and the ready-made pairs; the home page, menu, and search are built from it. Things open **one at a time or side by side** in the space (`pillars/shared/space.js`), and waiting things keep running. The folders below ("pillars") only say where the code lives.

| Pillar | Folder | Branch | What lives here |
| --- | --- | --- | --- |
| **Home** | `pillars/home/` | `main` | Home page (World Atlas, pairs, every thing, `Town Square` with `Votes`), `Island`, `Feedback`, `Account`, `Apps` downloads |
| **Learn** | `pillars/learn/` | `pillar/learn` | `World Atlas`, `Explore` (14 living 3D topics + everything people share, with filters), `Live quizzes`, `Study & 3D Books`, `Languages & Religion` |
| **Create** | `pillars/create/` | `pillar/create` | `Workshop` (one composer for games, 3D books, whiteboards, topics, articles and the built-in Studio for animation, video, photos and music), `Theme Library`, `Code, Terminal & AI`, `Cloud Apps` |
| **Play** | `pillars/play/` | `pillar/play` | `Games` (Chess, Block Battle, Sudoku, Solitaire, RetroArch, Ruffle, itch.io, Roblox, Godot), each its own thing in the list |
| **Chat** | `pillars/chat/` | `pillar/chat` | Unified `Community & 3D World` (open-world 3D walking + chat/voice/video rooms, helper rooms, live presence), `Listening Room`, `YouTube` |
| **Shared** | `pillars/shared/` | `main` | The space (bar, panes, focus), menu, search, Look Studio/themes, API client, i18n, offline sync, accessibility |

Heavy CDN bundles (`prototype/media/`, `prototype/i18n/`, `prototype/games/godot/editor/`) stay in `prototype/` so `vercel.json` jsDelivr rewrites never break.

## 3. Simple English Rule (Human-Readable, Never Overly Verbose)

Examples are in [`docs/STYLE_GUIDE.md`](docs/STYLE_GUIDE.md). **The read-alone test:** a person must understand the code by reading it, without asking an AI to explain it. If you would have to explain a name, a rule, or a trick in chat, the code is not done yet. Rename it or add a one-line comment in the code instead.

- **Whole words for names:** `closeButton`, `makeElement`, `sendRequest`, `relative_path`. Never short forms (`btn`, `el`, `cfg`, `ctx`, `res`, `idx`, `ua`, `e`, `s`, `a`/`b`) and never bloated (`handleUserInterfaceThemePresetClickCallback`).
  - Allowed short names: loop counters `i`/`j`, coordinates `x`/`y`/`z`, `id`, `t()` for translations, `byId()`, and the few others listed in [`tools/check_names.py`](tools/check_names.py).
- **No riddles:** split clever one-liners into named steps. Give unclear numbers a named constant (`MAX_UPLOAD_BYTES`, not `3145728`). Put a short comment above every regular expression saying what it matches.
- **Comments say why, in plain words:** explain the reason, not the line. Avoid jargon. If a technical word is needed, add a few plain words after it (for example "CORS (which sites may call this API)").
- **Commits, PRs, and replies:** short sentences, everyday words, no unexplained short forms. Say what changed for the user first.
- **File headers:** Keep a short 4-line header (`What it does`, `Branch`, `Connects to`) on every script outside `tests/`. `python3 tools/check_guides.py` checks that it is there and that headers and guides only point to real files (`tests/test_guides.py`).
- **Checked automatically:** `python3 tools/check_names.py` lists cryptic names in JavaScript and Python. The `Regression tests` check runs it (`tests/test_plain_names.py`), so a PR with cryptic names cannot merge. Fix the name; do not add it to the allowed list to get around the check.

## 4. Safe Shipping Rules (Never Bypass Checks)

1. **Work on a feature branch or pillar branch** (`pillar/learn`, `pillar/create`, `pillar/play`, `pillar/chat`), then open a **Pull Request into `main`**.
2. **Never push directly to `main` or bypass GitHub checks.** Wait for required checks (`Regression tests`, `SonarCloud Code Analysis`, and `Community approval`) to pass before merging.
3. **After merging to `main`, keep pillar branches synced (`0` ahead, `0` behind)** so GitHub stays tidy. Vercel skips building `pillar/*` branches (`vercel.json` → `git.deploymentEnabled`) to save the 100-a-day Hobby deployment limit.
4. **Respect accessibility, dark themes, & calm defaults:** Keep Focus Mode, Reduce Motion (`@media (prefers-reduced-motion: reduce)` and `[data-reduced-motion]`), High Contrast, dark theme contrast (`var(--theme-surface)` / `var(--theme-tint)` instead of hardcoded `#fff` on buttons and cards), and keyboard controls working. In scripts, check motion only with `motionIsReduced()` from `pillars/shared/motion.js`, so Reduce Motion, Look Studio "Motion: Off", and the device setting all work (checked by `tests/test_site_guardrails.py`). Whenever you add a new external iframe embed, add its domain to `vercel.json` `frame-src` (checked by `tests/test_site_guardrails.py`).

## 5. Verification Commands (Run Before Opening a PR)

```bash
node --test tests/*.mjs
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```

## 6. AI Changes Need Approval in Votes (Guardrail)

This project is run by its community, not by one person. Every pull request shows up in **Votes** in the **Town Square** on the home page. A change made with an AI agent merges only after the community approves it:

- **10 approvals** apply a change, and **10 rejections** stop it.
- **The 7-day rule:** after 7 days open, a change with at least **3 voters** goes the way most of them voted. Ties wait.
- **One GitHub account, one vote.** The account must be at least 30 days old. Limits on speed and edits, and a 24-hour hold by an approved steward, stop trolls and bots (README, "Who may do what").
- **The community comes first; the owner is only a backup.** A **backup approval** works only while nobody has rejected the change (one rejection cancels it; 10 rejections still undo a merged change). A **safety pause** (leaked secrets, malware, illegal content) needs a public reason; votes keep counting.

Rules for AI agents:

1. **Credit yourself.** End every commit with `Co-Authored-By: <AI name> <email>` and name the tool in the PR body. The `Community approval` check uses this to find AI changes.
2. **Never merge while `Community approval` is pending or failing.** Open the PR, then wait. If the PR's own files change, approvals and the 7 days start again on the same PR, and rejections stay. Bringing in only `main` keeps every vote.
   - `Community approval` is a required check on `main`. Turn on auto-merge after opening the PR (`gh pr merge <number> --auto --rebase`), so it merges by itself once the community approves, even when nobody is around. Votes start the check right away.
3. **Never weaken the guardrail.** Do not edit `.github/workflows/community-approval.yml`, `tools/community_approval.py`, the voting rules and owner settings in `community/governance.py`, `tools/check_names.py`, `tools/check_guides.py`, or `tools/check_pr_description.py` to get around it.
4. **Stop and ask** before deleting features, touching another pillar, or changing security, sign-in, or secrets.
5. **Say which guidelines you follow.** Start each task with one line, like "Read AGENTS.md and pillars/learn/AGENTS.md." Fill in the PR template ([`.github/pull_request_template.md`](.github/pull_request_template.md)): tick the pillar and the guidelines you followed. `Regression tests` fails until the pillar and the `AGENTS.md` box are ticked (`tools/check_pr_description.py`).
6. **Update an open PR or open a separate one?** Run `python3 tools/check_pr_overlap.py` first. **Update** a PR with the same goal while nobody voted yet; never open a second PR for the same work. **Separate** PRs are fine for another goal in other files, also several at once (say which to vote on first). **Wait** when a PR with the same files has votes or is approved. **Split** the approval files (rule 3) from site changes. `Regression tests` shows the same advice, and fails only for an exact copy of an older open PR.
7. **Ask for votes only when every check is green.** Wait for `Regression tests`, `SonarCloud Code Analysis`, and `CodeQL` to pass, fix any finding, and only then say "ready for the community vote in the Town Square".
8. **Never push to an approved PR without asking.** A new commit starts the approvals again. If a check fails after the community approved, stop, explain the problem in plain words, and ask before pushing a fix.
9. **Report back plainly.** When done, tell the person you work for: what changed for people using the site, the checks you ran, which guidelines you followed, and what they need to do next (if anything).

## 7. Easy to Maintain (Humans & AI)

- **One job per file.** Give it a short header comment (what it does, branch, connects to).
- **Add a test with each change**, next to similar tests in `tests/`.
- **Update `pillars/pillars.json`** when you add a page or backend module, and `pillars/things.json` when people can open it.
- **Remove dead code instead of commenting it out.** Git keeps the history.
