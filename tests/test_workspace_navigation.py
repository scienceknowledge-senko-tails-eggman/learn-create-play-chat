"""Shared navigation: keep page links separate from tools across all pillars."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hosted_assets


class WorkspaceNavigationTests(unittest.TestCase):
    def test_bar_opens_things_and_tools_have_one_home(self):
        for name in build_hosted_assets.PUBLIC_PAGES:
            with self.subTest(page=name):
                page = build_hosted_assets.render_vercel(name)
                bar = page.split('<div class="workspace-bar">')[1].split('<header')[0]
                header = page.split('id="workspace-header">')[1].split('</header>')[0]
                for identifier in ("space-home", "space-tabs", "workspace-jump", "space-view", "workspace-topbar"):
                    self.assertIn(f'id="{identifier}"', bar)
                for identifier in ("workspace-sections", "workspace-look", "workspace-focus", "workspace-party", "workspace-tools-close"):
                    self.assertIn(f'id="{identifier}"', header)
                    self.assertEqual(page.count(f'id="{identifier}"'), 1)
                self.assertIn("workspace-apps-btn", header)
                self.assertNotIn("mobile-tab", page)
                self.assertNotIn("workspace-capsule", page)

    def test_menu_is_one_flat_list_of_every_thing(self):
        for name in build_hosted_assets.PUBLIC_PAGES:
            with self.subTest(page=name):
                page = build_hosted_assets.render_vercel(name)
                sidebar = page.split('id="workspace-sidebar"', 1)[1].split('</aside>', 1)[0]
                self.assertEqual(sidebar.count('class="nav-link"'), len(build_hosted_assets.THINGS))
                self.assertEqual(sidebar.count("<nav"), 1)
                self.assertNotIn("<details", sidebar)
                self.assertEqual(sidebar.count('data-thing="index.html#town-square"'), 1)

    def test_home_shows_every_thing_once(self):
        page = build_hosted_assets.render_vercel("index.html")
        opening = page.split('class="start"')[1].split('id="town-square"')[0]
        for thing in build_hosted_assets.THINGS:
            self.assertEqual(opening.count(f'data-thing="{thing["address"]}"'), 1, thing["address"])
        for tag, label in build_hosted_assets.TAGS.items():
            self.assertIn(f'data-tag="{tag}" aria-pressed="false">{label}</button>', opening)
        self.assertNotIn("<!--", opening)

    def test_every_thing_opens_a_real_page_with_a_real_picture(self):
        icons = (ROOT / "pillars" / "shared" / "game-icons.svg").read_text(encoding="utf-8")
        places = json.loads((ROOT / "pillars" / "pillars.json").read_text(encoding="utf-8"))["pillars"]
        addresses = [thing["address"] for thing in build_hosted_assets.THINGS]
        self.assertEqual(len(addresses), len(set(addresses)))
        for thing in build_hosted_assets.THINGS:
            with self.subTest(thing=thing["address"]):
                self.assertIn(f'<symbol id="{thing["icon"]}"', icons)
                self.assertIn(thing["address"].split("#")[0], places[thing["pillar"]]["pages"] + ["games/godot/index.html"])
                self.assertIn(thing["pillar"], places)

    def test_pages_opened_alone_lead_back_into_the_space(self):
        page = build_hosted_assets.render_vercel("music.html")
        bar = page.split('<div class="workspace-bar">')[1].split('<header')[0]
        self.assertIn("music.html", bar)
        self.assertNotIn('id="space-panes"', page)
        self.assertIn('id="space-panes"', build_hosted_assets.render_vercel("index.html"))

    def test_home_has_one_tab_per_topic_and_no_duplicate_intro_buttons(self):
        page = build_hosted_assets.render_vercel("index.html")
        intro = page.split('class="town-square-intro">')[1].split('class="town-square-tabs"')[0]
        self.assertNotIn("<a ", intro)
        for topic in ("votes", "ideas", "roadmap", "stewards", "realities", "run-your-own"):
            self.assertEqual(page.count(f'data-square-tab="{topic}"'), 1)
            self.assertEqual(page.count(f'data-square-panel="{topic}"'), 1)
