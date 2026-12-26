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
            link_github(self.db, user_id, github_id)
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

    def test_vote_cards_show_the_summary_section_of_a_pull_request(self):
        body = ("## Which folder does this change?\n<!-- Tick all -->\n- [x] Home\n\n"
                "## Summary (short & plain English)\n- What changed: Town Square\n- Why: community\n\n"
                "## Guidelines followed\n- [x] Read AGENTS.md")
        self.assertEqual(governance.plain_summary(body), "What changed: Town Square Why: community")
        self.assertEqual(governance.plain_summary("Just a plain issue <!-- hidden -->"), "Just a plain issue")
        self.assertEqual(governance.plain_summary("Kept <!-- one --> and <!-- never ends"), "Kept  and <!-- never ends")
        started = time.perf_counter()
        governance.plain_summary("<!--" * 16000)
        self.assertLess(time.perf_counter() - started, 1)

    def test_vote_cards_get_the_plain_words_in_every_language(self):
        body = ("## In plain words\r\n- en: Faster chess | The computer answers sooner.\r\n- es: Ajedrez | Más rápido | siempre.\r\n"
                "- fr: Titre seul\r\n- xx: Unknown | Language\r\n\r\n## Summary\r\n- pt: Not here | Wrong part")
        expected = {"en": {"title": "Faster chess", "text": "The computer answers sooner."},
                    "es": {"title": "Ajedrez", "text": "Más rápido | siempre."}}
        self.assertEqual(governance.read_plain_words(body), expected)
        for nothing in (None, "", "## In plain words", "- en: No heading | Here"):
            self.assertEqual(governance.read_plain_words(nothing), {})
        self._sync_pull("first", {}, body=body)
        card, _ = self._listed({"id": "gh-pr-7"}, 1_800_000_000)
        self.assertEqual(card["plainWords"], expected)
        self._sync_pull("first", {})
        card, _ = self._listed({"id": "gh-pr-7"}, 1_800_000_000)
        self.assertEqual((card["plainWords"], card["title"]), ({}, "Change"))

    def test_proposal_marker_respects_privacy(self):
        marker = governance.format_proposal_marker("ai", requester_name="secret_user", ai_name="Claude", kind="feature")
        self.assertNotIn("secret_user", marker)
        meta, cleaned = governance.parse_proposal_marker(marker + "\n\nAdd dark mode")
        self.assertEqual(meta["privacy"], "ai")
        self.assertEqual(meta["ai"], "Claude")
        self.assertNotIn("requester", meta)
        self.assertEqual(cleaned, "Add dark mode")

    def test_new_github_accounts_wait_before_they_can_vote(self):
        proposal = self._propose()
        now = 1_800_000_000
        self.db.execute("INSERT INTO sessions VALUES ('new', 'New')")
        link_github(self.db, "new", "501", created=now - 10 * governance.DAY)
        self.db.commit()
        with self.assertRaises(governance.ApiError) as too_new:
            self._vote("new", proposal, "approve", now)
        self.assertEqual(too_new.exception.status, 403)
        self.assertIn("after 4 February 2027", str(too_new.exception))
        self.assertIn("after 4 February 2027", self._listed(proposal, now, "new")[1]["waitingNote"])
        later = now + 21 * governance.DAY
        self.assertEqual(self._vote("new", proposal, "approve", later)["approvals"], 1)
        self.assertIsNone(self._listed(proposal, later, "new")[1]["waitingNote"])

    def test_the_account_date_is_asked_once_and_never_guessed(self):
        proposal = self._propose()
        self.db.execute("INSERT INTO sessions VALUES ('sam', 'Sam')")
        self.db.execute("INSERT INTO connected_accounts VALUES ('github', '502', 'sam')")
        self.db.commit()
        with mock.patch.object(self.service, "call_github", side_effect=governance.URLError("down")), \
                self.assertLogs(level="WARNING"), self.assertRaises(governance.ApiError) as unknown:
            self._vote("sam", proposal, "approve", 1_800_000_000)
        self.assertEqual(unknown.exception.status, 503)
        with mock.patch.object(self.service, "call_github", return_value={"created_at": "2015-05-01T00:00:00Z"}) as call_github:
            self._vote("sam", proposal, "approve", 1_800_000_000)
            self._vote("sam", proposal, "reject", 1_800_000_000)
        call_github.assert_called_once_with("/user/502", base="https://api.github.com")

    def test_clicking_again_and_again_stops_and_keeps_the_last_vote(self):
        proposal = self._propose()
        self._create_voters("fast", 1)
        now = 1_800_000_000
        for choice in ("approve", "reject", "approve", "reject"):
            for _ in range(3):  # The same vote again changes nothing and is not counted.
                card = self._vote("fast-0", proposal, choice, now)
        self.assertEqual(len([log for log in card["logs"] if log["event"].startswith("vote_")]), 4)
        with self.assertRaises(governance.ApiError) as limit:
            self._vote("fast-0", proposal, "approve", now + 60)
        self.assertEqual(limit.exception.status, 429)
        self.assertEqual(self._listed(proposal, now + 60, "fast-0")[0]["myVote"], "reject")
        self.assertEqual(self._vote("fast-0", proposal, "approve", now + 601)["myVote"], "approve")

    def test_proposals_need_github_and_have_a_daily_limit(self):
        self._create_user("guest", "Guest")
        words = {"title": "More games", "summary": "Add a game."}
        with self.assertRaises(governance.ApiError) as refused:
            self.service.create_local_proposal(self.db, "guest", words)
        self.assertEqual(refused.exception.status, 403)
        self._create_voters("author", 1)
        with mock.patch.object(governance.time, "time", side_effect=range(1_800_000_000, 1_800_001_000)):
            for _ in range(3):
                self.service.create_local_proposal(self.db, "author-0", words)
            with self.assertRaises(governance.ApiError) as limit:
                self.service.create_local_proposal(self.db, "author-0", words)
        self.assertEqual(limit.exception.status, 429)

    def _hold(self, user, proposal, now, *, hold=True, is_steward=True):
        return self.service.steward_hold(self.db, user, {"proposalId": proposal["id"], "hold": hold, "reason": "Ten votes in one minute"},
                                         is_steward=is_steward, now=now)["proposal"]

    def test_a_steward_can_hold_a_result_for_24_hours(self):
        now = 1_800_000_000
        proposal = self._propose(created=now)
        voters = self._create_voters("voter", 10)
        for voter in voters:
            self._vote(voter, proposal, "approve", now)
        with self.assertRaises(governance.ApiError) as refused:
            self._hold("voter-0", proposal, now, is_steward=False)
        self.assertEqual(refused.exception.status, 403)
        held = self._hold("voter-0", proposal, now + 10)
        self.assertEqual((held["status"], held["canVote"], held["stewardHold"]["by"]), ("paused", True, "@voter0"))
        self.assertIn("Ten votes in one minute", held["pauseReason"])
        self.service.finalize_due(self.db, now=now + 1000)
        self.assertIsNone(self._listed(proposal, now + 1000)[0]["finalOutcome"])
        # It ends by itself, all votes are still there, and the result applies.
        ended, _ = self._listed(proposal, now + 10 + governance.STEWARD_HOLD)
        self.assertEqual((ended["finalOutcome"], ended["approvals"], ended["stewardHold"]), ("approved", 10, None))

    def test_a_hold_can_be_lifted_early_but_not_repeated(self):
        now = 1_800_000_000
        self._create_owner()
        self._create_voters("steward", 2)
        proposal = self._propose(created=now)
        self._hold("steward-0", proposal, now)
        self.assertIsNone(self._hold("owner-1", proposal, now + 60, hold=False, is_steward=False)["stewardHold"])
        with self.assertRaises(governance.ApiError) as again:
            self._hold("steward-0", proposal, now + 120)
        self.assertEqual(again.exception.status, 429)
        self.assertIsNotNone(self._hold("steward-1", proposal, now + 120)["stewardHold"])

    def _create_voters(self, prefix, count):
        voters = []
        for number in range(count):
            voter = f"{prefix}-{number}"
            self._create_user(voter, f"{prefix} {number}", handle=f"{prefix}{number}", github_id=f"{prefix}-github-{number}")
            voters.append(voter)
        return voters

    def _propose(self, author="author-1", created=None):
        self._create_user(author, "Alex", github_id=f"{author}-github")
        proposal = self.service.create_local_proposal(self.db, author, {
            "kind": "feature",
            "title": "Add keyboard sound toggle",
            "summary": "Let people toggle key clicks in settings.",
            "aiName": "Google Antigravity",
            "privacy": "both",
        })
        if created is not None:
            self.db.execute("UPDATE governance_proposals SET created = ? WHERE id = ?", (created, proposal["id"]))
            self.db.commit()
        return proposal

    def _vote(self, voter, proposal, choice, now):
        return self.service.cast_vote(self.db, voter, {"proposalId": proposal["id"], "vote": choice}, now=now)["proposal"]

    def _listed(self, proposal, now, user=None):
        listed = self.service.list_proposals(self.db, user, sync=False, now=now)
        return next(item for item in listed["proposals"] if item["id"] == proposal["id"]), listed

    def test_countdown_allows_mid_vote_switch_confirmation_and_finalizes_after_expiry(self):
        start_time = 1_800_000_000
        proposal = self._propose(created=start_time)
        latest = None
        for voter in self._create_voters("voter", 10):
            latest = self._vote(voter, proposal, "approve", start_time + 10)

        # Countdown starts instead of immediate lock so voters can confirm or switch.
        self.assertEqual(latest["approvals"], 10)
        self.assertTrue(latest["confirming"])
        self.assertTrue(latest["canVote"])
        self.assertEqual(latest["pendingOutcome"], "approved")
        self.assertIsNone(latest["finalOutcome"])
        self.assertEqual(latest["secondsRemaining"], 300)

        confirmed = self._vote("voter-0", proposal, "confirm", start_time + 20)
        self.assertTrue(confirmed["myConfirmed"])
        self.assertEqual(confirmed["confirmedCount"], 1)

        # Voter 9 changes their mind mid-vote, which cancels the countdown and logs the old vote.
        switched = self._vote("voter-9", proposal, "reject", start_time + 30)
        self.assertEqual((switched["approvals"], switched["rejections"]), (9, 1))
        self.assertFalse(switched["confirming"])
        self.assertEqual([rejector["label"] for rejector in switched["rejectors"]], ["@voter9"])
        self.assertIn("countdown_cancelled", [entry["event"] for entry in switched["logs"]])
        change_log = next(entry for entry in switched["logs"] if entry["event"] == "vote_changed")
        self.assertEqual((change_log["previousVote"], change_log["newVote"]), ("approve", "reject"))

        restarted = self._vote("voter-9", proposal, "approve", start_time + 40)
        self.assertTrue(restarted["confirming"])

        finalized, listed = self._listed(proposal, start_time + 341, "voter-0")
        self.assertEqual(finalized["finalOutcome"], "approved")
        self.assertEqual(finalized["status"], "approved")
        self.assertFalse(finalized["canVote"])
        self.assertTrue(any(log["event"] == "finalized_approved" for log in listed["historyLogs"]))

    def test_ten_rejections_deny_after_countdown(self):
        start_time = 1_800_000_000
        proposal = self._propose(created=start_time)
        for voter in self._create_voters("rejector", 10):
            self._vote(voter, proposal, "reject", start_time + 5)
        finalized, _ = self._listed(proposal, start_time + 310)
        self.assertEqual(finalized["rejections"], 10)
        self.assertEqual(finalized["status"], "denied")
        self.assertEqual(finalized["progressPct"], 100)

    def test_only_people_signed_in_with_github_can_vote(self):
        proposal = self._propose()
        self._create_user("guest-1", "Guest")
        with self.assertRaises(governance.ApiError) as caught:
            self._vote("guest-1", proposal, "approve", 1_800_000_000)
        self.assertEqual(caught.exception.status, 403)
        # Old guest votes saved before this rule no longer count.
        self.db.execute("INSERT INTO governance_votes (proposal_id, voter, vote, created) VALUES (?, 'guest-1', 'approve', 1)",
                        (proposal["id"],))
        self.db.commit()
        listed = self.service.list_proposals(self.db, "guest-1", sync=False)
        self.assertFalse(listed["canVote"])
        self.assertEqual(listed["proposals"][0]["approvals"], 0)

    def test_seven_day_rule_lets_most_of_three_voters_decide(self):
        start_time = 1_800_000_000
        proposal = self._propose(created=start_time)
        first, second, third = self._create_voters("member", 3)
        self._vote(first, proposal, "approve", start_time + 10)
        self._vote(second, proposal, "approve", start_time + 10)
        early, _ = self._listed(proposal, start_time + governance.FALLBACK_SECONDS - 60)
        self.assertFalse(early["confirming"])

        # Two voters are not enough, even after 7 days.
        waiting, _ = self._listed(proposal, start_time + governance.FALLBACK_SECONDS + 1)
        self.assertFalse(waiting["confirming"])
        self.assertIn("7-day rule active", waiting["stage"])

        later = start_time + governance.FALLBACK_SECONDS + 100
        self._vote(third, proposal, "reject", later)
        confirming, _ = self._listed(proposal, later + 1)
        self.assertTrue(confirming["confirming"])
        self.assertEqual(confirming["pendingOutcome"], "approved")
        finalized, _ = self._listed(proposal, later + 400)
        self.assertEqual(finalized["finalOutcome"], "approved")
        self.assertTrue(any("7-day rule" in (log["detail"] or "") for log in finalized["logs"]))

    def test_seven_day_rule_skips_ties(self):
        start_time = 1_800_000_000
        proposal = self._propose(created=start_time)
        for voter, choice in zip(self._create_voters("member", 4), ("approve", "approve", "reject", "reject")):
            self._vote(voter, proposal, choice, start_time + 10)
        tied, _ = self._listed(proposal, start_time + governance.FALLBACK_SECONDS + 10)
        self.assertFalse(tied["confirming"])

    def test_safety_pause_holds_the_result_until_lifted(self):
        start_time = 1_800_000_000
        self._create_owner()
        proposal = self._propose(created=start_time)
        for voter in self._create_voters("voter", 10):
            self._vote(voter, proposal, "approve", start_time + 10)
        with self.assertRaises(governance.ApiError):
            self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "approved"},
                                      now=start_time + 20)
        paused = self.service.owner_action(self.db, "owner-1", {
            "proposalId": proposal["id"], "decision": "paused", "reason": "It adds a leaked API key.",
        }, now=start_time + 20)["proposal"]
        self.assertEqual(paused["status"], "paused")
        self.assertEqual(paused["pauseReason"], "It adds a leaked API key.")

        held, _ = self._listed(proposal, start_time + 400)
        self.assertIsNone(held["finalOutcome"])
        self.assertEqual(held["status"], "paused")

        lifted = self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "clear"},
                                           now=start_time + 500)["proposal"]
        self.assertEqual(lifted["finalOutcome"], "approved")
        self.assertIsNone(lifted["pauseReason"])

    def test_owner_backup_approval_works_only_while_the_community_is_quiet(self):
        start_time = 1_800_000_000
        self._create_owner()
        proposal = self._propose(created=start_time)
        self.db.execute("UPDATE governance_proposals SET pr_head_sha = 'abc123' WHERE id = ?", (proposal["id"],))
        self.db.commit()
        backup = self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "backup"},
                                           now=start_time + 10)["proposal"]
        self.assertEqual(backup["ownerDecision"], "backup")
        self.assertEqual(backup["statusLabel"], "Owner Backup Approval")
        self.assertEqual(backup["approvedHeadSha"], "abc123")

        # One community rejection cancels the backup approval.
        (critic,) = self._create_voters("critic", 1)
        cancelled = self._vote(critic, proposal, "reject", start_time + 20)
        self.assertNotEqual(cancelled["statusLabel"], "Owner Backup Approval")
        self.assertIn("cancelled by a community rejection", cancelled["stage"])

        # While someone has rejected it, the owner cannot use the backup again.
        self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "clear"}, now=start_time + 30)
        with self.assertRaises(governance.ApiError) as caught:
            self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "backup"},
                                      now=start_time + 40)
        self.assertEqual(caught.exception.status, 409)

    def test_a_rejection_that_cancels_a_backup_starts_the_approval_check(self):
        self._create_owner()
        for index in range(2):
            self._create_user(f"voter-{index}", f"Voter {index}", handle=f"voter{index}", github_id=f"90{index}")
        governance.insert_local_proposal(self.db, "gh-pr-5", title="T", summary="S", kind="bug", requester="sam",
                                         ai_name="Claude", privacy="both", detail="New")
        self.db.commit()
        self.service.owner_action(self.db, "owner-1", {"proposalId": "gh-pr-5", "decision": "backup"})
        with mock.patch.object(self.service, "request_approval_check") as check:
            for voter, vote, expected in (
                ("voter-0", "approve", 0), ("voter-0", "reject", 1), ("voter-1", "reject", 1),
                ("voter-0", "clear", 1), ("voter-1", "clear", 2),
            ):
                self.service.cast_vote(self.db, voter, {"proposalId": "gh-pr-5", "vote": vote})
                self.assertEqual(check.call_count, expected, (voter, vote))

    def test_owner_backup_cannot_change_a_decided_vote(self):
        start_time = 1_800_000_000
        self._create_owner()
        proposal = self._propose(created=start_time)
        for voter in self._create_voters("rejector", 10):
            self._vote(voter, proposal, "reject", start_time + 5)
        self._listed(proposal, start_time + 400)
        with self.assertRaises(governance.ApiError) as caught:
            self.service.owner_action(self.db, "owner-1", {"proposalId": proposal["id"], "decision": "backup"},
                                      now=start_time + 500)
        self.assertEqual(caught.exception.status, 409)

    def test_owner_names_alone_do_not_grant_owner_rights(self):
        for user_id, handle in (("fake-1", "owner"), ("fake-2", "sayedon"), ("fake-3", "scienceknowledge-senko-tails-eggman")):
            self._create_user(user_id, "Not the owner", handle=handle)
            self.assertFalse(self.service.is_owner(self.db, user_id))
        self._create_user("other-github", "Other", handle="member-abc123", github_id="999")
        self.assertFalse(self.service.is_owner(self.db, "other-github"))
        self._create_owner("real-owner")
        self.assertTrue(self.service.is_owner(self.db, "real-owner"))

    def test_non_owner_cannot_pause(self):
        proposal = self._propose(author="guest-1")
        with self.assertRaises(governance.ApiError) as caught:
            self.service.owner_action(self.db, "guest-1", {
                "proposalId": proposal["id"], "decision": "paused", "reason": "No",
            })
        self.assertEqual(caught.exception.status, 403)

    def test_migrate_is_idempotent(self):
        governance.migrate(self.db)
        governance.migrate(self.db)

    def test_safety_pause_on_a_pr_starts_the_approval_check_right_away(self):
        self._create_owner()
        proposal = self._propose()
        self.db.execute("UPDATE governance_proposals SET github_kind = 'pr', github_number = 57 WHERE id = ?",
                        (proposal["id"],))
        self.db.commit()
        self.service.token = "test-token"
        with mock.patch.object(self.service, "call_github", return_value={}) as call_github:
            self.service.owner_action(self.db, "owner-1", {
                "proposalId": proposal["id"], "decision": "paused", "reason": "Checking a safety report.",
            })
        call_github.assert_called_once_with(
            "/actions/workflows/community-approval.yml/dispatches", method="POST",
            payload={"ref": "main", "inputs": {"pull": "57"}},
        )

    def test_community_approval_remembers_the_approved_pr_version(self):
        start_time = 1_800_000_000
        proposal = self._propose(created=start_time)
        self.db.execute("UPDATE governance_proposals SET pr_head_sha = 'abc123' WHERE id = ?", (proposal["id"],))
        self.db.commit()
        for voter in self._create_voters("voter", 10):
            self._vote(voter, proposal, "approve", start_time + 10)
        finalized, _ = self._listed(proposal, start_time + 400)
        self.assertEqual(finalized["approvedHeadSha"], "abc123")

    def _sync_pull(self, commit, files_by_commit, body=""):
        """Sync one open pull request at this commit. The files say what each commit changes."""
        pull = {"number": 7, "title": "Change", "body": body, "state": "open", "user": {"login": "sam"},
                "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-02T00:00:00Z",
                "head": {"sha": commit}, "base": {"ref": "main"}}

        def answer(path, **_):
            if path.startswith("/compare/"):
                files = files_by_commit[path.rsplit("...", 1)[1]]
                if isinstance(files, Exception):
                    raise files
                return {"files": files}
            return [pull] if path == "/pulls" else []

        with mock.patch.object(self.service, "call_github", side_effect=answer), \
                mock.patch.object(self.service, "request_approval_check") as check:
            self.service.sync_from_github(self.db, force=True)
        saved = self.db.execute("SELECT * FROM governance_proposals WHERE id = 'gh-pr-7'").fetchone()
        return saved, check.call_count

    def _approve_pull(self):
        self._sync_pull("first", {})
        for voter in self._create_voters("voter", 10):
            self._vote(voter, {"id": "gh-pr-7"}, "approve", 1_800_000_000)
        self.service.finalize_due(self.db, now=1_800_000_400)

    CHANGED = {"first": [{"filename": "a.js", "sha": "1"}], "second": [{"filename": "a.js", "sha": "2"}]}

    def test_a_pull_request_that_changes_after_approval_gets_new_approvals(self):
        self._approve_pull()
        saved, checks = self._sync_pull("second", self.CHANGED)
        self.assertEqual((saved["final_outcome"], saved["approved_head_sha"], checks), (None, None, 1))
        started = saved["round_started"]
        # Three new votes are not enough yet: the 7 days start again too.
        for number in range(3):
            card = self._vote(f"voter-{number}", saved, "approve", started + 60)
        self.assertEqual((card["approvals"], card["pendingOutcome"]), (3, None))
        self.assertIn("approvals started again", card["stage"])
        self.assertEqual(card["fallbackAt"], started + governance.FALLBACK_SECONDS)
        self.assertIn("approvals start again", " ".join(log["detail"] or "" for log in card["logs"]))
        # The same new version does not start them again.
        saved, checks = self._sync_pull("second", {})
        self.assertEqual((saved["round_started"], checks), (started, 0))

    def test_an_edit_during_the_vote_clears_approvals_and_keeps_rejections(self):
        self._sync_pull("first", {})
        for voter in self._create_voters("fan", 9):
            self._vote(voter, {"id": "gh-pr-7"}, "approve", 1_800_000_000)
        for voter in self._create_voters("critic", 2):
            self._vote(voter, {"id": "gh-pr-7"}, "reject", 1_800_000_000)
        saved, _ = self._sync_pull("second", self.CHANGED)
        self.assertEqual(self.service._vote_counts(self.db, "gh-pr-7"), (0, 2))
        card = self._vote("fan-0", saved, "approve", saved["round_started"] + 60)
        self.assertEqual((card["approvals"], card["rejections"], card["pendingOutcome"]), (1, 2, None))

    def _edit_many_times(self, edits):
        """Someone votes and the pull request changes, again and again. Returns the saved vote."""
        self._sync_pull("version-0", {})
        self._create_voters("fan", 1)
        for number in range(1, edits + 1):
            self._vote("fan-0", {"id": "gh-pr-7"}, "approve", int(time.time()))
            files = {f"version-{version}": [{"filename": "a.js", "sha": str(version)}] for version in (number - 1, number)}
            saved, _ = self._sync_pull(f"version-{number}", files)
        return saved

    def test_editing_too_often_rests_approving_but_never_rejecting(self):
        self.assertIsNone(self._edit_many_times(governance.EDITS_BEFORE_REST - 1)["rest_until"])
        self.db.execute("DELETE FROM governance_proposals")
        self.db.execute("DELETE FROM governance_logs")
        self.db.execute("DELETE FROM connected_accounts")
        self.db.execute("DELETE FROM github_account_dates")
        self.db.execute("DELETE FROM accounts")
        self.db.execute("DELETE FROM sessions")
        self.db.execute("DELETE FROM action_counts")
        self.db.commit()
        saved = self._edit_many_times(governance.EDITS_BEFORE_REST)
        now = int(time.time())
        self.assertGreater(saved["rest_until"], now + governance.REST_AFTER_EDITS - 60)
        with self.assertRaises(governance.ApiError) as resting:
            self._vote("fan-0", saved, "approve", now)
        self.assertEqual(resting.exception.status, 409)
        card = self._vote("fan-0", saved, "reject", now)
        self.assertEqual((card["rejections"], card["canVote"], card["canApprove"]), (1, True, False))
        self.assertIn("approving rests", card["stage"])
        # Another edit makes the rest longer, and after a quiet day approving works again.
        self.db.execute("UPDATE governance_proposals SET rest_until = ?", (now + 60,))
        self.db.commit()
        files = {"version-3": [], "version-4": [{"filename": "a.js", "sha": "4"}]}
        saved, _ = self._sync_pull("version-4", files)
        self.assertGreater(saved["rest_until"], now + 60)
        later = saved["rest_until"] + 1
        self.assertEqual(self._vote("fan-0", saved, "approve", later)["approvals"], 1)

    def test_an_edit_during_the_countdown_stops_an_approval_but_not_a_rejection(self):
        for choice, pending in (("approve", None), ("reject", "denied")):
            with self.subTest(choice=choice):
                self.db.execute("DELETE FROM governance_proposals")
                self.db.execute("DELETE FROM governance_votes")
                self.db.commit()
                self._sync_pull("first", {})
                for voter in self._create_voters(choice, 10):
                    self._vote(voter, {"id": "gh-pr-7"}, choice, 1_800_000_000)
                saved, _ = self._sync_pull("second", self.CHANGED)
                self.assertEqual(saved["pending_outcome"], pending)
                self.assertEqual(saved["confirm_until"] is None, pending is None)

    def test_an_edit_that_github_cannot_compare_yet_never_counts_as_approved(self):
        self._sync_pull("first", {})
        for voter in self._create_voters("voter", 10):
            self._vote(voter, {"id": "gh-pr-7"}, "approve", 1_800_000_000)
        down = governance.HTTPError("url", 502, "Bad Gateway", {}, None)
        self._sync_pull("second", {"first": down})
        self.service.finalize_due(self.db, now=1_800_000_400)
        saved = self.db.execute("SELECT * FROM governance_proposals WHERE id = 'gh-pr-7'").fetchone()
        # The approval check compares this with the newest commit, so the edit still waits.
        self.assertEqual(saved["approved_head_sha"], "first")

    def test_an_edit_before_any_vote_is_not_announced(self):
        self._sync_pull("first", {})
        saved, checks = self._sync_pull("second", {})
        self.assertEqual((saved["round_started"], checks), (None, 0))

    def test_bringing_in_only_main_keeps_the_approval(self):
        self._approve_pull()
        same = [{"filename": "a.js", "sha": "1"}]
        for _ in range(2):  # The second sync remembers the answer and asks GitHub nothing.
            saved, checks = self._sync_pull("merged-main", {"first": same, "merged-main": list(same)})
            self.assertEqual((saved["final_outcome"], checks), ("approved", 0))
        self.assertEqual(len(self.service.same_versions), 1)

    def test_an_approval_stays_when_github_cannot_answer_and_ends_when_the_old_version_is_gone(self):
        self._approve_pull()
        files = [{"filename": "a.js", "sha": "1"}]
        down = governance.HTTPError("url", 502, "Bad Gateway", {}, None)
        self.assertEqual(self._sync_pull("second", {"first": down, "second": files})[0]["final_outcome"], "approved")
        gone = governance.HTTPError("url", 404, "Not Found", {}, None)
        self.assertIsNone(self._sync_pull("second", {"first": gone, "second": files})[0]["final_outcome"])

    def test_an_edit_ends_a_backup_approval_and_keeps_rejections(self):
        self._create_owner()
        self._sync_pull("first", {})
        self.service.owner_action(self.db, "owner-1", {"proposalId": "gh-pr-7", "decision": "backup"})
        (critic,) = self._create_voters("critic", 1)
        self._vote(critic, {"id": "gh-pr-7"}, "reject", 1_800_000_000)
        saved, checks = self._sync_pull("second", {"first": [], "second": [{"filename": "a.js", "sha": "2"}]})
        self.assertEqual((saved["owner_decision"], checks), (None, 1))
        self.assertEqual(self.service._vote_counts(self.db, "gh-pr-7"), (0, 1))

    def test_migration_adds_the_pr_version_columns_to_old_databases(self):
        old = sqlite3.connect(":memory:")
        old.row_factory = sqlite3.Row
        old.execute("CREATE TABLE governance_proposals (id TEXT PRIMARY KEY, created INTEGER, updated INTEGER)")
        old.execute("CREATE TABLE governance_votes (proposal_id TEXT, user TEXT)")
        governance.migrate(old)
        columns = {row["name"] for row in old.execute("PRAGMA table_info(governance_proposals)")}
        self.assertTrue({"pr_head_sha", "approved_head_sha", "pause_reason", "round_started", "voted_head_sha",
                         "rest_until", "hold_until", "hold_reason", "hold_by"} <= columns)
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

    def _load_with_pull_requests(self, amount):
        """Load Votes twice with this many pull requests, and count the database trips of the second load."""
        pulls = [{
            "number": number, "title": f"Change {number}", "body": "", "state": "open", "head": {"sha": "abc"},
            "user": {"login": "sam"}, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-02T00:00:00Z",
        } for number in range(1, amount + 1)]
        statements = []
        with mock.patch.object(self.service, "call_github", side_effect=lambda path, **_: pulls if path == "/pulls" else []):
            self.service.sync_from_github(self.db, force=True)
            self.db.set_trace_callback(statements.append)
            self.service.last_sync = float("-inf")
            result = self.service.list_proposals(self.db, None)
            self.db.set_trace_callback(None)
        self.assertEqual(len(result["proposals"]), amount)
        return statements

    def test_more_proposals_do_not_need_more_database_trips(self):
        few = self._load_with_pull_requests(2)
        many = self._load_with_pull_requests(12)
        self.assertEqual(len(few), len(many))
        self.assertFalse([statement for statement in many if "UPDATE" in statement], "Nothing changed, so nothing is saved again")

    def test_deploy_checks_happen_before_the_database_is_locked(self):
        pull = {
            "number": 7, "title": "Change", "body": "", "state": "closed", "merged_at": "2026-01-02T00:00:00Z",
            "merge_commit_sha": "abc", "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-02T00:00:00Z",
        }

        def answer(path, **_):
            self.assertFalse(self.db.in_transaction, path)
            if path == "/deployments":
                return [{"id": 5}]
            return {"/pulls": [pull], "/deployments/5/statuses": [{"state": "failure"}]}.get(path, [])

        with mock.patch.object(self.service, "call_github", side_effect=answer):
            result = self.service.list_proposals(self.db, None)
        self.assertEqual(result["proposals"][0]["deployState"], "failed")

    def test_failed_github_sync_is_logged_and_votes_still_load(self):
        self.service.token = "test-token"
        error = governance.URLError("down")
        with mock.patch.object(self.service, "call_github", side_effect=error), \
                self.assertLogs(level="WARNING") as logs:
            self.service.sync_from_github(self.db, force=True)
        self.assertIn("could not sync", logs.output[0])

    def test_votes_does_not_wait_for_github_again_while_it_is_down(self):
        with mock.patch.object(self.service, "call_github", side_effect=governance.URLError("down")) as call_github, \
                self.assertLogs(level="WARNING"):
            for _ in range(5):
                self.service.list_proposals(self.db, None)
            self.assertEqual(call_github.call_count, 2)
            self.service.next_try -= governance.RETRY_SYNC_SECONDS + 1
            self.service.list_proposals(self.db, None)
            self.assertEqual(call_github.call_count, 4)

    def test_items_closed_or_deleted_on_github_close_in_votes(self):
        def item(number, state):
            return {"number": number, "title": "Bug", "body": "", "state": state, "user": {"login": "sam"},
                    "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-02T00:00:00Z"}

        open_issues = [item(8, "open"), item(9, "open"), item(10, "open")]
        with mock.patch.object(self.service, "call_github", side_effect=lambda path, **_: open_issues if path == "/issues" else []):
            self.service.sync_from_github(self.db, force=True)

        def answer(path, **_):
            if path == "/issues/9":
                raise governance.HTTPError(path, 404, "Not Found", {}, None)
            return {"/issues": [item(10, "open")], "/issues/8": item(8, "closed")}.get(path, [])

        with mock.patch.object(self.service, "call_github", side_effect=answer):
            self.service.sync_from_github(self.db, force=True)
        states = {row["github_number"]: row["github_state"] for row in self.db.execute("SELECT * FROM governance_proposals")}
        self.assertEqual(states, {8: "closed", 9: "closed", 10: "open"})

    def test_two_servers_announce_one_result_only_once(self):
        governance.insert_local_proposal(self.db, "same", title="T", summary="S", kind="bug", requester="sam",
                                         ai_name=None, privacy="both", detail="New")
        self.db.execute("UPDATE governance_proposals SET pending_outcome = 'approved', confirm_until = 1")
        self.db.commit()
        proposal = self.db.execute("SELECT * FROM governance_proposals").fetchone()
        with mock.patch.object(self.service, "_sync_outcome_to_github") as announce:
            answers = [self.service._finalize_one(self.db, proposal, governance.VOTE_THRESHOLD, 0, 100) for _ in range(2)]
        self.assertEqual(answers, [True, False])
        announce.assert_called_once()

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
