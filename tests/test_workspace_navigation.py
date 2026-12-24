"""Shared navigation: keep page links separate from tools across all pillars."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hosted_assets


class WorkspaceNavigationTests(unittest.TestCase):
    def test_tools_have_one_home_and_each_area_remains_reachable(self):
        for name in build_hosted_assets.PUBLIC_PAGES:
            with self.subTest(page=name):
                page = build_hosted_assets.render_vercel(name)
                bar = page.split('<div class="workspace-bar">')[1].split('<header')[0]
                header = page.split('id="workspace-header">')[1].split('</header>')[0]
                for identifier in ("workspace-sections", "workspace-jump", "workspace-topbar"):
                    self.assertIn(f'id="{identifier}"', bar)
                for identifier in ("workspace-look", "workspace-focus", "workspace-party", "workspace-tools-close"):
                    self.assertIn(f'id="{identifier}"', header)
                    self.assertEqual(page.count(f'id="{identifier}"'), 1)
                self.assertIn("workspace-apps-btn", header)
                self.assertNotIn("mobile-sheet-actions", page)
                self.assertEqual(bar.count('class="workspace-capsule-link"'), 5)
                self.assertEqual(page.count('class="mobile-tab"'), 5)

    def test_town_square_is_the_only_home_destination(self):
        for name in build_hosted_assets.PUBLIC_PAGES:
            with self.subTest(page=name):
                page = build_hosted_assets.render_vercel(name)
                sidebar = page.split('id="workspace-sidebar"', 1)[1].split('</aside>', 1)[0]
                self.assertEqual(sidebar.count('#town-square"'), 1)
                self.assertEqual(sidebar.count('Town Square</a>'), 1)
                self.assertNotIn('>Home</a>', sidebar)
                self.assertIn('Feedback</a>', sidebar)
                self.assertIn('Account</a>', sidebar)
                if name == "index.html":
                    self.assertIn('aria-current="page"', sidebar.split('Town Square</a>')[0])
                    self.assertIn('id="world-map"', page)

    def test_home_has_one_tab_per_topic_and_no_duplicate_intro_buttons(self):
        page = build_hosted_assets.render_vercel("index.html")
        intro = page.split('class="town-square-intro">')[1].split('class="town-square-tabs"')[0]
        self.assertNotIn("<a ", intro)
        for topic in ("votes", "ideas", "roadmap", "stewards", "realities", "run-your-own"):
            self.assertEqual(page.count(f'data-square-tab="{topic}"'), 1)
            self.assertEqual(page.count(f'data-square-panel="{topic}"'), 1)
