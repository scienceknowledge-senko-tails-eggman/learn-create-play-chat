"""The theme library keeps every color of a theme, including the fourth and fifth from Look Studio."""
import sqlite3
import unittest

import server
import themes

THEME_ID = "00000000-0000-4000-8000-000000000001"
COPY_ID = "00000000-0000-4000-8000-000000000002"
THREE_COLORS = {"id": "custom", "name": "Sunny", "canvas": "#111111", "surface": "#222222", "accent": "#333333"}
FIVE_COLORS = {**THREE_COLORS, "secondary": "#444444", "extra": "#555555"}


class ThemeLibraryTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + themes.SCHEMA)
        self.db.execute("INSERT INTO sessions VALUES ('maker', 'Maker'), ('friend', 'Friend')")

    def tearDown(self):
        self.db.close()

    def save(self, theme, create=False):
        return themes.save(self.db, "maker", {"id": THEME_ID, "theme": theme, "create": create})["theme"]

    def test_all_five_colors_survive_saving_sharing_and_copying(self):
        self.assertEqual(self.save(FIVE_COLORS, create=True), FIVE_COLORS)
        self.assertEqual(self.save({**FIVE_COLORS, "name": "Moon"}), {**FIVE_COLORS, "name": "Moon"})
        themes.change_visibility(self.db, "maker", {"id": THEME_ID, "visibility": "public"})
        self.assertEqual(themes.gallery(self.db, None, {})["themes"][0]["theme"]["extra"], "#555555")
        copy = themes.copy_theme(self.db, "friend", {"id": COPY_ID, "sourceId": THEME_ID})
        self.assertEqual(copy["theme"], {**FIVE_COLORS, "name": "Moon"})

    def test_three_color_themes_stay_as_they_were(self):
        self.assertEqual(self.save(THREE_COLORS, create=True), THREE_COLORS)
        with self.assertRaises(themes.ApiError):
            self.save({**THREE_COLORS, "extra": "blue"})

    def test_an_older_database_gets_the_new_columns_once(self):
        old = sqlite3.connect(":memory:")
        old.row_factory = sqlite3.Row
        old.execute("CREATE TABLE theme_library (id TEXT, canvas TEXT)")
        old.execute("INSERT INTO theme_library VALUES ('saved', '#111111')")
        themes.migrate(old)
        themes.migrate(old)
        self.assertEqual(dict(old.execute("SELECT * FROM theme_library").fetchone()),
                         {"id": "saved", "canvas": "#111111", "secondary": None, "extra": None})
        old.close()


if __name__ == "__main__":
    unittest.main()
