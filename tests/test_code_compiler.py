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
