#!/usr/bin/env node
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const production = 'https://learn-create-play-chat.vercel.app';
const site = new URL(process.env.LCPC_SITE || production);
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
if (site.origin !== production && !(loopback && site.protocol === 'http:')) {
  console.error('Use the production site or a local development server.');
  process.exit(1);
}

const directory = join(homedir(), '.learn-create-play-chat');
const filename = join(directory, loopback ? 'local-session-' + (site.port || '80') : 'session');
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
    signal: AbortSignal.timeout(25000),
  });
  const saved = response.headers.get('set-cookie')?.split(';')[0];
  if (saved?.startsWith('one_step_session=')) cookie = saved;
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) throw new Error('Run node lcpc.mjs login again.');
  if (!response.ok) throw new Error(result.error || 'The playground request failed.');
  return result;
}

async function login() {
  await request('session', {});
  const start = await request('account/device/start', {});
  console.log('Open https://github.com/login/device and enter this code');
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(start.userCode)) throw new Error('GitHub returned an invalid device code.');
  process.stdout.write(encodeURIComponent(start.userCode) + '\n');
  let delay = start.interval;
  const deadline = Date.now() + start.expiresIn * 1000;
  while (Date.now() < deadline) {
    await wait(delay * 1000);
    const result = await request('account/device/poll', { state: start.state });
    if (!result.pending) {
      if (!cookie?.startsWith('one_step_session=c_')) throw new Error('GitHub did not create a terminal session.');
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(filename, cookie, { mode: 0o600 });
      await request('presence', { section: 'cli' });
      console.log('Signed in. Run node lcpc.mjs help to see what you can do.');
      return;
    }
    delay = result.interval;
  }
  throw new Error('This sign-in code expired. Run login again.');
}

async function ask(message) {
  if (!message.trim()) throw new Error('Add a question after ask.');
  if (!process.env.LCPC_AI_URL) {
    const result = await request('helper', { provider:'local', mode:'step', language:'en', message });
    return result.reply;
  }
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

const [command = 'help', ...args] = process.argv.slice(2);
try {
  if (command === 'help') {
    console.log('node lcpc.mjs login | whoami | library [search] | notebooks | progress | ask <question> | logout');
  } else if (command === 'login') {
    await login();
  } else {
    const commands = {
      whoami: () => request('profile'),
      library: () => request('uploads?' + new URLSearchParams({ scope:'public', q:args.join(' '), sort:'newest' })),
      notebooks: () => request('study/docs'),
      progress: () => request('sync/progress', { completed:[] }),
      ask: () => ask(args.join(' ')),
      logout: async () => {
        await request('account/logout', {});
        await unlink(filename);
        return 'Signed out of the terminal.';
      },
    };
    if (!Object.hasOwn(commands,command)) throw new Error('Unknown command. Run node lcpc.mjs help.');
    cookie = await readFile(filename, 'utf8').catch(() => '');
    if (!/^one_step_session=c_[A-Za-z0-9_-]{43}$/.test(cookie)) throw new Error('Run node lcpc.mjs login first.');
    if (command !== 'logout') await request('presence', { section:'cli' });
    const result = await commands[command]();
    const output = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
    const printable = [...output].filter(character => {
      const code = character.codePointAt(0);
      return code === 9 || code === 10 || (code >= 32 && (code < 127 || code > 159));
    });
    process.stdout.write(printable.join('') + '\n');
  }
} catch (error) {
  process.stderr.write(JSON.stringify({ error:error.message }) + '\n');
  process.exitCode = 1;
}
