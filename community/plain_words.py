"""
Home — Plain words for votes
What it does: Reads the easy words of a pull request in every language, so people can vote without reading the technical text.
Branch: main
Connects to: governance.py, tools/check_pr_description.py, .github/pull_request_template.md
"""
import re

LANGUAGES = ("en", "ar", "es", "fr", "hi", "pt", "zh")
HEADING = "## In plain words"
MOST_TITLE_LETTERS = 140
MOST_TEXT_LETTERS = 400
# A line like "- es: Título corto | Una o dos frases fáciles."
LANGUAGE_LINE = re.compile(rf"^- ({'|'.join(LANGUAGES)}):([^|\n]*)\|([^\n]*)$", re.MULTILINE)


def plain_words_section(description):
    """The part under the heading, up to the next heading. Empty when there is none."""
    after = (description or "").replace("\r\n", "\n").partition(f"{HEADING}\n")[2]
    return after.partition("\n## ")[0]


def read_plain_words(description):
    """{"es": {"title": …, "text": …}} for every language that has both a title and a text."""
    found = {}
    for language, title, text in LANGUAGE_LINE.findall(plain_words_section(description)):
        title, text = title.strip()[:MOST_TITLE_LETTERS], text.strip()[:MOST_TEXT_LETTERS]
        if title and text:
            found[language] = {"title": title, "text": text}
    return found
