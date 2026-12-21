"""Learn and Shared: keep the subject reader and input tools available in built pages."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_hosted_assets


class SubjectReaderTests(unittest.TestCase):
    def test_reader_has_every_subject_without_fetching_scripts(self):
        preview = build_hosted_assets.subject_preview()
        lessons = json.loads((ROOT / "pillars/learn/lessons.json").read_text())
        self.assertEqual(preview.count("<details"), len(lessons))
        for lesson in lessons:
            self.assertIn(f'<summary>{lesson["subject"]}</summary>', preview)
        self.assertIn(preview, build_hosted_assets.render_vercel("sessions.html"))
        watch = (ROOT / "pillars/learn/watch.html").read_text()
        self.assertIn("<!-- Watch lessons -->", watch)
        self.assertNotIn("<script", watch)

    def test_watch_padding_uses_screen_dimensions(self):
        styles = (ROOT / "pillars/learn/watch.css").read_text()
        self.assertNotIn("(shape:", styles)
        self.assertIn("min-aspect-ratio", styles)
        self.assertIn("max-aspect-ratio", styles)

    def test_access_controls_on_each_main_pillar(self):
        for page in ("index", "sessions", "terminal", "games", "community"):
            html = build_hosted_assets.render_vercel(page + ".html")
            self.assertEqual(html.count('id="open-access-tools"'), 1)
            self.assertIn('href="./watch.html"', html)
            for setting in ("remote-navigation", "large-targets", "reading-guide", "calm-view"):
                self.assertIn(f'data-accessibility="{setting}"', html)
