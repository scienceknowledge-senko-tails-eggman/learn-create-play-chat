"""A chat room opens with its newest messages, and older ones can still be read."""
import sqlite3
import unittest

import people
import server


class RoomHistoryTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + people.SCHEMA)
        self.db.executemany("INSERT INTO rooms VALUES (?, ?, ?, ?)", server.ROOMS)
        self.db.execute("INSERT INTO sessions VALUES ('sam', 'Sam')")
        self.write("general", 250)

    def tearDown(self):
        self.db.close()

    def write(self, room, amount):
        for number in range(1, amount + 1):
            server.add_message(self.db, room, "Sam", str(number), "person", "sam")

    def read(self, room="general", **position):
        answer = server.read_messages(self.db, "sam", {"room": room, **position})
        return answer, [int(message["body"]) for message in answer["messages"]]

    def test_a_room_opens_with_the_newest_messages_in_order(self):
        answer, numbers = self.read()
        self.assertEqual(numbers, list(range(151, 251)))
        self.assertTrue(answer["hasEarlier"])

    def test_older_messages_can_be_read_until_the_first_one(self):
        seen = []
        before = 0
        while True:
            answer, numbers = self.read(before=before)
            seen = numbers + seen
            before = answer["messages"][0]["id"]
            if not answer["hasEarlier"]:
                break
        self.assertEqual(seen, list(range(1, 251)))

    def test_catching_up_never_skips_a_message(self):
        answer, numbers = self.read(after=20)
        self.assertEqual(numbers, list(range(21, 121)))
        self.assertEqual(self.read(after=250)[1], [])
        with self.assertRaises(server.ApiError):
            self.read(before="soon")

    def test_new_members_never_see_messages_from_before_they_joined(self):
        room = server.private_room(self.db, "sam", {"name": "Quiet room"})["room"]
        self.write(room, 3)
        newest = self.db.execute("SELECT MAX(id) FROM messages").fetchone()[0]
        self.db.execute("UPDATE members SET after_id = ? WHERE room = ?", (newest - 1, room))
        self.assertEqual(self.read(room)[1], [3])
        answer, numbers = self.read(room, before=newest)
        self.assertEqual((numbers, answer["hasEarlier"]), ([], False))


if __name__ == "__main__":
    unittest.main()
