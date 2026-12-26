"""Keeps the words in every app, and the words the website asks for, complete in every language."""
import ast
import json
import pathlib
import re
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import check_translations  # noqa: E402

WORDS = json.loads((ROOT / "native/translations.json").read_text(encoding="utf-8"))
SITE = {language: check_translations.load(language) for language in check_translations.LANGUAGES}
APP_SOURCES = [
    *(path for folder in ("App", "Mac", "Shared", "PipCompanion") for path in (ROOT / "native/ios" / folder).rglob("*.swift")),
    *(ROOT / "native/android/app/src").rglob("*.kt"),
    *(ROOT / "native/desktop/src").glob("*.cjs"),
]
# Finds t("words") and t('words') with nothing worked out inside the quotes.
TRANSLATED = re.compile(r"""\bt\(\s*(["'`])((?:\\.|(?!\1)[^\\])+)\1""")


def words_in(paths):
    found = {match[2].replace("\\'", "'") for path in paths for match in TRANSLATED.finditer(path.read_text(encoding="utf-8"))}
    return {text for text in found if "${" not in text}


class AppTranslationTests(unittest.TestCase):
    def test_every_app_word_is_translated_into_every_language(self):
        catalogs = {language: {source: found.get(language, "") for source, found in WORDS.items()} for language in SITE}
        self.assertEqual(check_translations.find_problems(catalogs), [])

    def test_the_list_holds_every_word_the_apps_show(self):
        self.assertEqual(words_in(APP_SOURCES) - WORDS.keys(), set(), "Add these to native/translations.json")

    def test_apps_and_website_use_the_same_translation(self):
        for source, found in WORDS.items():
            for language, catalog in SITE.items():
                self.assertEqual(catalog.get(source, found[language]), found[language], f"{language}: {source}")

    def test_website_only_asks_for_words_it_can_translate(self):
        atlas_scripts = set((ROOT / "site/atlas").rglob("*.js"))
        ai_scripts = set((ROOT / "site/explore").glob("ai-*.js"))
        missing = words_in(set((ROOT / "site").rglob("*.js")) - atlas_scripts - ai_scripts) - SITE["es"].keys()
        # The name GitHub is the same in every language.
        self.assertEqual(missing - {"GitHub"}, set())
        # World Atlas has its own word lists.
        atlas_words = check_translations.load("es", check_translations.ATLAS_FOLDER)
        self.assertEqual(words_in(atlas_scripts) - atlas_words.keys(), set(), "Add these to prototype/i18n/atlas/*.json")
        # The AI Guide adds its own words to the words of every page.
        ai_words = check_translations.load("es", check_translations.AI_FOLDER)
        self.assertEqual(words_in(ai_scripts) - ai_words.keys() - SITE["es"].keys(), set(), "Add these to prototype/i18n/ai/*.json")

    def test_messages_about_voting_and_speed_limits_are_translated(self):
        messages = set()
        for name in ("governance.py", "town_square.py", "speed_limits.py"):
            tree = ast.parse((ROOT / "community" / name).read_text(encoding="utf-8"))
            for call in ast.walk(tree):
                # The words inside ApiError(…) and count_action(…). Sentences with a changing number are put together later.
                if isinstance(call, ast.Call) and getattr(call.func, "id", "") in ("ApiError", "count_action"):
                    messages.update(part.value for given in call.args if not isinstance(given, ast.JoinedStr)
                                    for part in ast.walk(given) if isinstance(part, ast.Constant) and " " in str(part.value))
        import speed_limits
        import town_square
        messages.update({speed_limits.TOO_FAST, f"You can share {town_square.IDEAS_PER_DAY} ideas a day. Try again tomorrow."})
        messages.update(town_square.STEWARD_ROLES.keys() | set(town_square.STEWARD_ROLES.values()))
        self.assertGreater(len(messages), 30)
        self.assertEqual(messages - SITE["es"].keys(), set(), "Add these to prototype/i18n/*.json")

    def test_every_debugger_hint_is_translated(self):
        workshop = ROOT / "site/workshop"
        hints = set()
        for name in ("code-compiler.mjs", "python-worker.js"):
            # A hint in quotes, like 'Quality · Duplicate key in this object.'
            found = re.findall(r"""(['"])(Security|Quality|Performance) · (.+?)\1""", (workshop / name).read_text(encoding="utf-8"))
            hints.update(word for _, group, hint in found for word in (group, hint))
        # A coach tip, like text: 'Line {number} is long.', and a message that ends the debug session.
        hints.update(re.findall(r"text: '([^']+)'", (workshop / "code-coach.mjs").read_text(encoding="utf-8")))
        hints.update(re.findall(r"'([A-Z][^']+\.)'", (workshop / "code-inspection.js").read_text(encoding="utf-8")))
        self.assertGreater(len(hints), 35)
        self.assertEqual(hints - SITE["es"].keys(), set(), "Add these to prototype/i18n/*.json")

    def test_apple_knows_every_language(self):
        folders = {folder.stem.removesuffix("-Hans") for folder in (ROOT / "native/ios/Languages").glob("*.lproj")}
        self.assertEqual(folders, {"en", *SITE})

    def test_release_downloads_the_words_each_app_needs(self):
        workflow = (ROOT / ".github/workflows/release-apps.yml").read_text(encoding="utf-8")
        jobs = re.split(r"(?m)^(?=  [a-z-]+:\n)", workflow)
        # These tools put the website's words into the TV and watch apps, so their jobs must download them.
        jobs_with_words = [job for job in jobs if "xcodegen generate" in job or "-Pwear=true" in job]
        self.assertEqual(len(jobs_with_words), 3)
        for job in jobs_with_words:
            self.assertRegex(job, r"sparse-checkout: \|\n(?: {12}\S+\n)* {12}prototype/i18n\n", job.splitlines()[0])


if __name__ == "__main__":
    unittest.main()
