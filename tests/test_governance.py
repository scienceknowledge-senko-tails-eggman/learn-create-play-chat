import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import governance
import people
import server


class GovernanceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "test.sqlite3"
        self.db = sqlite3.connect(self.db_path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + people.SCHEMA + governance.SCHEMA)
        self.service = governance.Governance(self.db_path, connection=self._connect, confirmation_seconds=300)
        self.service.token = ""

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def _connect(self):
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        return connection

    def _create_user(self, user_id, name, handle=None, github_id=None):
        self.db.execute("INSERT INTO sessions VALUES (?, ?)", (user_id, name))
        if handle:
            self.db.execute("INSERT INTO accounts (user, handle) VALUES (?, ?)", (user_id, handle))
        if github_id:
            self.db.execute("INSERT INTO connected_accounts VALUES ('github', ?, ?)", (github_id, user_id))
        self.db.commit()

    def _create_owner(self, user_id="owner-1"):
        self._create_user(user_id, "Owner", handle="member-0wner0", github_id=governance.DEFAULT_OWNER_GITHUB_IDS)

    def test_privacy_options_hide_excluded_identity_fields(self):
        both = governance.format_attribution("alice", "Google Antigravity", "both")
        self.assertEqual(both["requester"], "alice")
        self.assertEqual(both["ai"], "Google Antigravity")

        user_only = governance.format_attribution("alice", "Google Antigravity", "user")
        self.assertEqual(user_only["requester"], "alice")
        self.assertIsNone(user_only["ai"])
        self.assertNotIn("Antigravity", user_only["label"])

        ai_only = governance.format_attribution("alice", "OpenAI Codex", "ai")
        self.assertIsNone(ai_only["requester"])
        self.assertEqual(ai_only["ai"], "OpenAI Codex")
        self.assertNotIn("alice", ai_only["label"])

        anon = governance.format_attribution("alice", "OpenAI Codex", "anonymous")
        self.assertIsNone(anon["requester"])
        self.assertIsNone(anon["ai"])
        self.assertNotIn("alice", anon["label"])
        self.assertNotIn("Codex", anon["label"])

    def test_proposal_marker_respects_privacy(self):
        marker = governance.format_proposal_marker("ai", requester_name="secret_user", ai_name="Claude", kind="feature")
        self.assertNotIn("secret_user", marker)
        meta, cleaned = governance.parse_proposal_marker(marker + "\n\nAdd dark mode")
        self.assertEqual(meta["privacy"], "ai")
        self.assertEqual(meta["ai"], "Claude")
        self.assertNotIn("requester", meta)
        self.assertEqual(cleaned, "Add dark mode")

    def test_countdown_allows_mid_vote_switch_confirmation_and_overrides_owner_after_expiry(self):
        start_time = 1_800_000_000
        self._create_owner()
        self._create_user("author-1", "Alex")
        proposal = self.service.create_local_proposal(self.db, "author-1", {
            "kind": "feature",
            "title": "Add keyboard sound toggle",
            "summary": "Let people toggle key clicks in settings.",
            "aiName": "Google Antigravity",
            "privacy": "both",
        })
        denied = self.service.owner_action(self.db, "owner-1", {
            "proposalId": proposal["id"],
            "decision": "denied",
        }, now=start_time)["proposal"]
        self.assertEqual(denied["status"], "denied")
        self.assertTrue(denied["canVote"])

        latest = None
        for number in range(10):
            voter = f"voter-{number}"
            self._create_user(voter, f"Voter {number}", handle=f"voter{number}")
            latest = self.service.cast_vote(self.db, voter, {
                "proposalId": proposal["id"],
                "vote": "approve",
            }, now=start_time + 10)["proposal"]

        # Countdown starts instead of immediate lock so voters can confirm or switch!
        self.assertEqual(latest["approvals"], 10)
        self.assertTrue(latest["confirming"])
        self.assertTrue(latest["canVote"])
        self.assertEqual(latest["pendingOutcome"], "approved")
        self.assertIsNone(latest["finalOutcome"])
        self.assertEqual(latest["secondsRemaining"], 300)
        self.assertEqual(len(latest["approvers"]), 10)

        # Voter 0 confirms their selection during countdown.
        confirmed = self.service.cast_vote(self.db, "voter-0", {
            "proposalId": proposal["id"],
            "vote": "confirm",
        }, now=start_time + 20)["proposal"]
        self.assertTrue(confirmed["myConfirmed"])
        self.assertEqual(confirmed["confirmedCount"], 1)

        # Voter 9 changes their mind mid-vote -> cancels countdown and logs previous vote!
        switched = self.service.cast_vote(self.db, "voter-9", {
            "proposalId": proposal["id"],
            "vote": "reject",
        }, now=start_time + 30)["proposal"]
        self.assertEqual(switched["approvals"], 9)
        self.assertEqual(switched["rejections"], 1)
        self.assertFalse(switched["confirming"])
        self.assertIsNone(switched["pendingOutcome"])
        self.assertEqual([rejector["label"] for rejector in switched["rejectors"]], ["@voter9"])
        events = [entry["event"] for entry in switched["logs"]]
        self.assertIn("countdown_cancelled", events)
        change_log = next(entry for entry in switched["logs"] if entry["event"] == "vote_changed")
        self.assertEqual(change_log["previousVote"], "approve")
        self.assertEqual(change_log["newVote"], "reject")

        # Voter 9 switches back to approve -> countdown restarts cleanly!
        restarted = self.service.cast_vote(self.db, "voter-9", {
            "proposalId": proposal["id"],
            "vote": "approve",
        }, now=start_time + 40)["proposal"]
        self.assertTrue(restarted["confirming"])
        self.assertEqual(restarted["pendingOutcome"], "approved")

        # After 300s countdown finishes, listing finalizes automatically and overrides owner!
        listed = self.service.list_proposals(self.db, "voter-0", sync=False, now=start_time + 341)
        finalized = next(item for item in listed["proposals"] if item["id"] == proposal["id"])
        self.assertEqual(finalized["finalOutcome"], "approved")
        self.assertEqual(finalized["status"], "approved")
        self.assertTrue(finalized["overrodeOwner"])
        self.assertFalse(finalized["canVote"])
        self.assertTrue(any(log["event"] == "finalized_approved" for log in listed["historyLogs"]))

        # Owner cannot override once finalized.
        with self.assertRaises(governance.ApiError) as caught:
            self.service.owner_action(self.db, "owner-1", {
                "proposalId": proposal["id"],
                "decision": "denied",
            }, now=start_time + 350)
        self.assertEqual(caught.exception.status, 409)

    def test_ten_rejections_override_owner_approval_after_countdown(self):
        start_time = 1_800_000_000
        self._create_owner()
        self._create_user("author-1", "Sam")
        proposal = self.service.create_local_proposal(self.db, "author-1", {
            "kind": "other",
            "title": "Change default theme",
            "summary": "Switch default accent color.",
            "privacy": "user",
        })
        self.service.owner_action(self.db, "owner-1", {
            "proposalId": proposal["id"],
            "decision": "approved",
        }, now=start_time)

        for number in range(10):
            voter = f"rejector-{number}"
            self._create_user(voter, f"Rejector {number}")
            self.service.cast_vote(self.db, voter, {
                "proposalId": proposal["id"],
                "vote": "reject",
            }, now=start_time + 5)

        listed = self.service.list_proposals(self.db, "author-1", sync=False, now=start_time + 310)
        finalized = next(item for item in listed["proposals"] if item["id"] == proposal["id"])
        self.assertEqual(finalized["rejections"], 10)
        self.assertEqual(finalized["rejectionPct"], 100)
        self.assertEqual(finalized["status"], "denied")
        self.assertEqual(finalized["progressPct"], 100)
        self.assertTrue(finalized["overrodeOwner"])

    def test_owner_names_alone_do_not_grant_owner_rights(self):
        for user_id, handle in (("fake-1", "owner"), ("fake-2", "sayedon"), ("fake-3", "scienceknowledge-senko-tails-eggman")):
            self._create_user(user_id, "Not the owner", handle=handle)
            self.assertFalse(self.service.is_owner(self.db, user_id))
        self._create_user("other-github", "Other", handle="member-abc123", github_id="999")
        self.assertFalse(self.service.is_owner(self.db, "other-github"))
        self._create_owner("real-owner")
        self.assertTrue(self.service.is_owner(self.db, "real-owner"))

    def test_non_owner_cannot_use_owner_action(self):
        self._create_user("guest-1", "Guest")
        proposal = self.service.create_local_proposal(self.db, "guest-1", {
            "kind": "bug",
            "title": "Fix button spacing",
            "summary": "Tighten mobile spacing.",
            "privacy": "anonymous",
        })
        with self.assertRaises(governance.ApiError) as caught:
            self.service.owner_action(self.db, "guest-1", {
                "proposalId": proposal["id"],
                "decision": "approved",
            })
        self.assertEqual(caught.exception.status, 403)

    def test_migrate_is_idempotent(self):
        governance.migrate(self.db)
        governance.migrate(self.db)


    def test_owner_decision_on_a_pr_starts_the_approval_check_right_away(self):
        self._create_owner()
        self._create_user("author-1", "Sam")
        proposal = self.service.create_local_proposal(self.db, "author-1", {
            "kind": "other", "title": "AI change", "summary": "Fix things.", "privacy": "user",
        })
        self.db.execute("UPDATE governance_proposals SET github_kind = 'pr', github_number = 57 WHERE id = ?",
                        (proposal["id"],))
        self.db.commit()
        self.service.token = "test-token"
        with mock.patch.object(self.service, "call_github", return_value={}) as call_github:
            self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "approved"})
        call_github.assert_called_once_with(
            "/actions/workflows/community-approval.yml/dispatches", method="POST",
            payload={"ref": "main", "inputs": {"pull": "57"}},
        )

    def test_owner_approval_remembers_the_approved_pr_version(self):
        self._create_owner()
        self._create_user("author-1", "Sam")
        proposal = self.service.create_local_proposal(self.db, "author-1", {
            "kind": "other", "title": "AI change", "summary": "Fix things.", "privacy": "user",
        })
        self.db.execute("UPDATE governance_proposals SET pr_head_sha = 'abc123' WHERE id = ?", (proposal["id"],))
        self.db.commit()
        approved = self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "approved"})
        self.assertEqual(approved["proposal"]["approvedHeadSha"], "abc123")
        cleared = self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "clear"})
        self.assertIsNone(cleared["proposal"]["approvedHeadSha"])

    def test_migration_adds_the_pr_version_columns_to_old_databases(self):
        old = sqlite3.connect(":memory:")
        old.row_factory = sqlite3.Row
        old.execute("CREATE TABLE governance_proposals (id TEXT PRIMARY KEY, created INTEGER, updated INTEGER)")
        old.execute("CREATE TABLE governance_votes (proposal_id TEXT, user TEXT)")
        governance.migrate(old)
        columns = {row["name"] for row in old.execute("PRAGMA table_info(governance_proposals)")}
        self.assertTrue({"pr_head_sha", "approved_head_sha"} <= columns)
        old.close()

    def test_refresh_checks_github_again_sooner_than_the_normal_cache(self):
        self.service.token = "test-token"
        with mock.patch.object(self.service, "call_github", return_value=[]) as call_github:
            self.service.list_proposals(self.db, None)
            self.assertEqual(call_github.call_count, 2)
            self.service.list_proposals(self.db, None)
            self.assertEqual(call_github.call_count, 2)  # normal loads reuse the last sync
            self.service.last_sync -= governance.REFRESH_SYNC_SECONDS + 1
            self.service.list_proposals(self.db, None)
            self.assertEqual(call_github.call_count, 2)  # still inside the normal cache
            self.service.list_proposals(self.db, None, fresh=True)
            self.assertEqual(call_github.call_count, 4)  # Refresh syncs again

    def test_first_load_syncs_even_right_after_the_machine_starts(self):
        self.service.token = "test-token"
        with mock.patch.object(governance.time, "monotonic", return_value=5.0), \
                mock.patch.object(self.service, "call_github", return_value=[]) as call_github:
            self.service.list_proposals(self.db, None)
        self.assertEqual(call_github.call_count, 2)

    def test_failed_github_sync_is_logged_and_votes_still_load(self):
        self.service.token = "test-token"
        error = governance.URLError("down")
        with mock.patch.object(self.service, "call_github", side_effect=error), \
                self.assertLogs(level="WARNING") as logs:
            self.service.sync_from_github(self.db, force=True)
        self.assertIn("could not sync", logs.output[0])

    def test_approval_check_request_skips_non_prs_and_survives_github_errors(self):
        self.service.token = "test-token"
        issue = {"github_kind": "issue", "github_number": 3}
        with mock.patch.object(self.service, "call_github") as call_github:
            self.assertFalse(self.service.request_approval_check(issue))
            call_github.assert_not_called()
        error = governance.HTTPError("url", 403, "Forbidden", {}, None)
        with mock.patch.object(self.service, "call_github", side_effect=error), \
                self.assertLogs(level="WARNING"):
            self.assertFalse(self.service.request_approval_check({"github_kind": "pr", "github_number": 57}))


if __name__ == "__main__":
    unittest.main()
