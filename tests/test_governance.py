import sqlite3
import tempfile
import unittest
from pathlib import Path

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
        self.service = governance.Governance(self.db_path, connection=self._connect)
        self.service.token = ""

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def _connect(self):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _create_user(self, user_id, name, handle=None):
        self.db.execute("INSERT INTO sessions VALUES (?, ?)", (user_id, name))
        if handle:
            self.db.execute("INSERT INTO accounts (user, handle) VALUES (?, ?)", (user_id, handle))
        self.db.commit()

    def test_privacy_options_hide_excluded_identity_fields(self):
        both = governance.format_attribution("alice", "Google Antigravity (Gemini)", "both")
        self.assertEqual(both["requester"], "alice")
        self.assertEqual(both["ai"], "Google Antigravity (Gemini)")

        user_only = governance.format_attribution("alice", "Google Antigravity (Gemini)", "user")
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

    def test_ten_approvals_override_owner_denial_and_lock_voting(self):
        self._create_user("owner-1", "Owner", handle="sayedon")
        self._create_user("author-1", "Alex")
        proposal = self.service.create_local_proposal(self.db, "author-1", {
            "kind": "feature",
            "title": "Add keyboard sound toggle",
            "summary": "Let people toggle key clicks in settings.",
            "aiName": "Google Antigravity (Gemini)",
            "privacy": "both",
        })
        self.assertEqual(proposal["status"], "in_progress")
        self.assertEqual(proposal["progressPct"], 0)

        denied = self.service.owner_action(self.db, "owner-1", {
            "proposalId": proposal["id"],
            "decision": "denied",
        })["proposal"]
        self.assertEqual(denied["status"], "denied")
        self.assertTrue(denied["canVote"])

        latest = None
        for idx in range(10):
            voter = f"voter-{idx}"
            self._create_user(voter, f"Voter {idx}")
            latest = self.service.cast_vote(self.db, voter, {
                "proposalId": proposal["id"],
                "vote": "approve",
            })["proposal"]

        self.assertEqual(latest["approvals"], 10)
        self.assertEqual(latest["approvalPct"], 100)
        self.assertEqual(latest["status"], "approved")
        self.assertTrue(latest["overrodeOwner"])
        self.assertFalse(latest["canVote"])

        with self.assertRaises(governance.ApiError) as ctx:
            self.service.owner_action(self.db, "owner-1", {
                "proposalId": proposal["id"],
                "decision": "denied",
            })
        self.assertEqual(ctx.exception.status, 409)

    def test_ten_rejections_override_owner_approval(self):
        self._create_user("owner-1", "Owner", handle="sayedon")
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
        })

        latest = None
        for idx in range(10):
            voter = f"rejector-{idx}"
            self._create_user(voter, f"Rejector {idx}")
            latest = self.service.cast_vote(self.db, voter, {
                "proposalId": proposal["id"],
                "vote": "reject",
            })["proposal"]

        self.assertEqual(latest["rejections"], 10)
        self.assertEqual(latest["rejectionPct"], 100)
        self.assertEqual(latest["status"], "denied")
        self.assertEqual(latest["progressPct"], 100)
        self.assertTrue(latest["overrodeOwner"])

    def test_non_owner_cannot_use_owner_action(self):
        self._create_user("guest-1", "Guest")
        proposal = self.service.create_local_proposal(self.db, "guest-1", {
            "kind": "bug",
            "title": "Fix button spacing",
            "summary": "Tighten mobile spacing.",
            "privacy": "anonymous",
        })
        with self.assertRaises(governance.ApiError) as ctx:
            self.service.owner_action(self.db, "guest-1", {
                "proposalId": proposal["id"],
                "decision": "approved",
            })
        self.assertEqual(ctx.exception.status, 403)


if __name__ == "__main__":
    unittest.main()
