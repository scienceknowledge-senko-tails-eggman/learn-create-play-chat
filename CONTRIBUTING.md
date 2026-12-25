# Contributing

Thanks for helping make Learn Create Play Chat. This project is run by its community: you do not need anyone's permission to suggest, build, or even completely change something. The community decides together.

You can add an activity, share art, build a tool, fix a bug, or improve accessibility or translations. You can work by hand or with AI.

By taking part, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Not a coder?

- Share an idea in the **Ideas** tab of the [Town Square](https://learn-create-play-chat.vercel.app/#ideas). An idea with 5 supporters becomes a vote by itself.
- Suggest a change or report a bug on the [Feedback page](https://learn-create-play-chat.vercel.app/feedback.html), or [open an issue](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/issues/new/choose).
- Vote on changes and discuss them in **Votes**. Sign in with GitHub first: one GitHub account, one vote. The account must be at least 30 days old.
- Become a **steward**: help with moderation, accessibility, security, reviews, or welcoming people.
- [Run your own copy](docs/run-your-own.md) and add it to the **Realities** list.

## Before you start

1. Read [AGENTS.md](AGENTS.md). It is the main guide for people and AI tools.
2. Find which pillar owns the files you want to change in [pillars/pillars.json](pillars/pillars.json): `home`, `learn`, `create`, `play`, `chat`, or `shared`.
3. Read that pillar's `pillars/<pillar>/AGENTS.md`.
4. Follow [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md). Use whole English names (`closeButton`, not `btn`), and add a one-line comment for anything a reader would need explained.

Please do not move or edit `prototype/media/`, `prototype/i18n/`, or `prototype/games/godot/editor/`. Live links depend on them.

## Make your change

```bash
git checkout -b <pillar>/<short-name>                       # Work on a branch, never on main
npm ci --ignore-scripts                                     # Install what the project needs
node --test tests/*.mjs                                     # JavaScript tests
PYTHONPATH=community python3 -m unittest discover -s tests  # Python tests
python3 tools/check_names.py                                # Checks for short, unclear names
python3 tools/check_guides.py                               # Checks file headers and old links in guides
npm run build                                               # Build the site into dist/
```

## Open a pull request

1. Open a pull request into `main` and fill in the [pull request template](.github/pull_request_template.md). Tick the pillar you changed and the `AGENTS.md` box, or the checks fail.
2. Keep one open pull request at a time.
3. Wait for the checks to pass: `Regression tests`, `SonarCloud Code Analysis`, and `CodeQL`.
4. Ask the community to vote in the Town Square. **10 approvals** pass a change and **10 rejections** stop it. After **7 days**, a change with at least **3 voters** goes the way most of them voted. The community comes first. The person who started the project is only a **backup**: they can approve a change while nobody in the community has rejected it, so work does not stop when few people are around. One rejection cancels that backup approval. They can also use a public **safety pause** for things like leaked secrets or harmful code.
5. Reviews come from **review stewards** and anyone else who wants to help. Ask in the change's **Discuss this change** thread.

## Changes made with AI

AI-made changes are welcome and follow the same vote. End every commit with a `Co-Authored-By:` line that names the AI tool, and name the tool in the pull request. See [AGENTS.md section 6](AGENTS.md#6-ai-changes-need-approval-in-votes-guardrail) for the full rules.

## Security problems

Please do not open a public issue for a security problem. Follow the [security policy](SECURITY.md) instead.

## License

By contributing, you agree that your work is shared under the project's [MIT License](LICENSE).
