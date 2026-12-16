#!/usr/bin/env node
/*
 * Create Pillar — Playground Terminal (command line)
 * What it does: Signs in to the site and runs playground commands from a real terminal.
 * Branch: pillar/create (merges to main)
 * Connects to: ./terminal-commands.mjs (bundled to dist/cli.mjs by tools/build_vercel.mjs)
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { askPlayground, commandHelp, parseTerminalInput, runTerminalCommand } from './terminal-commands.mjs';

const production = 'https://learn-create-play-chat.vercel.app';
const site = new URL(process.env.LCPC_SITE || production);
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
if (site.origin !== production && !(loopback && site.protocol === 'http:')) {
  console.error('Use the production site or a local development server.');
  process.exit(1);
}

const directory = join(homedir(), '.learn-create-play-chat');
const filename = join(directory, loopback ? 'local-session-' + (site.port || '80') : 'session');
const verificationUrl = 'https://github.com/login/device';
let cookie;
async function request(path, body) {
  const response = await fetch(new URL('/api/' + path, site), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(path === 'helper' ? 60000 : 25000),
  });
  const saved = response.headers.get('set-cookie')?.split(';')[0];
  if (saved?.startsWith('one_step_session=')) cookie = saved;
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) throw Object.assign(new Error('Your terminal session ended. Run login again.'), { status:401 });
  if (!response.ok) throw new Error(result.error || 'The playground request failed.');
  return result;
}

function openDevicePage() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;
  const [program, ...args] = {
    darwin: ['open'], linux: ['xdg-open'], win32: ['rundll32.exe', 'url.dll,FileProtocolHandler'],
  }[process.platform] || [];
  if (!program) return;
  const browser = spawn(program, [...args, verificationUrl], { detached:true, stdio:'ignore' });
  browser.on('error', () => { /* The user can open the printed link. */ });
  browser.unref();
}

async function saveSession() {
  await mkdir(directory, { recursive:true, mode:0o700 });
  const temporary = await mkdtemp(join(directory, '.session-'));
  try {
    const credential = join(temporary, 'session');
    await writeFile(credential, cookie, { mode:0o600 });
    await rename(credential, filename);
  } finally {
    await rm(temporary, { recursive:true, force:true });
  }
}

async function login() {
  cookie = undefined;
  await request('session', {});
  const start = await request('account/device/start', {});
  console.log('Open https://github.com/login/device and enter this code');
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(start.userCode)) throw new Error('GitHub returned an invalid device code.');
  process.stdout.write(encodeURIComponent(start.userCode) + '\n');
  openDevicePage();
  let delay = start.interval;
  const deadline = Date.now() + start.expiresIn * 1000;
  while (Date.now() < deadline) {
    await wait(delay * 1000);
    const result = await request('account/device/poll', { state: start.state });
    if (!result.pending) {
      if (!cookie?.startsWith('one_step_session=c_')) throw new Error('GitHub did not create a terminal session.');
      await saveSession();
      await request('presence', { section: 'cli' });
      console.log('Signed in to Learn Create Play Chat.');
      return;
    }
    delay = result.interval;
  }
  throw new Error('This sign-in code expired. Run login again.');
}

async function ask(message) {
  if (!process.env.LCPC_AI_URL) return askPlayground(request, message);
  const url = new URL(process.env.LCPC_AI_URL);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password) {
    throw new Error('Use an HTTPS AI endpoint or a local HTTP endpoint.');
  }
  if (!process.env.LCPC_AI_MODEL) throw new Error('Set LCPC_AI_MODEL to your installed or hosted model.');
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: {
      'Content-Type':'application/json',
      ...(process.env.LCPC_AI_KEY ? { Authorization:'Bearer ' + process.env.LCPC_AI_KEY } : {}),
    },
    body: JSON.stringify({
      model:process.env.LCPC_AI_MODEL,
      messages:[
        {role:'system',content:'Help the person get started. Give one short, manageable next step.'},
        {role:'user',content:message},
      ],
      stream:false,
    }),
  });
  if (!response.ok) throw new Error('Your AI endpoint could not answer the request.');
  const result = await response.json();
  return result.choices?.[0]?.message?.content || 'Your AI endpoint returned no reply.';
}

function print(result) {
  const output = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
  const printable = [...output].filter(character => {
    const code = character.codePointAt(0);
    return code === 9 || code === 10 || (code >= 32 && (code < 127 || code > 159));
  });
  process.stdout.write(printable.join('') + '\n');
}

function printError(error) {
  process.stderr.write(JSON.stringify({ error:error.message }) + '\n');
}

async function loadSession() {
  const stored = await readFile(filename, 'utf8').catch(() => '');
  cookie = /^one_step_session=c_[A-Za-z0-9_-]{43}$/.test(stored) ? stored : undefined;
}

async function execute(command, argument) {
  if (command === 'help') {
    print(commandHelp.concat([
      ['login', 'Sign in with GitHub'], ['logout', 'Sign out of this terminal'], ['exit', 'Close the prompt'],
    ]).map(([usage, description]) => `${usage} — ${description}`).join('\n'));
  } else if (command === 'login') {
    await login();
  } else {
    if (!cookie) throw new Error('Type login to sign in with GitHub.');
    if (command === 'logout') {
      await request('account/logout', {});
      await unlink(filename);
      cookie = undefined;
      print('Signed out of the terminal.');
      return;
    }
    await request('presence', { section:'cli' });
    print(await runTerminalCommand(request, command, argument, ask));
  }
}

async function shell() {
  if (cookie) {
    try { await request('presence', { section:'cli' }); }
    catch (error) {
      if (error.status !== 401) throw error;
      cookie = undefined;
    }
  }
  if (!cookie) await login();
  print('Learn Create Play Chat. Type help for commands or exit to leave.');
  const interactive = !!(process.stdin.isTTY && process.stdout.isTTY);
  const input = createInterface({ input:process.stdin, output:process.stdout, terminal:interactive, prompt:'lcpc> ' });
  let closed = false;
  input.on('close', () => { closed = true; });
  const prompt = () => { if (interactive && !closed) input.prompt(); };
  prompt();
  for await (const line of input) {
    const [command, argument] = parseTerminalInput(line);
    if (command === 'exit') break;
    try { if (command) await execute(command, argument); }
    catch (error) { printError(error); }
    prompt();
  }
  input.close();
}

const [command = 'help', ...args] = process.argv.slice(2);
try {
  await loadSession();
  if (command === 'shell') await shell();
  else await execute(command, args.join(' '));
} catch (error) {
  printError(error);
  process.exitCode = 1;
}
