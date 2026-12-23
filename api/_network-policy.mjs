/*
 * Create Pillar — Internet rules for Cloud Apps
 * What it does: Lists the apps people can open, and blocks private networks when an app may use the internet.
 * Branch: pillar/create (merges to main)
 * Connects to: ./launch.mjs
 */
const cidr = (part1, part2, part3, part4, prefix) => `${part1}.${part2}.${part3}.${part4}/${prefix}`;

const PRIVATE_SUBNETS = Object.freeze([
  cidr(0, 0, 0, 0, 8),
  cidr(10, 0, 0, 0, 8),
  cidr(100, 64, 0, 0, 10),
  cidr(127, 0, 0, 0, 8),
  cidr(169, 254, 0, 0, 16),
  cidr(172, 16, 0, 0, 12),
  cidr(192, 0, 0, 0, 24),
  cidr(192, 168, 0, 0, 16),
  cidr(198, 18, 0, 0, 15),
  cidr(224, 0, 0, 0, 4),
  cidr(240, 0, 0, 0, 4),
]);
const PUBLIC_IPV4_CIDR = cidr(0, 0, 0, 0, 0);

const DEFAULT_ALLOWLIST_DOMAINS = Object.freeze([
  'learn-create-play-chat.vercel.app',
  'wikipedia.org',
  '*.wikipedia.org',
  'wikimedia.org',
  '*.wikimedia.org',
  'wiktionary.org',
  '*.wiktionary.org',
  'archive.org',
  '*.archive.org',
  'gutenberg.org',
  '*.gutenberg.org',
  'github.com',
  '*.github.com',
  'raw.githubusercontent.com',
  'openstreetmap.org',
  '*.openstreetmap.org',
  'open-meteo.com',
  '*.open-meteo.com',
  // F-Droid, the open-source Android app store, so people can add more apps.
  'f-droid.org',
  '*.f-droid.org',
]);

export const NETWORK_MODES = Object.freeze(['offline', 'allowlist', 'online']);

// See deploy/apps/README.md for the desktop and single-app images.
// Offline by default; apps that need the web start on the safe allowlist.
export const APP_CATALOG = Object.freeze({
  'linux-desktop': Object.freeze({ defaultNetwork: 'offline' }),
  'windows-notepad-plus-plus': Object.freeze({ defaultNetwork: 'offline' }),
  'windows-7zip': Object.freeze({ defaultNetwork: 'offline' }),
  'windows-sumatra-pdf': Object.freeze({ defaultNetwork: 'offline' }),
  'windows-winmerge': Object.freeze({ defaultNetwork: 'offline' }),
  'android-firefox': Object.freeze({ defaultNetwork: 'allowlist' }),
  'android-fdroid': Object.freeze({ defaultNetwork: 'allowlist' }),
  'android-notes': Object.freeze({ defaultNetwork: 'offline' }),
  'android-paint': Object.freeze({ defaultNetwork: 'offline' }),
  'android-calculator': Object.freeze({ defaultNetwork: 'offline' }),
  'android-dungeon': Object.freeze({ defaultNetwork: 'offline' }),
  'android-minesweeper': Object.freeze({ defaultNetwork: 'offline' }),
  'android-home': Object.freeze({ defaultNetwork: 'offline' }),
});

const DOMAIN_PATTERN = /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function parseExtraDomains(raw = '') {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const seen = new Set();
  const domains = [];
  for (const part of raw.split(',')) {
    const candidate = part.trim().toLowerCase();
    if (!candidate || seen.has(candidate) || !DOMAIN_PATTERN.test(candidate)) continue;
    seen.add(candidate);
    domains.push(candidate);
  }
  return domains;
}

export function resolveNetworkMode(app, requestedMode = 'auto', env = process.env) {
  const entry = APP_CATALOG[app];
  if (!entry) throw new RangeError('Unknown app');
  const raw = requestedMode === undefined || requestedMode === null || requestedMode === ''
    ? 'auto'
    : requestedMode;
  if (typeof raw !== 'string') throw new RangeError('Invalid network mode');
  const mode = raw === 'auto' ? entry.defaultNetwork : raw;
  if (!NETWORK_MODES.includes(mode)) throw new RangeError('Unsupported network mode');
  if (mode === 'online' && env?.SHARED_APPS_ALLOW_ONLINE === '0') {
    throw new RangeError('Public internet mode is disabled by the site administrator.');
  }
  return mode;
}

export function buildNetworkPolicy(mode, env = process.env) {
  if (mode === 'offline') return 'deny-all';
  if (mode === 'allowlist') {
    const extras = parseExtraDomains(env?.SHARED_APPS_EXTRA_DOMAINS);
    return {
      allow: [...new Set([...DEFAULT_ALLOWLIST_DOMAINS, ...extras])],
      subnets: { deny: [...PRIVATE_SUBNETS] },
    };
  }
  if (mode === 'online') {
    if (env?.SHARED_APPS_ALLOW_ONLINE === '0') {
      throw new RangeError('Public internet mode is disabled by the site administrator.');
    }
    return {
      subnets: {
        allow: [PUBLIC_IPV4_CIDR],
        deny: [...PRIVATE_SUBNETS],
      },
    };
  }
  throw new RangeError('Unsupported network mode');
}

export { DEFAULT_ALLOWLIST_DOMAINS, PRIVATE_SUBNETS };
