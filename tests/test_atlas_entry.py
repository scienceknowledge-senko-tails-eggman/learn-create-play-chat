"""Keep the atlas on the opening screen, even when the 3D map is off."""
from pathlib import Path
import unittest


class AtlasEntryTest(unittest.TestCase):
    def test_visible_link_before_town_square(self):
        home = Path("pillars/home/index.html").read_text(encoding="utf-8")
        opening = home.split('<main class="shell"')[0]
        self.assertIn('class="world-map-enter atlas-entry" href="./atlas.html">World Atlas</a>', opening)
        self.assertTrue(Path("pillars/learn/atlas.html").is_file())
