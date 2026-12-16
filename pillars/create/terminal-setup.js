/*
 * Create Pillar — Terminal setup instructions
 * What it does: Shows copy-ready install commands that check the installer's checksum first.
 * Branch: pillar/create (merges to main)
 * Connects to: /install-cli.sh, /install-cli.ps1, /terminal-install.json
 */
import { t } from './i18n.js';

const site = 'https://learn-create-play-chat.vercel.app';
const status = document.getElementById('terminal-setup-status');

function unixCommand(checksum) {
  const steps = [
    'set -eu', 'file=$(mktemp)', 'trap "rm -f -- \\"$file\\"" 0',
    `curl --fail --silent --show-error --proto "=https" --output "$file" "${site}/install-cli.sh"`,
    'if command -v sha256sum >/dev/null 2>&1; then hash=$(sha256sum "$file"); else hash=$(shasum -a 256 "$file"); fi',
    `[ "\${hash%% *}" = "${checksum}" ] || { printf "%s\\n" "Setup file changed. Reload the Terminal page." >&2; exit 1; }`,
    'sh "$file"',
  ];
  return `sh -c '${steps.join('; ')}'`;
}

function windowsCommand(checksum) {
  const steps = [
    '$ErrorActionPreference = "Stop"',
    '$file = Join-Path ([IO.Path]::GetTempPath()) ("lcpc-" + [guid]::NewGuid() + ".ps1")',
    `try { Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -Uri '${site}/install-cli.ps1' -OutFile $file`,
    `if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne '${checksum}') { throw 'Setup file changed. Reload the Terminal page.' }`,
    '& ([scriptblock]::Create([IO.File]::ReadAllText($file))) } finally { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }',
  ];
  return `& { ${steps.join('; ')} }`;
}

async function setup() {
  const response = await fetch('./terminal-install.json', { cache:'no-cache' });
  if (!response.ok) throw new Error('Setup commands are unavailable.');
  const manifest = await response.json();
  for (const panel of document.querySelectorAll('[data-installer]')) {
    const windows = panel.dataset.installer === 'windows';
    const checksum = manifest[windows ? 'install-cli.ps1' : 'install-cli.sh'];
    if (!/^[a-f0-9]{64}$/.test(checksum)) throw new Error('Setup commands are unavailable.');
    const field = panel.querySelector('[data-setup-command]');
    field.value = windows ? windowsCommand(checksum) : unixCommand(checksum);
    const copy = panel.querySelector('[data-copy]');
    copy.disabled = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        status.textContent = t(windows ? 'Copied. Paste into PowerShell.' : 'Copied. Paste into Terminal.');
      } catch {
        panel.querySelector('details').open = true;
        field.focus();
        field.select();
        status.textContent = t('Select and copy the setup command.');
      }
    });
  }
}

setup().catch(() => { status.textContent = t('Setup commands are unavailable. Reload the page or download the setup script.'); });
