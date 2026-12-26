"""Keeps every language complete, so nobody meets a half-English page."""
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import check_translations  # noqa: E402


class TranslationTests(unittest.TestCase):
    def test_every_language_is_complete(self):
        self.assertEqual(check_translations.find_problems(), [], "Run: python3 tools/check_translations.py")

    def test_pages_with_their_own_words_are_complete_in_every_language(self):
        for folder in (check_translations.ATLAS_FOLDER, check_translations.AI_FOLDER):
            with self.subTest(folder.name):
                catalogs = {language: check_translations.load(language, folder) for language in check_translations.LANGUAGES}
                self.assertEqual(check_translations.find_problems(catalogs), [], "Run: python3 tools/check_translations.py")

    def test_mistakes_are_caught(self):
        source = "Hello {name}, open the door now. "
        good = "Hola {name}, abre la puerta ahora. "
        mistakes = {
            "no translation": "",
            "placeholders": "Hola, abre la puerta ahora. ",
            "space at the end": "Hola {name}, abre la puerta ahora.",
            "still English": "Hola {name}, open the door now. ",
        }
        self.assertEqual(check_translations.find_problems({"es": {source: good}}), [])
        for expected, translation in mistakes.items():
            with self.subTest(expected):
                problems = check_translations.find_problems({"es": {source: translation}})
                self.assertEqual(len(problems), 1)
                self.assertIn(expected, problems[0])

    def test_site_name_may_stay_in_english(self):
        self.assertFalse(check_translations.has_copied_english(
            "Run the full Learn Create Play Chat app", "Ejecuta Learn Create Play Chat completa"))


if __name__ == "__main__":
    unittest.main()
