"""Keeps code names readable without an AI explaining them (AGENTS.md section 3)."""
import json
import pathlib
import sys
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import check_names  # noqa: E402


class PlainNamesTests(unittest.TestCase):
    def test_our_code_has_no_cryptic_names(self):
        found = [f"{path}:{line}: `{name}`" for path, line, name in check_names.find_cryptic_names()]
        self.assertEqual(found, [], "Use whole English words. Run: python3 tools/check_names.py")

    def test_short_forms_are_caught_even_inside_longer_names(self):
        for name in ("btn", "el", "e", "s", "cfg", "closeBtn", "titleEl", "rel_path", "PLACEHOLDER_HW_RE", "uaData"):
            with self.subTest(name=name):
                self.assertTrue(check_names.is_cryptic(name))

    def test_whole_words_and_known_short_names_pass(self):
        for name in ("closeButton", "relative_path", "i", "x", "id", "t", "byId", "MAX_UPLOAD_BYTES", "MB", "self"):
            with self.subTest(name=name):
                self.assertFalse(check_names.is_cryptic(name))

    def test_javascript_reader_finds_every_kind_of_name(self):
        source = "\n".join([
            "const btn = 1, ok = 2,",
            "  el = 3;",
            "function goHome(e, { a }) {}",
            "items.map((s, i) => s);",
            "for (const [k, value] of pairs) {}",
            "const plain = {",
            "  animate(p, step) {},",
            "};",
            "try {} catch (err) {}",
            "const note = 'btn el cfg'; // ctx in a comment",
        ])
        found = {name for _, name in check_names.js_names(source) if check_names.is_cryptic(name)}
        self.assertEqual(found, {"btn", "el", "e", "s", "k", "p", "err"})

    def test_javascript_reader_finds_one_name_before_an_arrow(self):
        for source in ("run(async e => e.key);", "run(e => e.key);", "const go =e=> e;", "return e => e;"):
            with self.subTest(source=source):
                self.assertEqual([name for _, name in check_names.js_names(source) if name == "e"], ["e"])
        self.assertEqual(list(check_names.js_names("functionName(first, second);")), [])

    def test_huge_strange_code_is_read_quickly(self):
        started = time.perf_counter()
        for source in ("function " + " " * 20000, "a " * 20000, "(" * 20000):
            self.assertEqual(list(check_names.js_names(source)), [])
        self.assertLess(time.perf_counter() - started, 2)

    def test_python_reader_finds_arguments_and_loop_names(self):
        source = "def load(req, *, ctx=None):\n    for idx, row in enumerate([]):\n        pass\n"
        found = {name for _, name in check_names.python_names(source) if check_names.is_cryptic(name)}
        self.assertEqual(found, {"req", "ctx", "idx"})
        source = "import numpy as np\nclass El:\n    pass\nrun = lambda *cb, **opts: 1\nmatch run:\n    case [e, *vals]:\n        pass\n"
        found = {name for _, name in check_names.python_names(source) if check_names.is_cryptic(name)}
        self.assertEqual(found, {"np", "El", "cb", "opts", "e", "vals"})

    def test_every_ai_entry_file_points_to_the_name_check(self):
        manifest = json.loads((ROOT / "pillars/pillars.json").read_text(encoding="utf-8"))
        for relative_path in manifest["aiEntryFiles"]:
            if relative_path == ".aider.conf.yml":
                continue  # Aider loads AGENTS.md and the style guide, which hold the rule.
            with self.subTest(file=relative_path):
                self.assertIn("check_names", (ROOT / relative_path).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
