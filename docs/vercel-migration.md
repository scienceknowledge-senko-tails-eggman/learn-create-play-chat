# Vercel migration

Import this repository into a Vercel Hobby project for the personal, non-commercial site. The root `vercel.json` builds the frontend and routes `/api/*` to a Node.js Function on the same address. Vercel rebuilds the site on GitHub pushes. Visitors only open the link.

## GitHub import and configuration

1. In Vercel, choose **Add New → Project** and import `scienceknowledge-senko-tails-eggman/learn-create-play-chat`. Use **Other** as the framework preset and leave the root at the repository root. The repo supplies the build command and output directory.
2. Create a separate [Turso database](https://turso.tech/pricing) for the Vercel deployment. In Vercel **Settings → Environment Variables**, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Use a separate database for previews if you enable database access on pull request deployments.
3. Initialize the database before enabling community features. In the Turso dashboard SQL editor, run [the initial schema](../worker/migrations/0001_preview.sql) once on the empty database. Alternatively, from a trusted maintainer shell with the two Turso variables set, run `npm ci` and `npm run migrate:vercel` to apply and track the schema. Choose one method for the initial setup.
4. To enable the helper, provide an `AI_GATEWAY_API_KEY` from your Vercel project’s team. The default model is `meta/llama-3.1-8b`. If that model is unavailable on your AI Gateway tier, set `AI_GATEWAY_MODEL` to an open model currently included in your tier. The AI key is optional. Without it, community chat and comments remain available.
5. Redeploy after changing environment variables. Open `/api/health` on the generated `.vercel.app` URL and confirm it returns `{"status":"ready"}`. Then test the site with two browser profiles. Check that the guest session stays signed in across reloads, a private invite works once, a new guest cannot see older messages, and a lesson comment appears in both browsers. Test the helper with a real model if the key is configured.

The prototype starts with a new database. Existing guest sessions, chats, and other data stay on their current host. Keep credentials in the dashboard or trusted environment. [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) · [Hobby plan](https://vercel.com/docs/plans/hobby) · [AI Gateway free tier](https://vercel.com/docs/ai-gateway/pricing)

## Feature status

| Ready for a Vercel preview | Work remaining for the full move |
| --- | --- |
| Lessons, accessibility controls, language practice, scriptures, browser games and embedded web players | Verify asset and embed behavior on the Vercel domain. The large Godot editor still opens on GitHub Pages. |
| Guest sessions, shared chat, private helper rooms, invitations, hidden-room filtering and built-in lesson comments | Decide whether to import any existing community data and verify the remote database under load. |
| Open-model helper via AI Gateway | Verify real inference and restore optional personal AI providers. |
| Feedback links to GitHub Issues | Restore site-submitted feedback, with the GitHub Issues credential kept server-side. |
| Existing Python implementations remain in the repository | Port live sessions, notebooks and whiteboards, user uploads, publishing and comments to durable database and file storage. Move voice and captions to managed realtime or browser features. Move long media renders to a background job or the browser. |

Vercel Functions have bounded runtimes and request sizes, and their filesystem is ephemeral. The existing Python process, local SQLite file, stored uploads, and local caption and media workers need separate migration work. Switch the public GitHub Pages URL only after the intended Vercel features pass hosted checks. [Vercel Function limits](https://vercel.com/docs/functions/limitations)
