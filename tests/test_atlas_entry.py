"""Keep the atlas as the biggest thing on the opening screen, before the full list and the Town Square."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hosted_assets


class AtlasEntryTest(unittest.TestCase):
    def test_atlas_is_the_star_of_the_first_screen(self):
        home = build_hosted_assets.render_vercel("index.html")
        opening = home.split('class="start"')[1].split('class="things"')[0]
        self.assertIn('class="star-thing" href="./atlas.html"', opening)
        self.assertIn("<strong>World Atlas</strong>", opening)
        self.assertTrue((ROOT / "pillars/learn/atlas.html").is_file())


if __name__ == "__main__":
    unittest.main()
