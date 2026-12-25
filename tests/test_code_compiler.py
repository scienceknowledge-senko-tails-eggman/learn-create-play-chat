"""Run the Python worker's compiler with the same standard library used by Pyodide."""
import json
from pathlib import Path
import unittest

WORKER = (Path(__file__).parents[1] / 'pillars/create/python-worker.js').read_text()
HELPERS = WORKER.split('async function inspectPython', 1)[1].split('python.runPython(`', 1)[1].split('`);', 1)[0]


def inspect_source(source):
    namespace = {'_source': source}
    # Only load the project's fixed helpers. Student text stays in a separate variable.
    exec(HELPERS, namespace)
    return json.loads(namespace['_check']())


class PythonCompilerTests(unittest.TestCase):
    def test_bytecode_without_running_the_program(self):
        result = inspect_source('raise RuntimeError("must never run")')
        self.assertEqual(result['notices'], [])
        self.assertIn('RAISE_VARARGS', result['listing'])

    def test_error_location_and_review_hints(self):
        error = inspect_source('total = 3\nif :')['notices'][0]
        self.assertTrue(error['error'])
        self.assertEqual(error['line'], 2)
        hints = inspect_source('while True:\n    exec(text)')['notices']
        self.assertEqual([hint['line'] for hint in hints], [1, 2])

    def test_bounded_loop_has_no_warning_and_quality_security_checks_fire(self):
        bounded = inspect_source('while True:\n    if ready:\n        break')
        self.assertEqual(bounded['notices'], [])
        source = (
            'import os, subprocess\n'
            'def add(items=[]):\n'
            '    os.system("ls")\n'
            '    subprocess.run("ls", shell=True)\n'
            '    if items is "none":\n'
            '        return 1\n'
            '        print("unreachable")\n'
            '    try:\n'
            '        pair = {"a": 1, "a": 2}\n'
            '    except:\n'
            '        pass\n'
        )
        texts = [notice['text'] for notice in inspect_source(source)['notices']]
        self.assertTrue(any('default argument' in text for text in texts))
        self.assertTrue(any('shell text' in text for text in texts))
        self.assertTrue(any('shell=True' in text for text in texts))
        self.assertTrue(any('instead of is' in text for text in texts))
        self.assertTrue(any('never runs' in text for text in texts))
        self.assertTrue(any('Duplicate key' in text for text in texts))
        self.assertTrue(any('bare except' in text for text in texts))

    def test_display_previews_collections_without_calling_custom_repr(self):
        namespace = {'_source': 'x = 1'}
        exec(HELPERS, namespace)
        display = namespace['_display']
        self.assertEqual(display([1, 'hi', True]), "[1, 'hi', True]")
        self.assertEqual(display((2, 3)), '(2, 3)')
        self.assertEqual(display({'hp': 5}), "{'hp': 5}")

        class ExplodingRepr:
            def __repr__(self):
                raise AssertionError('must never call __repr__')

        self.assertEqual(display(ExplodingRepr()), '[object]')
        self.assertEqual(display([ExplodingRepr()]), '[[object]]')
