"""Learn and Shared: keep the subject reader and input tools available in built pages."""
import re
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

    def test_watch_has_one_correct_answer_per_lesson(self):
        lessons = json.loads((ROOT / "pillars/learn/lessons.json").read_text())
        page = build_hosted_assets.render_watch("en")
        self.assertEqual(page.count('<strong>Correct!</strong>'), len(lessons))
        self.assertEqual(page.count('class="watch-answer"'), sum(len(lesson["choices"]) for lesson in lessons))
        self.assertNotIn("watch-answer", build_hosted_assets.subject_preview())

    def test_watch_padding_uses_screen_dimensions(self):
        styles = (ROOT / "pillars/learn/watch.css").read_text()
        self.assertNotIn("(shape:", styles)
        self.assertIn("min-aspect-ratio", styles)
        self.assertIn("max-aspect-ratio", styles)

    def test_watch_page_is_ready_in_every_language(self):
        names = re.search(r"export const languages = \{(.*?)\};", (ROOT / "pillars/shared/language-choice.js").read_text(), re.S)[1]
        self.assertEqual(build_hosted_assets.WATCH_LANGUAGES, dict(re.findall(r"(\w+): '([^']+)'", names)))
        english_words = set(re.findall(r">([^<>]*[a-z]{4}[^<>]*)<", build_hosted_assets.render_watch("en")))
        for language in build_hosted_assets.WATCH_LANGUAGES:
            page = build_hosted_assets.render_watch(language)
            self.assertNotIn("<script", page)
            self.assertNotIn("<!--", page)
            self.assertEqual(page.count("aria-current"), 1)
            self.assertEqual('dir="rtl"' in page, language == "ar")
            if language != "en":
                still_english = english_words & set(re.findall(r">([^<>]+)<", page))
                self.assertLessEqual(still_english, set(build_hosted_assets.WATCH_LANGUAGES.values()), language)
                self.assertIn(f'href="./games.html?lang={language}"', page)

    def test_access_controls_on_each_main_pillar(self):
        for page in ("index", "sessions", "terminal", "games", "community"):
            html = build_hosted_assets.render_vercel(page + ".html")
            self.assertEqual(html.count('id="open-access-tools"'), 1)
            self.assertIn('href="./watch.html"', html)
            for setting in ("remote-navigation", "large-targets", "reading-guide", "calm-view"):
                self.assertIn(f'data-accessibility="{setting}"', html)
