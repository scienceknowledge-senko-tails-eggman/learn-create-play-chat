import json
import sqlite3
import unittest

from api_validation import ApiError
import practice
import sync_data


class LessonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.library = json.loads(practice.LIBRARY.read_text(encoding="utf-8"))

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(practice.SCHEMA + sync_data.SCHEMA)
        self.db.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT)")
        self.db.executemany("INSERT INTO sessions VALUES (?, ?)", [("a", "Alex"), ("b", "Ben")])

    def test_every_level_is_new_short_and_answerable(self):
        for lesson in self.library:
            with self.subTest(lesson=lesson["id"]):
                self.assertEqual(len(lesson["frames"]), 3)
                self.assertTrue(lesson["summary"] and lesson["youtube"]["id"])
                levels = [lesson, lesson["levels"]["medium"], lesson["levels"]["hard"]]
                for key in ("title", "idea", "prompt"):
                    self.assertEqual(len({level[key] for level in levels}), 3)
                for level in levels:
                    # Short ideas are easier to read: at most 45 words.
                    self.assertLessEqual(len(level["idea"].split()), 45)
                    choices = level["choices"]
                    self.assertIn(level["correct"], range(len(choices)))
                    self.assertTrue(all(answer and feedback for answer, feedback in choices))
                    self.assertEqual(len(set(answer for answer, _ in choices)), len(choices))

    def test_progress_handles_all_levels_and_legacy_keys(self):
        completed = [[lesson["id"] + suffix, lesson_format] for lesson in self.library
                     for suffix in ("", ":medium", ":hard") for lesson_format in ("picture", "video", "activity")]
        for _ in range(2):
            result = sync_data.progress(self.db, "a", {"completed": completed})
            self.assertCountEqual(result["completed"], completed)
        self.assertEqual(sync_data.progress(self.db, "b", {"completed": []})["completed"], [])
        with self.assertRaises(ApiError):
            sync_data.progress(self.db, "a", {"completed": [["math:unknown", "activity"]]})

    def test_shared_questions_and_scoring_follow_host_difficulty(self):
        for level in ("easy", "medium", "hard"):
            lobby = practice.create(self.db, "a", {"capacity": 2, "mode": "competitive", "level": level})
            joined = practice.join(self.db, "b", {"invite": lobby["invite"]})
            self.assertEqual(joined["level"], level)
            saved = practice.list_games(self.db, "b", {})["sessions"][0]
            self.assertEqual(saved["level"], level)
            self.assertNotIn("questions", saved)
            data = {"game": lobby["game"], "position": 0}
            practice.start(self.db, "a", data)
            question = practice.open_question(self.db, "b", data)["question"]
            self.assertEqual(practice.open_question(self.db, "a", data)["question"], question)
            lesson = next(item for item in self.library if item["subject"] == question["subject"])
            expected = lesson if level == "easy" else lesson["levels"][level]
            self.assertEqual(question["prompt"], expected["prompt"])
            self.assertEqual(question["choices"], [choice[0] for choice in expected["choices"]])
            answer = practice.answer(self.db, "b", dict(data, choice=expected["correct"]))
            self.assertTrue(answer["feedback"]["correct"])
            replay = practice.answer(self.db, "b", dict(data, choice=expected["correct"]))
            self.assertEqual(replay["position"], 1)
            self.assertEqual(replay["leaderboard"], answer["leaderboard"])
            self.assertEqual(replay["feedback"], answer["feedback"])

    def test_default_and_invalid_level(self):
        self.assertTrue(all(question["level"] == "easy" for question in practice.questions_from_library()))
        with self.assertRaises(ApiError):
            practice.questions_from_library("unknown")
