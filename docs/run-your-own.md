# Run your own copy

The code is free under the [MIT License](../LICENSE). Anyone can run their own copy, change anything, and share it. Nobody needs permission.

Your copy is a **reality**: another version of this site that runs at the same time, on your own free accounts. It has its own address, its own votes, and its own Town Square. It can keep the first ideas or become something completely different.

## What you need

All of these have free plans:

- a [GitHub](https://github.com/signup) account, for the code
- a [Vercel](https://vercel.com/signup) Hobby account, for the website
- a [Turso](https://turso.tech/pricing) database, for votes, chat, and saved work

Your copy uses **your** free limits, not this site's. Vercel Hobby is for personal, non-commercial projects.

## 1. Copy the code

[Fork the repository on GitHub](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/fork). Your fork is your copy of the code.

## 2. Put it online with Vercel

[Deploy to Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fscienceknowledge-senko-tails-eggman%2Flearn-create-play-chat&project-name=learn-create-play-chat&repository-name=learn-create-play-chat&env=TURSO_DATABASE_URL,TURSO_AUTH_TOKEN,ONE_STEP_GITHUB_REPOSITORY,LCPC_OWNER_GITHUB_IDS,LCPC_GITHUB_CLIENT_ID,LCPC_GITHUB_CLIENT_SECRET). This opens **your own** Vercel dashboard. There you can see every deployment, the logs, and your usage.

Or import your fork by hand: open [vercel.com/new](https://vercel.com/new), pick your fork, choose **Other**, and keep the repository root. The repository already holds the build settings.

## 3. Add the settings

In your Vercel project, open **Settings → Environment Variables** and add:

| Setting | What to put in it |
| --- | --- |
| `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` | The address and token of your new, empty Turso database. The tables are made on the first visit. |
| `ONE_STEP_GITHUB_REPOSITORY` | Your fork, like `your-name/learn-create-play-chat`. Your Votes then show your fork's pull requests and issues, not this site's. |
| `LCPC_OWNER_GITHUB_IDS` | Who may use the owner backup controls (backup approval and safety pause) on your copy: GitHub account numbers, separated by commas. **Write `none` for no owner at all.** If you leave it out, it falls back to the first project's owner. |
| `LCPC_GITHUB_CLIENT_ID` and `LCPC_GITHUB_CLIENT_SECRET` | From your own [GitHub OAuth app](https://github.com/settings/developers). Set its callback URL to `https://<your-address>/api/account/oauth/github`. People need this to sign in, and signing in is needed to vote. |
| `LCPC_GOVERNANCE_TOKEN` (optional) | A GitHub token for your fork with Contents, Issues, Pull requests, and Actions write access. With it, approved votes merge pull requests by themselves. |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (optional) | For voice and camera rooms. See [hosting on Vercel](vercel-migration.md). |

Then redeploy, and open `https://<your-address>/api/health`. A ready site shows `{"status":"ready"}`.

The `Community approval` check reads votes from a site. In your fork, open **Settings → Secrets and variables → Actions → Variables** and add `SITE_URL` with your address, so the check uses your own Town Square.

## 4. Join the Realities list

Open a pull request on [the first repository](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat) that adds your copy to [`community/realities.json`](../community/realities.json):

```json
{
  "name": "Your reality's name",
  "url": "https://your-address.vercel.app/",
  "repository": "https://github.com/your-name/learn-create-play-chat",
  "host": "Vercel Hobby",
  "summary": "One short sentence about what makes it different."
}
```

The community votes on it like any other change. Only `https` addresses and code on GitHub are shown. Keep the list in your own copy up to date too, so your visitors can switch back.

## Run it on your computer

```bash
npm ci --ignore-scripts                                     # Install what the project needs
npm run build                                               # Build the site into dist/
python3 community/server.py --port 3000                     # Start the site with its own local database
```

Then open <http://127.0.0.1:3000/>. You can also try it without installing anything in [GitHub Codespaces](https://codespaces.new/scienceknowledge-senko-tails-eggman/learn-create-play-chat), which has free hours each month.

The repository also has a [`Dockerfile`](../Dockerfile), a [`render.yaml`](../render.yaml) for Render (a paid plan), and a [Cloudflare Workers preview](cloudflare-preview.md). [More hosting options](hosting.md)

## Why the Vercel dashboard is not shared

A Vercel dashboard belongs to one account. It holds secret keys, like the database token, so sharing it would let anyone read private data or take the site down. Instead, everything that is safe to share is public:

- [every deployment](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/deployments) and its status
- [every automatic check and build](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/actions)
- the free plan usage meter on the home page

Running your own copy gives you your own dashboard.
