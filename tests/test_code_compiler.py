"""Run the Python worker's compiler with the same standard library used by Pyodide."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'tools'))
from check_python_code import inspect_python_source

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

        self.assertEqual(display(ExplodingRepr()), '[ExplodingRepr]')
        self.assertEqual(display([ExplodingRepr()]), '[[ExplodingRepr]]')

    def test_display_shows_fields_and_survives_huge_numbers(self):
        namespace = {'_source': 'x = 1'}
        exec(HELPERS, namespace)
        display = namespace['_display']

        class Pet:
            def __init__(self):
                self.name = 'Pip'

            def __getattribute__(self, name):
                raise AssertionError('must never call the program')

        self.assertEqual(display(Pet()), "Pet {name: 'Pip'}")
        self.assertEqual(display(10 ** 5000), '[large int]')
        self.assertEqual(display([10 ** 5000]), '[[large int]]')
        self.assertEqual(display(json), '[module]')

    def test_bytecode_includes_functions(self):
        listing = inspect_source('def add(left, right):\n    return left + right')['listing']
        self.assertRegex(listing, r'(?m)^add +\d+ +BINARY_')

    def test_loop_exits_belong_to_their_own_loop(self):
        inner = 'while True:\n    for item in items:\n        break'
        self.assertEqual([hint['line'] for hint in inspect_source(inner)['notices']], [1])
        for source in (
            'while True:\n    for item in items:\n        pass\n    else:\n        break',
            'def count():\n    while True:\n        yield 1',
        ):
            self.assertEqual(inspect_source(source)['notices'], [])

    def test_the_site_checker_and_the_compiler_agree(self):
        samples = (
            'while True:\n    while ready:\n        break',
            'while True:\n    if ready:\n        break',
            'if score is 1:\n    pass',
            'if score is None or score is True:\n    pass',
            'def add(items=[]):\n    return items\n    print(1)',
            'eval(text)\ntry:\n    go()\nexcept:\n    pass',
            'pair = {"a": 1, "a": 2}',
            'total = 1\nassert (total, "message")',
        )
        for source in samples:
            with self.subTest(source=source):
                compiled = [(hint['line'], hint['text']) for hint in inspect_source(source)['notices']]
                checked = [(hint['line'], hint['text']) for hint in inspect_python_source(source, 'main.py')]
                self.assertEqual(compiled, checked)

    def test_python_warnings_become_hints_with_a_line(self):
        hints = inspect_source('total = 1\nassert (total, "message")')['notices']
        self.assertEqual([hint['line'] for hint in hints], [2])
        self.assertTrue(hints[0]['text'].startswith('Quality'))
        self.assertNotIn('error', hints[0])
        self.assertEqual(len(inspect_source('if total is 1:\n    pass')['notices']), 1)
