"""Keep World Atlas and the AI Guide as the biggest things on the opening screen, before the full list and the Town Square."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hosted_assets


class AtlasEntryTest(unittest.TestCase):
    def test_atlas_and_ai_guide_are_the_stars_of_the_first_screen(self):
        home = build_hosted_assets.render_vercel("index.html")
        opening = home.split('class="start"')[1].split('class="things"')[0]
        for page, name in (("atlas/atlas.html", "World Atlas"), ("explore/ai.html", "AI Guide")):
            with self.subTest(name):
                self.assertIn(f'class="star-thing" href="./{Path(page).name}"', opening)
                self.assertIn(f"<strong>{name}</strong>", opening)
                self.assertTrue((ROOT / "site" / page).is_file())
        self.assertNotIn("data-star-thing=", home)


if __name__ == "__main__":
    unittest.main()
