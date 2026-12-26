"""Votes and feedback must still reach GitHub after the project gets a new name there."""
import io
import json
import unittest
from email.message import Message
from unittest import mock
from urllib.error import HTTPError
from urllib.request import HTTPSHandler, Request, build_opener
from urllib.response import addinfourl

import github_requests

OLD_ADDRESS = "https://api.github.com/repos/someone/old-name/actions/workflows/check.yml/dispatches"
NEW_ADDRESS = "https://api.github.com/repositories/1/actions/workflows/check.yml/dispatches"


class PretendGitHub(HTTPSHandler):
    """Answers the old address with "moved" and remembers every request."""

    def __init__(self, code, new_address):
        super().__init__()
        self.code, self.new_address, self.requests = code, new_address, []

    def https_open(self, request):
        self.requests.append(request)
        headers = Message()
        moved = request.full_url == OLD_ADDRESS
        if moved:
            headers["Location"] = self.new_address
        answer = addinfourl(io.BytesIO(b"{}"), headers, request.full_url, self.code if moved else 200)
        answer.msg = "answer"
        return answer


class MovedProjectTests(unittest.TestCase):
    def send(self, code=307, new_address=NEW_ADDRESS, method="POST"):
        github = PretendGitHub(code, new_address)
        opener = build_opener(github, github_requests.FollowMovedProject)
        request = Request(OLD_ADDRESS, data=json.dumps({"ref": "main"}).encode(),
                          headers={"Authorization": "Bearer key"}, method=method)
        with mock.patch.object(github_requests, "opener", opener):
            try:
                with github_requests.open_github(request, timeout=1) as response:
                    return response.status, github.requests
            except HTTPError as error:
                error.close()
                return error.code, github.requests

    def test_the_same_request_goes_to_the_new_address(self):
        for code in github_requests.MOVED:
            for method in ("POST", "PUT", "PATCH"):
                with self.subTest(code=code, method=method):
                    status, requests = self.send(code, method=method)
                    self.assertEqual(status, 200)
                    self.assertEqual(requests[1].full_url, NEW_ADDRESS)
                    self.assertEqual(requests[1].get_method(), method)
                    self.assertEqual(requests[1].data, b'{"ref": "main"}')
                    self.assertEqual(requests[1].get_header("Authorization"), "Bearer key")

    def test_the_secret_key_never_goes_to_another_website(self):
        for address in ("https://evil.test/", "http://api.github.com/", "https://api.github.com.evil.test/"):
            with self.subTest(address=address):
                status, requests = self.send(new_address=address)
                self.assertEqual(status, 307)
                self.assertEqual(len(requests), 1)


if __name__ == "__main__":
    unittest.main()
