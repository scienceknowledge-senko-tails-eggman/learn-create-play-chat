"""Checks that linked Discord and Telegram rooms copy messages safely, without loops or repeats."""
import json
import os
import pathlib
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "community"))
import chat_bridge
from github_people import link_github
import governance
import hosted_voice
import people
import server

SETTINGS = {"DISCORD_BOT_TOKEN": "discord-key", "DISCORD_CHANNEL_ID": "5",
            "TELEGRAM_BOT_TOKEN": "12:telegram-key", "TELEGRAM_CHAT_ID": "-100"}


def discord_message(identifier, body, **changes):
    return {"id": str(identifier), "content": body, "type": 0, "timestamp": "2026-12-21T10:00:00.000000+00:00",
            "author": {"id": "9", "username": "sam", "global_name": "Sam"}, **changes}


def telegram_update(message_id, body, kind="message", chat=-100, **changes):
    return {"update_id": 1, kind: {"message_id": message_id, "date": 1790000000, "text": body,
                                   "chat": {"id": chat}, "from": {"first_name": "Ada"}, **changes}}


class ChatBridgeTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = pathlib.Path(folder.name) / "rooms.sqlite3"
        self.db = self.connect()
        self.addCleanup(self.db.close)
        self.db.executescript(server.SCHEMA + people.SCHEMA + governance.SCHEMA)
        for user in ("guest", "member"):
            self.db.execute("INSERT INTO sessions VALUES (?,?)", (user, user.title()))
        self.db.execute("INSERT INTO accounts (user, handle) VALUES ('member','member')")
        for provider, link in chat_bridge.CONNECTED_LINKS.items():
            self.db.execute("INSERT INTO rooms VALUES (?,?,'shared','member')", (provider, provider))
            self.db.execute("INSERT INTO room_destinations VALUES (?,?,?)", (provider, provider, link))
        self.db.commit()
        environment = mock.patch.dict(os.environ, SETTINGS)
        environment.start()
        self.addCleanup(environment.stop)

    def connect(self):
        return server.connect(self.path)

    def messages(self, provider):
        room = server.bridged_room(self.db, "guest", {"room": provider})
        return server.room_messages(self.db, room, {})["messages"]

    def deliver(self, update, secret=None):
        secret = chat_bridge.telegram_secret("12:telegram-key") if secret is None else secret
        chat_bridge.receive_telegram(self.connect, secret, update)

    def test_rooms_stay_plain_links_until_the_bot_is_set_up(self):
        self.assertTrue(all(room["bridged"] for room in server.list_rooms(self.db, "guest")))
        with mock.patch.dict(os.environ, {"DISCORD_BOT_TOKEN": ""}):
            rooms = {room["id"]: room for room in server.list_rooms(self.db, "guest")}
            self.assertNotIn("bridged", rooms["discord"])
            with self.assertRaises(server.ApiError):
                server.bridged_room(self.db, "guest", {"room": "discord"})
        self.assertFalse(chat_bridge.is_connected("discord", "https://discord.gg/another"))

    def test_discord_messages_arrive_once_in_order_and_follow_deletions(self):
        page = [discord_message(4, "Fourth"),
                discord_message(3, "Copied by our bot", author={"id": "1", "bot": True}),
                discord_message(2, "Hi <@9> <:wave:77>", mentions=[{"id": "9", "global_name": "Sam"}]),
                discord_message(1, "First")]
        with self.db:
            chat_bridge.store_discord_page(self.db, "discord", page)
            chat_bridge.store_discord_page(self.db, "discord", page)
        self.assertEqual([message["body"] for message in self.messages("discord")], ["First", "Hi @Sam :wave:", "Fourth"])
        with self.db:
            chat_bridge.store_discord_page(self.db, "discord", [page[0], page[3]])
        self.assertEqual([message["body"] for message in self.messages("discord")], ["First", "Fourth"])

    def test_many_visitors_share_one_discord_check(self):
        with mock.patch.object(chat_bridge, "discord_request", return_value=[]) as asked:
            self.assertTrue(chat_bridge.refresh_discord(self.connect, "discord"))
            self.assertTrue(chat_bridge.refresh_discord(self.connect, "discord"))
        asked.assert_called_once()

    def test_discord_outage_keeps_saved_messages_readable(self):
        with mock.patch.object(chat_bridge, "urlopen", side_effect=OSError):
            self.assertFalse(chat_bridge.refresh_discord(self.connect, "discord"))
        self.assertEqual(self.messages("discord"), [])

    def test_telegram_needs_the_secret_and_the_right_group(self):
        for secret in ("", "wrong", "wröng"):
            with self.assertRaises(server.ApiError):
                self.deliver(telegram_update(1, "Forged"), secret)
        self.deliver(telegram_update(1, "Another group", chat=-200))
        self.deliver({"update_id": 2})
        self.assertEqual(self.messages("telegram"), [])

    def test_a_wrong_telegram_key_never_reaches_the_address(self):
        with mock.patch.object(chat_bridge, "send_json") as sent, self.assertRaises(server.ApiError):
            chat_bridge.telegram_request("12:key/../other", "getMe", {})
        sent.assert_not_called()

    def test_telegram_repeats_edits_and_photos(self):
        self.deliver(telegram_update(1, "Helo"))
        self.deliver(telegram_update(1, "Helo"))
        self.deliver(telegram_update(1, "Hello", kind="edited_message"))
        self.deliver(telegram_update(2, None, caption="Look", photo=[{}]))
        self.assertEqual([message["body"] for message in self.messages("telegram")], ["Hello", "Look\n[Photo]"])

    def test_sending_needs_an_account_and_never_notifies_everyone(self):
        with self.assertRaises(server.ApiError):
            chat_bridge.post_message(self.connect, "discord", "discord", "guest", {"message": "Hello"})
        with mock.patch.object(chat_bridge, "send_json", return_value={"id": "8"}) as sent:
            chat_bridge.post_message(self.connect, "discord", "discord", "member", {"message": "@everyone hi"})
        payload = sent.call_args.args[1]
        self.assertEqual(payload["allowed_mentions"], {"parse": []})
        self.assertEqual(payload["content"], "Member (from the website): @everyone hi")
        saved = self.messages("discord")
        self.assertEqual([(message["author"], message["body"], message["kind"]) for message in saved],
                         [("Member", "@everyone hi", "person")])

    def test_failed_sends_are_not_saved_and_fast_sends_are_limited(self):
        with mock.patch.object(chat_bridge, "urlopen", side_effect=OSError("12:telegram-key")):
            with self.assertRaises(server.ApiError) as failure:
                chat_bridge.post_message(self.connect, "telegram", "telegram", "member", {"message": "Hello"})
        self.assertNotIn("12:telegram-key", str(failure.exception))
        self.assertEqual(self.messages("telegram"), [])
        answers = [{"result": {"message_id": number}} for number in range(20)]
        with mock.patch.object(chat_bridge, "send_json", side_effect=answers):
            for _ in range(chat_bridge.MESSAGES_PER_MINUTE):
                chat_bridge.post_message(self.connect, "telegram", "telegram", "member", {"message": "Hello"})
            with self.assertRaises(server.ApiError) as limit:
                chat_bridge.post_message(self.connect, "telegram", "telegram", "member", {"message": "Hello"})
        self.assertEqual(limit.exception.status, 429)

    def test_old_messages_are_removed_and_room_deletion_clears_the_bridge(self):
        with mock.patch.object(chat_bridge, "KEPT_MESSAGES", 2):
            for number in range(4):
                self.deliver(telegram_update(number, f"Message {number}"))
        self.assertEqual([message["body"] for message in self.messages("telegram")], ["Message 2", "Message 3"])
        for index in range(10):
            self.db.execute("INSERT INTO sessions VALUES (?,?)", (f"voter{index}", "Voter"))
            self.db.execute("INSERT INTO accounts (user, handle) VALUES (?,?)", (f"voter{index}", f"voter{index}"))
            link_github(self.db, f"voter{index}")
            server.delete_room(self.db, f"voter{index}", {"room": "telegram"})
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM bridge_messages").fetchone()[0], 0)

    def test_connected_rooms_have_a_call_on_this_site(self):
        keys = {"LIVEKIT_URL": "wss://voice.example", "LIVEKIT_API_KEY": "key", "LIVEKIT_API_SECRET": "secret"}
        with mock.patch.dict(os.environ, keys):
            self.assertEqual(hosted_voice.token(self.db, "guest", {"room": "discord"})["url"], "wss://voice.example")
        with mock.patch.dict(os.environ, {"DISCORD_BOT_TOKEN": ""}), self.assertRaises(server.ApiError):
            hosted_voice.token(self.db, "guest", {"room": "discord"})


    def test_fast_sends_in_the_sites_own_rooms_are_limited(self):
        self.db.execute("INSERT INTO rooms VALUES ('own','Own room','shared','member')")
        for _ in range(chat_bridge.SITE_MESSAGES_PER_MINUTE):
            server.post_message(self.db, "guest", {"room": "own", "message": "Hello"})
        with self.assertRaises(server.ApiError) as limit:
            server.post_message(self.db, "guest", {"room": "own", "message": "Hello"})
        self.assertEqual(limit.exception.status, 429)


if __name__ == "__main__":
    unittest.main()