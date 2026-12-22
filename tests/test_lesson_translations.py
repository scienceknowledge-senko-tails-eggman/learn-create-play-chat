import json
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "prototype"
LESSONS = json.loads((ROOT / "pillars" / "learn" / "lessons.json").read_text(encoding="utf-8"))
LOCALES = ("ar", "es", "fr", "hi", "pt", "zh")


def lesson_strings(lesson):
    yield lesson["subject"]
    yield lesson["summary"]
    yield from lesson["frames"]
    for level in (lesson, *lesson["levels"].values()):
        for field in ("title", "idea", "prompt"):
            yield level[field]
        for label, feedback in level["choices"]:
            yield label
            yield feedback


class LessonTranslations(unittest.TestCase):
    def test_lessons_have_translations_and_distinct_answers(self):
        for locale in LOCALES:
            path = APP / "i18n" / (locale + ".json")
            catalog = json.loads(path.read_text(encoding="utf-8"))
            for lesson in LESSONS:
                with self.subTest(locale=locale, lesson=lesson["id"]):
                    for text in lesson_strings(lesson):
                        self.assertTrue(catalog.get(text, "").strip(), text)
                    for level in (lesson, *lesson["levels"].values()):
                        self.assertNotEqual(catalog[level["idea"]], level["idea"])
                        labels = [catalog[choice[0]].strip() for choice in level["choices"]]
                        self.assertEqual(len(labels), len(set(labels)))
            for text in ("Page {number}", "Page {number} of {total}"):
                self.assertCountEqual(re.findall(r"{\w+}", text), re.findall(r"{\w+}", catalog[text]))
