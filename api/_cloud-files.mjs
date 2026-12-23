/*
 * What it does: Mounts a private file drive only after the site confirms the account.
 * Branch: pillar/create
 * Connects to: launch.mjs, /api/session and deploy/apps/stream.py
 */
import { Drive } from '@vercel/sandbox';
import { createHash } from 'node:crypto';

const DRIVE_BYTES = 1024 ** 3;
const REGION = 'iad1';
const PRODUCTION_SITE = 'https://learn-create-play-chat.vercel.app';

export async function verifiedDriveName(cookie, send = fetch) {
  // Only forward the site's session cookie to a trusted deployment, never a supplied host.
  const session = cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('one_step_session='));
  if (!session) return null;
  const site = process.env.VERCEL_ENV === 'preview' ? 'https://' + process.env.VERCEL_URL : PRODUCTION_SITE;
  const response = await send(site + '/api/session', {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: { Cookie: session, Origin: site, 'Content-Type': 'application/json', 'X-LCPC-Request': '1' },
    body: '{}',
  });
  if (!response.ok) throw new Error('Account check failed');
  const { account, scope } = await response.json();
  // Account scopes are 64 lowercase hexadecimal digits.
  if (account !== true || typeof scope !== 'string' || !/^[a-f0-9]{64}$/.test(scope)) return null;
  const identity = createHash('sha256').update('cloud-files:' + scope).digest('hex');
  return 'files-' + identity.slice(0, 40);
}

export async function fileStorage(cookie, saved, verify = verifiedDriveName, drives = Drive) {
  if (!saved) return {};
  const name = await verify(cookie);
  if (!name) return { status: 401, error: 'Sign in again to open your files, or choose Temporary.' };
  const drive = await drives.getOrCreate({ name, region: REGION, maxSize: DRIVE_BYTES });
  if (drive.currentSessionId) {
    return { status: 409, error: 'Your files are in use. Close the other session and try again in a moment.' };
  }
  return { region: drive.region, mounts: { '/vercel/Cloud': drive } };
}
