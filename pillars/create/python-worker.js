/*
 * Create Pillar — Python worker
 * What it does: Loads Pyodide (Python for the browser) once, then runs Code Studio programs.
 * print() output, input() answers, and draw.* shapes go back to the page as messages.
 * Branch: pillar/create (merges to main)
 * Connects to: ./code-run.js
 */

// Pyodide runs Python in the browser. On Vercel it is served through the same address
// (see vercel.json), because the site only allows scripts from itself. The worker picks the
// address itself, so a message can never point it somewhere else.
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/';
const PYODIDE_ADDRESS = ['localhost', '127.0.0.1'].includes(self.location.hostname)
  ? PYODIDE_CDN : new URL('/vendor/pyodide/', self.location.origin).href;

let python = null;
let answers = [];

// A program that prints without end waits a little between groups of messages, so the page stays usable.
// code-run.js has the same two numbers.
const GROUP_SIZE = 200;
const GROUP_MS = 50;
let groupStart = 0;
let groupCount = 0;

function send(kind, details = {}) {
  if (performance.now() - groupStart > GROUP_MS) {
    groupStart = performance.now();
    groupCount = 0;
  }
  groupCount += 1;
  if (groupCount > GROUP_SIZE) {
    while (performance.now() - groupStart <= GROUP_MS) { /* Let the page catch up. */ }
    groupStart = performance.now();
    groupCount = 1;
  }
  postMessage({ kind, ...details });
}

function drawing(shape) {
  return (...values) => send('draw', { shape, values: values.map(value => (value?.toJs ? value.toJs() : value)) });
}

async function load() {
  importScripts(PYODIDE_ADDRESS + 'pyodide.js');
  python = await self.loadPyodide({ indexURL: PYODIDE_ADDRESS });
  python.setStdout({ batched: text => send('print', { text }) });
  python.setStderr({ batched: text => send('error', { text }) });
  python.registerJsModule('draw', {
    background: drawing('background'), circle: drawing('circle'), rect: drawing('rect'),
    line: drawing('line'), text: drawing('text'), emoji: drawing('emoji'), clear: drawing('clear'),
  });
  // input() reads the answers typed in the "Answers for input()" box, one per line.
  self.lcpcNextAnswer = () => (answers.length ? answers.shift() : '');
  python.runPython(`
import builtins, draw, js, os, sys
def _lcpc_input(question=""):
    if question:
        print(question)
    return js.lcpcNextAnswer()
builtins.input = _lcpc_input
builtins.draw = draw
def _lcpc_show_unfinished_lines():
    # print("Hi", end="") has no line ending, so it needs a push to show.
    for stream in (sys.stdout, sys.stderr):
        stream.flush()
        os.fsync(stream.fileno())
`);
}

self.addEventListener('message', async event => {
  // Only the page that started this worker can talk to it; a dedicated worker gets an empty origin.
  if (event.origin && event.origin !== self.location.origin) return;
  const message = event.data || {};
  if (message.kind === 'load') {
    try {
      await load();
      send('ready');
    } catch {
      send('load-error', { text: 'Python could not load. Check your internet connection and try again.' });
    }
  } else if (message.kind === 'inspect' && python) {
    await inspectPython(message);
  } else if (message.kind === 'run' && python) {
    answers = Array.isArray(message.answers) ? message.answers.map(String) : [];
    // Each run starts fresh, so old variables never surprise anyone.
    const namespace = python.globals.get('dict')();
    // So that the common line `if __name__ == "__main__":` works.
    namespace.set('__name__', '__main__');
    try {
      await python.runPythonAsync(String(message.code), { globals: namespace })
        .finally(() => python.runPython('_lcpc_show_unfinished_lines()'));
    } catch (error) {
      // Show only the last, most useful part of a Python error.
      const lines = String(error.message || error).trim().split('\n');
      send('error', { text: lines.slice(-3).join('\n') });
    } finally {
      namespace.destroy();
    }
    send('done');
  }
});

// A fresh worker owns each inspection. Compilation never executes the student's program.
async function inspectPython(message) {
  answers = Array.isArray(message.answers) ? message.answers.map(String) : [];
  python.globals.set('_source', message.code);
  self.recordLine = (line, label, values, stack) => send('step', {
    line, label, values: JSON.parse(values), stack: JSON.parse(stack),
  });
  self.recordLimit = () => send('truncated');
  try {
    python.runPython(`
import ast, dis, json, itertools, warnings
_steps = 0
_line_count = len(_source.splitlines())
# Python refuses to write out numbers with thousands of digits, and that would stop the recording.
_LARGEST_BITS = 1000
_type_name = type.__dict__['__name__'].__get__

def _display_leaf(value, limit=60):
    if type(value) is str:
        return repr(value[:limit])
    if type(value) is int and value.bit_length() > _LARGEST_BITS:
        return '[large int]'
    if type(value) in (int, float, bool, type(None)):
        return str(value)[:limit]
    return '[' + _type_name(type(value))[:40] + ']'

def _display(value):
    if type(value) in (list, tuple):
        parts = [_display_leaf(item) for item in value[:6]]
        if len(value) > 6:
            parts.append('…')
        left, right = ('[', ']') if type(value) is list else ('(', ')')
        return (left + ', '.join(parts) + right)[:100]
    if type(value) is dict:
        pairs = [f"{_display_leaf(key)}: {_display_leaf(item)}" for key, item in itertools.islice(value.items(), 5)]
        if len(value) > 5:
            pairs.append('…')
        return ('{' + ', '.join(pairs) + '}')[:100]
    # Read the saved fields directly, so the program's own methods never run here.
    try:
        fields = object.__getattribute__(value, '__dict__')
    except AttributeError:
        fields = None
    if type(fields) is dict and fields and not issubclass(type(value), (type, type(ast), type(_display_leaf))):
        pairs = [f"{name[:40]}: {_display_leaf(item)}" for name, item in itertools.islice(fields.items(), 5) if type(name) is str]
        if len(fields) > 5:
            pairs.append('…')
        return (_type_name(type(value))[:40] + ' {' + ', '.join(pairs) + '}')[:100]
    return _display_leaf(value, 100)

def _record(frame, event, argument):
    global _steps
    if frame.f_code.co_filename != "main.py":
        return None
    if event == "line" and frame.f_lineno <= _line_count:
        _steps += 1
        if _steps > 500:
            js.recordLimit()
            sys.settrace(None)
            return None
        values = []
        for name, value in frame.f_locals.items():
            if type(name) is str and not name.startswith("__"):
                values.append([name[:100], _display(value)])
            if len(values) >= 20:
                break
        stack = []
        caller = frame
        while caller and len(stack) < 20:
            if caller.f_code.co_filename == "main.py":
                stack.append(caller.f_code.co_name)
            caller = caller.f_back
        js.recordLine(frame.f_lineno, frame.f_code.co_name, json.dumps(values), json.dumps(stack))
    return _record

def _loop_can_stop(body):
    # Each entry says whether a break there belongs to this loop. The caller of a generator decides when it stops.
    pending = [(node, True) for node in body]
    while pending:
        node, owns_break = pending.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)):
            continue
        if isinstance(node, (ast.Return, ast.Raise, ast.Yield, ast.YieldFrom)) or (owns_break and isinstance(node, ast.Break)):
            return True
        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            pending.extend((child, False) for child in node.body)
            pending.extend((child, owns_break) for child in node.orelse)
        else:
            pending.extend((child, owns_break) for child in ast.iter_child_nodes(node))
    return False

def _all_instructions(program):
    # Functions keep their own bytecode inside the program's constants.
    pending = [program]
    while pending:
        part = pending.pop(0)
        for item in dis.get_instructions(part):
            yield part.co_name, item
        pending.extend(constant for constant in part.co_consts if isinstance(constant, type(part)))

def _check():
    # Python's own warnings become hints instead of printed errors.
    with warnings.catch_warnings(record=True) as python_warnings:
        warnings.simplefilter("always")
        try:
            tree = ast.parse(_source, filename="main.py")
            program = compile(tree, "main.py", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
        except SyntaxError as error:
            return json.dumps(dict(notices=[dict(line=error.lineno, text=error.msg, error=True)]))
    # The check for "is" below already explains that one in simpler words.
    notices = [dict(line=item.lineno, text="Quality · " + str(item.message))
        for item in python_warnings if not str(item.message).startswith('"is')]
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in ("eval", "exec", "__import__"):
                notices.append(dict(line=node.lineno, text="Security · Avoid running text as code."))
            elif isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
                if node.func.value.id == "os" and node.func.attr in ("system", "popen"):
                    notices.append(dict(line=node.lineno, text="Security · Avoid running shell text directly."))
            for keyword in node.keywords:
                if keyword.arg == "shell" and isinstance(keyword.value, ast.Constant) and keyword.value.value is True:
                    notices.append(dict(line=node.lineno, text="Security · Avoid shell=True when starting commands."))
        if isinstance(node, ast.While) and isinstance(node.test, ast.Constant) and node.test.value and not _loop_can_stop(node.body):
            notices.append(dict(line=node.lineno, text="Performance · Check how this loop stops."))
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            defaults = list(node.args.defaults) + [item for item in node.args.kw_defaults if item is not None]
            if any(isinstance(item, (ast.List, ast.Dict, ast.Set)) for item in defaults):
                notices.append(dict(line=node.lineno, text="Quality · Avoid using a list, dict, or set as a default argument."))
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            notices.append(dict(line=node.lineno, text="Quality · Catch a specific error instead of bare except."))
        if isinstance(node, ast.Dict):
            seen = set()
            for key in node.keys:
                if isinstance(key, ast.Constant):
                    marker = (type(key.value), key.value)
                    if marker in seen:
                        notices.append(dict(line=key.lineno, text="Quality · Duplicate key in this dictionary."))
                    seen.add(marker)
        if isinstance(node, ast.Compare):
            for operator, target in zip(node.ops, node.comparators):
                if isinstance(operator, (ast.Is, ast.IsNot)) and isinstance(target, ast.Constant) and type(target.value) in (str, bytes, int, float, complex):
                    notices.append(dict(line=node.lineno, text="Quality · Use == instead of is when comparing text or numbers."))
        for branch_name in ("body", "orelse", "finalbody"):
            statements = getattr(node, branch_name, None)
            if isinstance(statements, list):
                for index in range(len(statements) - 1):
                    if isinstance(statements[index], (ast.Return, ast.Raise, ast.Break, ast.Continue)):
                        notices.append(dict(line=statements[index + 1].lineno, text="Quality · Code after return, raise, break, or continue never runs."))
                        break
    notices.sort(key=lambda item: item["line"])
    instructions = itertools.islice(_all_instructions(program), 500)
    listing = [f"{name}  {item.offset:4}  {item.opname}  {item.argrepr[:80]}" for name, item in instructions]
    return json.dumps(dict(notices=notices[:40], listing=chr(10).join(listing)))
`);
    const result = JSON.parse(python.runPython('_check()'));
    send('compiled', result);
    if (!message.debug || result.notices.some(notice => notice.error)) return;
    const namespace = python.globals.get('dict')();
    namespace.set('__name__', '__main__');
    try {
      // The check already listed Python's warnings, so the run does not print them again.
      python.runPython('warnings.simplefilter("ignore", SyntaxWarning)\nsys.settrace(_record)');
      // A final pass stops the interactive console from returning the last expression.
      await python.runPythonAsync(message.code + '\npass', { globals: namespace, filename: 'main.py' });
    } finally {
      python.runPython('sys.settrace(None)\n_lcpc_show_unfinished_lines()');
      namespace.destroy();
    }
  } catch (error) {
    send('error', { text: String(error.message || error).trim().split('\n').slice(-4).join('\n') });
  } finally {
    send('done');
  }
}
