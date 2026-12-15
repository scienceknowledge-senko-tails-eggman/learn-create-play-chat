import json
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "prototype"
LESSONS = json.loads((ROOT / "pillars" / "learn" / "lessons.json").read_text(encoding="utf-8"))
LOCALES = ("ar", "es", "fr", "hi", "pt", "zh")


def lesson_strings(lesson):
    yield lesson["photo"]["alt"]
    for level in lesson["levels"].values():
        for field in ("title", "summary", "idea", "example", "prompt"):
            yield level[field]
        yield from level["steps"]
        for label, feedback in level["choices"]:
            yield label
            yield feedback


class LessonTranslations(unittest.TestCase):
    def test_advanced_lessons_have_translations_and_distinct_answers(self):
        for locale in LOCALES:
            path = APP / "i18n" / (locale + ".json")
            catalog = json.loads(path.read_text(encoding="utf-8"))
            for lesson in LESSONS:
                with self.subTest(locale=locale, lesson=lesson["id"]):
                    for text in lesson_strings(lesson):
                        translated = catalog[text].strip()
                        self.assertTrue(translated, text)
                        if not re.fullmatch(r"\d+( cm)?", text):
                            self.assertNotEqual(translated, text)
                    for level in lesson["levels"].values():
                        labels = [catalog[choice[0]].strip() for choice in level["choices"]]
                        self.assertEqual(len(labels), len(set(labels)))
            for text in ("Page {number}", "Page {number} of {total}"):
                self.assertCountEqual(re.findall(r"{\w+}", text), re.findall(r"{\w+}", catalog[text]))

    def test_robot_readings_are_distances_and_fraction_is_five_twelfths(self):
        lessons = {lesson["id"]: lesson for lesson in LESSONS}
        choices = lessons["robotics"]["levels"]["hard"]["choices"]
        for locale, unit in zip(LOCALES, ("سم", "cm", "cm", "सेमी", "cm", "厘米")):
            catalog = json.loads((APP / "i18n" / (locale + ".json")).read_text(encoding="utf-8"))
            for answer, _ in choices:
                self.assertIn(unit, catalog[answer], locale)
            if locale == "zh":
                math = lessons["math"]["levels"]["hard"]
                self.assertEqual(catalog[math["choices"][math["correct"]][0]], "十二分之五")
