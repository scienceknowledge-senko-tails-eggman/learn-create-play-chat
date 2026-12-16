import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))

from trim_actions_caches import cache_family, pick_caches_to_delete  # noqa: E402


def make_cache(cache_id, key, ref="refs/heads/main", day=1, size=10):
    return {"id": cache_id, "key": key, "ref": ref, "size_in_bytes": size,
            "last_accessed_at": f"2026-12-{day:02d}T00:00:00Z"}


class TrimActionsCachesTest(unittest.TestCase):
    def test_family_drops_the_last_part(self):
        self.assertEqual(cache_family("node-cache-Linux-x64-npm-abc123"), "node-cache-Linux-x64-npm")
        self.assertEqual(cache_family("gradle-9.9.4"), "gradle")
        self.assertEqual(cache_family("plainkey"), "plainkey")

    def test_keeps_newest_copies_per_branch(self):
        caches = [make_cache(day, f"codeql-overlay-js-{day}", day=day) for day in range(1, 6)]
        caches.append(make_cache(99, "codeql-overlay-js-old", ref="refs/heads/pillar/learn", day=1))
        deleted = [cache["id"] for cache in pick_caches_to_delete(caches, set(), keep=2)]
        self.assertEqual(deleted, [1, 2, 3])

    def test_removes_closed_pull_request_caches_only(self):
        caches = [
            make_cache(1, "node-cache-a", ref="refs/pull/7/merge", day=3),
            make_cache(2, "node-cache-b", ref="refs/pull/8/merge", day=3),
            make_cache(3, "codeql-java-x", ref="refs/pull/7/head", day=2),
        ]
        deleted = [cache["id"] for cache in pick_caches_to_delete(caches, {8})]
        self.assertEqual(deleted, [3, 1])

    def test_nothing_to_delete(self):
        self.assertEqual(pick_caches_to_delete([make_cache(1, "only-one")], set()), [])


if __name__ == "__main__":
    unittest.main()
