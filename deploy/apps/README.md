# Vercel app sessions

The Node function uses project OIDC and a project-scoped Ubuntu sandbox snapshot. To recreate the snapshot for another project, create a clean Ubuntu sandbox, run apt-get update and install xvfb, x11vnc, x11-apps, openbox, xfonts-base, wine and python3-websockets with sudo. Take a snapshot with expiration 0 and set snapshotId in api/launch.mjs to its ID.

The launcher exposes only the included apps. Each session receives a random single-use stream token. The browser sends it over TLS to the sandbox and uses it to authorize shutdown. Guests receive the LiveKit stream. Sandbox network egress is disabled. Sessions expire after ten minutes and consume the project's Sandbox quota.
