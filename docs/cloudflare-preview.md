# Cloudflare hosting preview

The preview runs the app pages and selected community features at one Workers address. Cloudflare serves the frontend, D1 stores preview data, and Workers AI runs the open model for the task helper. Visitors use the link in a browser.

| Available in the preview | Pending migration |
| --- | --- |
| Built-in lessons, lesson comments, language practice, and scripture reading | Uploaded subjects, posts, and their comments |
| Shared text chat and private helper rooms with single-use invitations | Voice, camera, live captions, and live learning sessions |
| “Give me one step” and “Ask me a question” using Workers AI | Personal AI providers and collaborative notebooks and whiteboards |
| Games with the existing GitHub Pages link for the Godot editor | Media Studio and direct feedback submissions to GitHub |

Preview guest names are tied to a browser cookie with a 90-day lifetime. Clearing the cookie ends access to the corresponding private rooms and author controls. New guests in a private room see messages added after they join. The helper sends the current prompt to Cloudflare for inference. Shared chats and lesson comments are visible to other preview guests. Use sample data during testing.

## Connect the GitHub repository

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/) and use the Workers Free plan. Under **Storage & databases → D1**, create a preview database named `learn-create-play-chat-preview`. Copy its database ID.
2. Replace the placeholder ID in [worker/wrangler.jsonc](../worker/wrangler.jsonc) with that database ID and commit the change to GitHub. The ID identifies the database. Keep authentication credentials in Cloudflare.
3. Under **Workers & Pages**, create a Worker named `learn-create-play-chat-preview` and connect this GitHub repository. Authorize the installation for this repository only. In **Settings → Build**, choose `main`, use `worker` as the root directory, and use the build settings below. In **My Profile → API Tokens**, add the account-level **D1 Edit** permission to the build token so the deploy command can apply migrations.
4. Open the `workers.dev` address after the build succeeds. Verify that a new browser opens the app, two browser profiles can share a chat, private invite history stays hidden, and the helper returns a real reply. Keep GitHub Pages pointing to its current site while testing the preview.

| Build setting | Value |
| --- | --- |
| Build environment variable | `NODE_VERSION=24` |
| Build command | `npm ci && npm run build` |
| Deploy command | `npx wrangler d1 migrations apply DB --remote && npm run deploy` |

The build server runs these commands on pushes to `main`. Before a broader rollout, verify the Free plan quotas under typical use and complete the remaining migrations. The preview polls text chat every ten seconds while the page is visible. It caps AI calls at one per guest per minute and 100 total per UTC day.

[Workers Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/) · [Build permissions](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [Workers AI limits and pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Developer verification

Run these commands from `worker/` to use a local D1 database.

```sh
npm ci
npm run build
npx wrangler d1 migrations apply DB --local
npm run dev -- --local
```

Workers AI needs Cloudflare access for real inference. Local browser and API checks can use a simulated AI response or verify the unavailable-service message.
