"""
Home Pillar — GitHub sign-in
What it does: Signs people in with GitHub, and proves who owns an account before it moves to another device.
Branch: main
Connects to: people.py, server.py, pillars/home/account.js
"""
import base64
import hashlib
import json
import os
import secrets
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

import people
from api_validation import ApiError, text


SCHEMA = """
CREATE TABLE IF NOT EXISTS passkeys (
    id TEXT PRIMARY KEY, user TEXT NOT NULL, public_key TEXT NOT NULL, sign_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS identity_challenges (
    id TEXT PRIMARY KEY, user TEXT NOT NULL, purpose TEXT NOT NULL, value TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS connected_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY(provider,subject)
);
"""
GITHUB_CALLBACK = "/api/account/oauth/github"


def github_client_id():
    return os.environ.get("LCPC_GITHUB_CLIENT_ID", "").strip()


def github_credentials():
    client = github_client_id()
    secret = os.environ.get("LCPC_GITHUB_CLIENT_SECRET")
    return (client, secret) if client and secret else None


def github_linked(db, user):
    return db.execute("SELECT 1 FROM connected_accounts WHERE user = ? AND provider = 'github'",
                      (user,)).fetchone() is not None


def options(db, user):
    return {
        "providers": {"github": bool(github_credentials())},
        "connected": ["github"] if github_linked(db, user) else [],
        "device": bool(github_client_id()),
    }


def base_origin(handler):
    configured = os.environ.get("LCPC_AUTH_ORIGIN", "")
    if configured:
        origin = urlsplit(configured)
        loopback = origin.hostname in ("localhost", "127.0.0.1") and not os.environ.get("VERCEL")
        if (origin.hostname and not origin.username and origin.path in ("", "/")
                and not origin.query and not origin.fragment
                and (origin.scheme == "https" or (loopback and origin.scheme == "http"))):
            return configured.rstrip("/")
        raise ApiError(503, "Configure the sign-in origin for this deployment.")
    host = handler.headers.get("Host", "")
    hostname = urlsplit("//" + host).hostname
    if not hostname or not (hostname.endswith(".vercel.app") or hostname.endswith(".chatgpt.site")):
        raise ApiError(503, "Configure the sign-in origin for this deployment.")
    return "https://" + host


def reserve(db, user, purpose, value, lifetime=600):
    state = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute("DELETE FROM identity_challenges WHERE expires <= ?", (now,))
    db.execute("INSERT INTO identity_challenges VALUES (?,?,?,?,?)", (people.digest(state), user, purpose, value, now + lifetime))
    return state


def read_challenge(db, user, purpose, state):
    row = db.execute("""
        DELETE FROM identity_challenges WHERE id=? AND user=? AND purpose=? AND expires>? RETURNING value
    """, (people.digest(state), user, purpose, int(time.time()))).fetchone()
    if not row:
        raise ApiError(400, "This sign-in step expired. Start again.")
    return row["value"]


def github_start(db, user, origin, account=None):
    config = github_credentials()
    if not config:
        raise ApiError(503, "GitHub sign-in needs setup.")
    verifier = secrets.token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = reserve(db, user, "github", json.dumps({"verifier": verifier, "account": account}))
    arguments = {
        "client_id": config[0],
        "redirect_uri": origin + GITHUB_CALLBACK,
        "state": state,
        "scope": "read:user",
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return {"url": "https://github.com/login/oauth/authorize?" + urlencode(arguments)}


def fetch_json(url, *, data=None, token=None):
    headers = {"Accept": "application/json", "User-Agent": "LearnCreatePlayChat"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if data:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    with urlopen(Request(url, data=urlencode(data).encode() if data else None, headers=headers), timeout=7) as response:
        return json.load(response)


def github_subject(code, verifier, origin):
    config = github_credentials()
    if not config:
        raise ApiError(503, "GitHub sign-in needs setup.")
    try:
        auth = fetch_json("https://github.com/login/oauth/access_token", data={
            "code": code, "client_id": config[0], "client_secret": config[1],
            "redirect_uri": origin + GITHUB_CALLBACK, "code_verifier": verifier,
        })
        profile = fetch_json("https://api.github.com/user", token=auth["access_token"])
        subject = profile["id"]
        if type(subject) is not int or subject <= 0:
            raise ValueError("Invalid GitHub user ID")
        return str(subject)
    except (KeyError, TypeError, ValueError, URLError) as error:
        raise ApiError(502, "GitHub did not finish signing in. Try again.") from error


def device_start():
    client = github_client_id()
    if not client:
        raise ApiError(503, "GitHub terminal sign-in needs setup.")
    try:
        result = fetch_json("https://github.com/login/device/code", data={"client_id": client, "scope": "read:user"})
        if isinstance(result, dict):
            error = result.get("error")
            if error == "device_flow_disabled":
                raise ApiError(503, "Device Flow is disabled on the GitHub OAuth app for this site.")
            if error in ("incorrect_client_credentials", "invalid_client", "Not Found"):
                raise ApiError(503, "GitHub did not recognize the OAuth client ID for this site.")
        code, user_code = result["device_code"], result["user_code"]
        expires, interval = result["expires_in"], result["interval"]
        if (not isinstance(code, str) or not 1 <= len(code) <= 200
                or not isinstance(user_code, str) or not 1 <= len(user_code) <= 24
                or type(expires) is not int or not 1 <= expires <= 1800
                or type(interval) is not int or not 1 <= interval <= 60):
            raise ValueError("Invalid device response")
        return code, user_code, expires, interval
    except HTTPError as error:
        if error.code == 404:
            raise ApiError(503, "GitHub did not find an OAuth app with that client ID. Check the GitHub OAuth app settings.") from error
        raise ApiError(502, "GitHub could not start terminal sign-in. Try again in a moment.") from error
    except (TimeoutError, URLError) as error:
        raise ApiError(502, "The site could not reach GitHub for terminal sign-in. Try again in a moment.") from error
    except (KeyError, TypeError, ValueError) as error:
        raise ApiError(502, "GitHub sent an unexpected response when starting terminal sign-in.") from error


def device_poll(db, user, state):
    row = db.execute("""
        SELECT value FROM identity_challenges
        WHERE id=? AND user=? AND purpose='device' AND expires>?
    """, (people.digest(state), user, int(time.time()))).fetchone()
    if not row:
        raise ApiError(400, "This terminal sign-in expired. Start again.")
    details = json.loads(row["value"])
    remaining = details["next"] - int(time.time())
    if remaining > 0:
        return None, remaining
    details["next"] = int(time.time()) + details["interval"]
    save_device_poll(db, user, state, details)
    return details, details["interval"]


def save_device_poll(db, user, state, details):
    db.execute("UPDATE identity_challenges SET value=? WHERE id=? AND user=? AND purpose='device'",
               (json.dumps(details), people.digest(state), user))


def device_subject(code):
    try:
        result = fetch_json("https://github.com/login/oauth/access_token", data={
            "client_id": github_client_id(), "device_code": code,
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
        })
        status = result.get("error")
        if status in ("authorization_pending", "slow_down"):
            return None, status
        if status in ("expired_token", "access_denied"):
            raise ApiError(400, "This terminal sign-in ended. Start again.")
        profile = fetch_json("https://api.github.com/user", token=result["access_token"])
        subject = profile["id"]
        if type(subject) is not int or subject <= 0:
            raise ValueError("Invalid GitHub user ID")
        return str(subject), None
    except (KeyError, TypeError, ValueError, URLError) as error:
        raise ApiError(502, "GitHub did not finish terminal sign-in. Try again.") from error


def connect_github(db, user, subject, account, *, cli=False):
    link = db.execute("SELECT user FROM connected_accounts WHERE provider = 'github' AND subject = ?",
                      (subject,)).fetchone()
    if link:
        if account and account != link["user"]:
            raise ApiError(409, "That GitHub account is already linked to another playground account.")
        return people.session_token(db, link["user"], cli=cli)

    if account:
        if github_linked(db, account):
            raise ApiError(409, "This playground account is already linked to GitHub.")
    else:
        account = user
        if people.profile(db, user)["account"]:
            raise ApiError(409, "Restart GitHub sign-in from your account page.")
        handle = "member-" + secrets.token_hex(6)
        db.execute("INSERT INTO accounts(user,handle) VALUES (?,?)", (account, handle))

    db.execute("INSERT INTO connected_accounts VALUES ('github',?,?)", (subject, account))
    return people.session_token(db, account, cli=cli)


def passkey_start(db, user, origin):
    import webauthn
    from webauthn.helpers import bytes_to_base64url
    from webauthn.helpers.structs import UserVerificationRequirement

    authentication = webauthn.generate_authentication_options(
        rp_id=urlsplit(origin).hostname, user_verification=UserVerificationRequirement.REQUIRED)
    state = reserve(db, user, "authenticate", bytes_to_base64url(authentication.challenge))
    return {"state": state, "options": json.loads(webauthn.options_to_json(authentication))}


def passkey_account(db, user, data, origin):
    import webauthn
    from webauthn.helpers import base64url_to_bytes
    from webauthn.helpers.exceptions import WebAuthnException

    challenge = base64url_to_bytes(read_challenge(db, user, "authenticate", text(data, "state", 80)))
    credential = data.get("credential")
    if not isinstance(credential, dict) or not isinstance(credential.get("id"), str):
        raise ApiError(400, "Choose a valid passkey.")
    try:
        key = db.execute("SELECT * FROM passkeys WHERE id=?", (credential["id"],)).fetchone()
        if not key:
            raise ApiError(401, "This passkey is not connected to an account.")
        result = webauthn.verify_authentication_response(
            credential=credential, expected_challenge=challenge, expected_rp_id=urlsplit(origin).hostname,
            expected_origin=origin, credential_public_key=base64url_to_bytes(key["public_key"]),
            credential_current_sign_count=key["sign_count"], require_user_verification=True)
        db.execute("UPDATE passkeys SET sign_count=? WHERE id=?", (result.new_sign_count, key["id"]))
        return key["user"]
    except WebAuthnException as error:
        raise ApiError(401, "The passkey could not be verified.") from error
