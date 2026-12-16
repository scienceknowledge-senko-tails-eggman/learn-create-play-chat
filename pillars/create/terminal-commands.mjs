/*
 * Create Pillar — Terminal commands
 * What it does: Parses and runs the playground commands shared by the web terminal and the CLI.
 * Branch: pillar/create (merges to main)
 * Connects to: ./cli.mjs, ./terminal.js
 */
export const commandHelp = [
  ['help', 'Show available commands'],
  ['whoami', 'Show your profile'],
  ['library [search]', 'Find public learning topics'],
  ['notebooks', 'List your notebooks and whiteboards'],
  ['progress', 'Show completed lesson steps'],
  ['ask <question>', 'Ask the AI helper for one step'],
];

export function parseTerminalInput(line) {
  const [command = '', ...words] = line.trim().split(/\s+/);
  return [command.toLowerCase(), words.join(' ')];
}

export async function askPlayground(request, message, language = 'en') {
  const result = await request('helper', { provider:'local', mode:'step', language, message });
  return result.reply;
}

export function runTerminalCommand(request, command, argument, ask) {
  const commands = {
    whoami: () => request('profile'),
    library: () => request('uploads?' + new URLSearchParams({ scope:'public', q:argument, sort:'newest' })),
    notebooks: () => request('study/docs'),
    progress: () => request('sync/progress', { completed:[] }),
    ask: () => {
      if (!argument.trim()) throw new Error('Add a question after ask.');
      return ask(argument);
    },
  };
  if (!Object.hasOwn(commands, command)) throw new Error('Unknown command. Type help to see what you can run.');
  return commands[command]();
}
