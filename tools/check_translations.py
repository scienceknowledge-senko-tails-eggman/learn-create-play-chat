"""
Tools — Translation check
What it does: Finds missing translations, broken {placeholders}, lost spaces, and English sentences left inside other languages.
Branch: main
Connects to: prototype/i18n/*.json, prototype/i18n/atlas/*.json, prototype/i18n/ai/*.json, tests/test_translations.py, site/shared/i18n.js
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
FOLDER = ROOT / "prototype" / "i18n"
# World Atlas and the AI Guide keep their own words, so other pages do not have to download them.
ATLAS_FOLDER = FOLDER / "atlas"
AI_FOLDER = FOLDER / "ai"
LANGUAGES = ("ar", "es", "fr", "hi", "pt", "zh")

# Names and book titles stay in English in every language.
NAMES_THAT_STAY = ("Life in Play", "Learn Create Play Chat", "Sacred Books of the East", "Our World in Data")

# A copied run only counts as English when it holds one of these. Names like “Xbox Series X” do not.
COMMON_WORDS = {
    "a", "and", "are", "can", "for", "from", "in", "is", "it", "of", "on", "that", "the", "their",
    "these", "they", "this", "to", "try", "what", "when", "where", "with", "you", "your",
}

# This many English words in a row, copied from the source, means a sentence was not translated.
COPIED_WORDS_LIMIT = 4


def load(language, folder=FOLDER):
    return json.loads((folder / f"{language}.json").read_text(encoding="utf-8"))


def words(text):
    for name in NAMES_THAT_STAY:
        text = text.replace(name, " . ")
    return re.findall(r"[^\W\d_][\w’']*|[.,:;·|(]", text)


def has_copied_english(source, translation):
    """True when the translation still holds a run of English words from the source."""
    source_words, translated_words = words(source), words(translation)
    runs = {tuple(source_words[start:start + COPIED_WORDS_LIMIT]) for start in range(len(source_words))}
    for start in range(len(translated_words) - COPIED_WORDS_LIMIT + 1):
        run = tuple(translated_words[start:start + COPIED_WORDS_LIMIT])
        if run in runs and all(word[0].isalpha() for word in run) and COMMON_WORDS & set(run):
            return True
    return False


def find_problems(catalogs=None):
    catalogs = catalogs or {language: load(language) for language in LANGUAGES}
    every_text = set().union(*catalogs.values())
    problems = []
    for language, catalog in catalogs.items():
        for source in sorted(every_text):
            translation = catalog.get(source, "")
            if not translation.strip():
                problems.append(f"{language}: no translation for “{source}”")
            elif sorted(re.findall(r"{\w+}", source)) != sorted(re.findall(r"{\w+}", translation)):
                problems.append(f"{language}: different {{placeholders}} in “{source}”")
            elif source.endswith(" ") != translation.endswith(" "):
                problems.append(f"{language}: the space at the end changed in “{source}”")
            elif has_copied_english(source, translation):
                problems.append(f"{language}: still English in “{source}”")
    return problems


if __name__ == "__main__":
    found = find_problems()
    for page, folder in (("World Atlas", ATLAS_FOLDER), ("AI Guide", AI_FOLDER)):
        page_catalogs = {language: load(language, folder) for language in LANGUAGES}
        found += [f"{page}, {problem}" for problem in find_problems(page_catalogs)]
    print("\n".join(found))
    print(f"{len(found)} translation problems")
    sys.exit(bool(found))
