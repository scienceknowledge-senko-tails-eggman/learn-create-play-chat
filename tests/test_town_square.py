import json
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from github_people import link_github
import governance
import people
import server
import town_square


class TownSquareTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + people.SCHEMA + governance.SCHEMA + town_square.SCHEMA)

    def tearDown(self):
        self.db.close()

    def add_person(self, user, github=True):
        self.db.execute("INSERT INTO sessions VALUES (?, ?)", (user, user.title()))
        self.db.execute("INSERT INTO accounts (user, handle) VALUES (?, ?)", (user, user))
        if github:
            link_github(self.db, user)
        return user

    def test_vote_counts_only_include_requested_proposals(self):
        voter = self.add_person("voter")
        for identifier in ("visible", "older"):
            self.db.execute("INSERT INTO governance_votes (proposal_id, voter, vote, created) VALUES (?, ?, 'approve', 1)",
                            (identifier, voter))
        self.assertEqual(town_square.vote_counts(self.db, [{"id": "visible"}]), {"visible": (1, 0)})
        self.assertEqual(town_square.vote_counts(self.db, []), {})

    def test_opening_the_town_square_asks_each_question_once(self):
        person = self.add_person("reader")
        questions = []
        self.db.set_trace_callback(questions.append)
        town_square.overview(self.db, person, {})
        self.db.set_trace_callback(None)
        self.assertEqual(len(questions), len(set(questions)), questions)

    def test_guests_can_read_but_need_github_to_write(self):
        guest = self.add_person("guest", github=False)
        overview = town_square.overview(self.db, None, {})
        self.assertEqual(overview["ideas"], [])
        self.assertFalse(overview["me"]["github"])
        with self.assertRaises(town_square.ApiError) as caught:
            town_square.add_idea(self.db, guest, {"title": "Dark mode", "body": "Please"})
        self.assertEqual(caught.exception.status, 403)

    def test_changing_steward_roles_keeps_the_note(self):
        steward = self.add_person("steward")
        town_square.join_stewards(self.db, steward, {"roles": ["welcome"], "note": "Evenings"})
        self.assertEqual(town_square.overview(self.db, steward, {})["me"]["note"], "Evenings")
        town_square.join_stewards(self.db, steward, {"roles": ["welcome", "moderation"]})
        self.assertEqual(town_square.overview(self.db, steward, {})["me"]["note"], "Evenings")
        town_square.join_stewards(self.db, steward, {"roles": ["welcome"], "note": ""})
        self.assertEqual(town_square.overview(self.db, steward, {})["me"]["note"], "")

    def test_five_supporters_turn_an_idea_into_a_vote(self):
        author = self.add_person("author")
        ideas = town_square.add_idea(self.db, author, {"title": "Add a quiet room", "body": "No music, no voice."})["ideas"]
        idea = ideas[0]["id"]
        for number in range(town_square.SUPPORTS_TO_PROPOSE - 1):
            town_square.support_idea(self.db, self.add_person(f"fan{number}"), {"idea": idea})
        self.assertIsNone(town_square.list_ideas(self.db, author)[0]["proposalId"])
        # Supporting twice still counts once.
        town_square.support_idea(self.db, "fan0", {"idea": idea})
        self.assertEqual(town_square.list_ideas(self.db, author)[0]["supports"], town_square.SUPPORTS_TO_PROPOSE - 1)

        ideas = town_square.support_idea(self.db, self.add_person("last"), {"idea": idea})["ideas"]
        self.assertEqual(ideas[0]["proposalId"], f"idea-{idea}")
        proposal = self.db.execute("SELECT * FROM governance_proposals WHERE id = ?", (f"idea-{idea}",)).fetchone()
        self.assertEqual(proposal["title"], "Add a quiet room")
        self.assertEqual(town_square.roadmap(self.db)["next"][0]["title"], "Add a quiet room")

    def test_comments_can_be_removed_by_their_author_or_a_moderation_steward(self):
        author = self.add_person("author")
        other = self.add_person("other")
        steward = self.add_person("steward")
        governance.insert_local_proposal(self.db, "site-1", title="Bigger buttons", summary="Easier to tap",
                                         kind="feature", requester="author", ai_name=None, privacy="user", detail="test")
        comments = town_square.add_comment(self.db, author, {"proposal": "site-1", "body": "Yes please"})["comments"]
        self.assertEqual(comments[0]["authorLabel"], "@author")
        with self.assertRaises(town_square.ApiError):
            town_square.remove_comment(self.db, other, {"comment": comments[0]["id"]})
        with self.assertRaises(town_square.ApiError):
            town_square.join_stewards(self.db, steward, {"roles": ["owner"]})
        town_square.join_stewards(self.db, steward, {"roles": ["moderation"], "note": "Evenings"})
        self.assertEqual(town_square.list_stewards(self.db, None)[0]["roles"], ["moderation"])
        with self.assertRaises(town_square.ApiError):
            town_square.remove_comment(self.db, steward, {"comment": comments[0]["id"]})
        self.approve_as_owner("steward")
        remaining = town_square.remove_comment(self.db, steward, {"comment": comments[0]["id"]})["comments"]
        self.assertEqual(remaining, [])

    def approve_as_owner(self, handle):
        owner = self.add_person("owner")
        with mock.patch.object(town_square.governance.Governance, "is_owner", side_effect=lambda db, user: user == owner):
            return town_square.approve_moderator(self.db, owner, {"handle": handle})["stewards"]

    def test_moderators_need_the_owner_or_ten_people(self):
        volunteer = self.add_person("volunteer")
        guest = self.add_person("guest", github=False)
        town_square.join_stewards(self.db, volunteer, {"roles": ["moderation"]})
        for person in (volunteer, guest):
            with self.assertRaises(town_square.ApiError) as refused:
                town_square.approve_moderator(self.db, person, {"handle": "volunteer"})
            self.assertEqual(refused.exception.status, 403)
        for number in range(town_square.APPROVALS_TO_MODERATE):
            self.assertFalse(town_square.can_moderate(self.db, volunteer))
            fan = self.add_person(f"fan{number}")
            for _ in range(2):  # Approving twice still counts once.
                stewards = town_square.approve_moderator(self.db, fan, {"handle": "volunteer"})["stewards"]
        self.assertTrue(stewards[0]["moderator"]["approved"])
        self.assertTrue(town_square.can_moderate(self.db, volunteer))
        town_square.approve_moderator(self.db, "fan0", {"handle": "volunteer", "approve": False})
        self.assertFalse(town_square.can_moderate(self.db, volunteer))

    def test_a_moderator_who_stops_needs_new_approval(self):
        volunteer = self.add_person("volunteer")
        town_square.join_stewards(self.db, volunteer, {"roles": ["moderation"]})
        self.assertTrue(self.approve_as_owner("volunteer")[0]["moderator"]["approved"])
        town_square.join_stewards(self.db, volunteer, {"roles": ["welcome"]})
        town_square.join_stewards(self.db, volunteer, {"roles": ["moderation"]})
        self.assertFalse(town_square.can_moderate(self.db, volunteer))

    def test_only_approved_moderation_and_security_stewards_can_hold_votes(self):
        volunteer = self.add_person("volunteer")
        town_square.join_stewards(self.db, volunteer, {"roles": ["security"]})
        self.assertFalse(town_square.can_hold_votes(self.db, volunteer))
        self.approve_as_owner("volunteer")
        self.assertTrue(town_square.can_hold_votes(self.db, volunteer))
        self.assertFalse(town_square.can_moderate(self.db, volunteer))
        # People approved a security steward, so asking for moderation needs a new approval.
        town_square.join_stewards(self.db, volunteer, {"roles": ["security", "moderation"]})
        self.assertFalse(town_square.can_hold_votes(self.db, volunteer) or town_square.can_moderate(self.db, volunteer))

    def test_dropping_one_trusted_role_keeps_the_approval_for_the_other(self):
        volunteer = self.add_person("volunteer")
        town_square.join_stewards(self.db, volunteer, {"roles": ["security", "moderation"]})
        self.approve_as_owner("volunteer")
        town_square.join_stewards(self.db, volunteer, {"roles": ["security", "welcome"]})
        self.assertTrue(town_square.can_hold_votes(self.db, volunteer))

    def test_new_github_accounts_cannot_approve_a_moderator(self):
        volunteer = self.add_person("volunteer")
        town_square.join_stewards(self.db, volunteer, {"roles": ["moderation"]})
        self.add_person("new")
        self.db.execute("UPDATE github_account_dates SET created = ? WHERE subject = 'github-new'", (int(time.time()),))
        with self.assertRaises(town_square.ApiError) as refused:
            town_square.approve_moderator(self.db, "new", {"handle": "volunteer"})
        self.assertEqual(refused.exception.status, 403)

    def test_comments_are_rate_limited(self):
        author = self.add_person("author")
        governance.insert_local_proposal(self.db, "site-1", title="Title", summary="Summary", kind="other",
                                         requester="author", ai_name=None, privacy="user", detail="test")
        for _ in range(town_square.COMMENTS_PER_MINUTE):
            town_square.add_comment(self.db, author, {"proposal": "site-1", "body": "Hello"})
        with self.assertRaises(town_square.ApiError) as caught:
            town_square.add_comment(self.db, author, {"proposal": "site-1", "body": "Hello"})
        self.assertEqual(caught.exception.status, 429)

    def test_realities_keep_only_https_sites_with_github_code(self):
        entries = [
            {"name": "Good", "url": "https://good.vercel.app/", "repository": "https://github.com/someone/fork"},
            {"name": "Plain", "url": "http://plain.example/", "repository": "https://github.com/someone/fork"},
            {"name": "Script", "url": "javascript:alert(1)", "repository": "https://github.com/someone/fork"},
            {"name": "Elsewhere", "url": "https://elsewhere.example/", "repository": "https://example.com/code"},
        ]
        with tempfile.TemporaryDirectory() as folder:
            listing = Path(folder) / "realities.json"
            listing.write_text(json.dumps(entries))
            with mock.patch.object(town_square, "REALITIES_FILE", listing):
                self.assertEqual([item["name"] for item in town_square.load_realities()], ["Good"])

    def test_the_shipped_realities_list_is_valid(self):
        raw = json.loads(town_square.REALITIES_FILE.read_text())
        self.assertEqual(len(town_square.load_realities()), len(raw))
        self.assertEqual(raw[0]["name"], "Main")


class HomepageOrderTests(unittest.TestCase):
    def test_town_square_comes_right_after_the_list_of_things(self):
        page = (Path(__file__).resolve().parents[1] / "pillars" / "home" / "index.html").read_text()
        square = page.index('id="town-square"')
        self.assertLess(page.index('data-home-section="hero"'), page.index('data-home-section="destinations"'))
        self.assertLess(page.index('data-home-section="destinations"'), square)
        self.assertEqual(page[page.index('data-home-section="destinations"'):square].count("data-home-section"), 1)
        for tab in ("votes", "ideas", "roadmap", "stewards", "realities", "run-your-own"):
            self.assertIn(f'data-square-tab="{tab}"', page)
            self.assertIn(f'data-square-panel="{tab}"', page)


if __name__ == "__main__":
    unittest.main()
