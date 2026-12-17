"""Check navigation and JavaScript dependencies in the standalone Pages build."""
from pathlib import Path
import re
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_pages


class PagesBuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.output = Path(folder.name)
        build_pages.build(cls.output)

    def test_home_keeps_four_cards_and_the_subject_link(self):
        home = (self.output / "index.html").read_text(encoding="utf-8")
        for pillar in ("learn", "create", "play", "chat"):
            self.assertIn(f'data-destination="{pillar}"', home)
        for page in ("games", "languages", "religion"):
            self.assertIn(f'href="./{page}.html"', home)
        self.assertIn(f'href="{build_pages.SITE_URL}sessions.html#subjects"', home)

    def test_local_module_imports_exist(self):
        # Match relative JavaScript imports, including lazy imports inside functions.
        imports = re.compile(r"""(?:from\s+|import\s*\(?\s*)["'](\.[^"']+\.m?js)["']""")
        scripts = list(self.output.glob("*.js")) + list((self.output / "games").glob("*.js"))
        for script in scripts:
            for link in imports.findall(script.read_text(encoding="utf-8")):
                with self.subTest(script=script.name, link=link):
                    self.assertTrue((script.parent / link).is_file())
