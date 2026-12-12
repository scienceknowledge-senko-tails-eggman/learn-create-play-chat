"""WebAuthn and provider account linking. Provider credentials stay on the server."""
import json
import os
import secrets
import time

import jwt
from urllib.error import URLError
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
PROVIDERS = {
    "google": ("https://accounts.google.com/o/oauth2/v2/auth", "https://oauth2.googleapis.com/token",
               "https://openidconnect.googleapis.com/v1/userinfo", "openid profile", "sub"),
    "microsoft": ("https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
                  "https://login.microsoftonline.com/common/oauth2/v2.0/token",
                  "https://graph.microsoft.com/v1.0/me", "User.Read", "id"),
    "github": ("https://github.com/login/oauth/authorize", "https://github.com/login/oauth/access_token",
               "https://api.github.com/user", "read:user", "id"),
    "apple": ("https://appleid.apple.com/auth/authorize", "https://appleid.apple.com/auth/token", "", "", "sub"),
}


def credentials(provider):
    if not isinstance(provider,str) or provider not in PROVIDERS:
        return None
    prefix = "LCPC_" + provider.upper()
    client = os.environ.get(prefix + "_CLIENT_ID")
    secret = os.environ.get(prefix + "_CLIENT_SECRET")
    return (client, secret) if client and secret else None


def options(db, user):
    return {
        "providers": {provider: bool(credentials(provider)) for provider in PROVIDERS},
        "connected": [r["provider"] for r in db.execute("SELECT provider FROM connected_accounts WHERE user = ?", (user,))],
        "verification": bool(verification_service()),
        "passkeys": db.execute("SELECT COUNT(*) AS count FROM passkeys WHERE user = ?", (user,)).fetchone()["count"],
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


def reserve(db, user, purpose, value):
    state = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute("DELETE FROM identity_challenges WHERE expires <= ?", (now,))
    db.execute("INSERT INTO identity_challenges VALUES (?,?,?,?,?)", (people.digest(state), user, purpose, value, now + 600))
    return state


def read_challenge(db, user, purpose, state):
    row = db.execute("""
        DELETE FROM identity_challenges WHERE id=? AND user=? AND purpose=? AND expires>? RETURNING value
    """, (people.digest(state), user, purpose, int(time.time()))).fetchone()
    if not row:
        raise ApiError(400, "This sign-in step expired. Start again.")
    return row["value"]


def provider_start(db, user, data, origin):
    provider = data.get("provider")
    config = credentials(provider)
    if not config:
        raise ApiError(503, "This sign-in provider is not available on this deployment.")
    authorize, _, _, scope, _ = PROVIDERS[provider]
    nonce = secrets.token_urlsafe(24)
    state = reserve(db, user, provider, nonce)
    arguments = {"client_id": config[0], "redirect_uri": origin + "/api/account/oauth/" + provider,
                 "response_type": "code", "state": state}
    if scope:
        arguments["scope"] = scope
    if provider == "apple":
        arguments.update(response_mode="query", nonce=nonce)
    return {"url": authorize + "?" + urlencode(arguments)}


def fetch_json(url, *, data=None, token=None):
    headers = {"Accept": "application/json", "User-Agent": "LearnCreatePlayChat"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if data:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    with urlopen(Request(url, data=urlencode(data).encode() if data else None, headers=headers), timeout=7) as res:
        return json.load(res)


def exchange(provider, code, nonce, origin):
    config = credentials(provider)
    if not config:
        raise ApiError(503, "This sign-in provider is not available on this deployment.")
    _, endpoint, profile_url, _, subject_key = PROVIDERS[provider]
    try:
        auth = fetch_json(endpoint, data={
            "grant_type": "authorization_code", "code": code, "client_id": config[0],
            "client_secret": config[1], "redirect_uri": origin + "/api/account/oauth/" + provider,
        })
        if provider == "apple":
            token = auth["id_token"]
            key = jwt.PyJWKClient("https://appleid.apple.com/auth/keys", timeout=7).get_signing_key_from_jwt(token)
            result = jwt.decode(token, key.key, algorithms=["RS256"], audience=config[0],
                                issuer="https://appleid.apple.com", options={"require": ["exp", "iat", "sub", "nonce"]})
            if result.get("nonce") != nonce:
                raise ValueError("Invalid claim")
        else:
            result = fetch_json(profile_url, token=auth["access_token"])
        return str(result[subject_key])
    except (KeyError, TypeError, ValueError, URLError, jwt.PyJWTError) as error:
        raise ApiError(502, "The provider did not finish signing in. Try again.") from error


def connect_provider(db, user, provider, subject):
    link = db.execute("SELECT user FROM connected_accounts WHERE provider=? AND subject=?", (provider, subject)).fetchone()
    if link:
        return people.session_token(db, link["user"])
    if not people.profile(db, user)["account"]:
        handle = "member-" + secrets.token_hex(6)
        db.execute("INSERT INTO accounts(user,handle) VALUES (?,?)", (user, handle))
    db.execute("INSERT INTO connected_accounts VALUES (?,?,?)", (provider, subject, user))
    return people.session_token(db, user)


def passkey(db, user, action, data, origin):
    import webauthn
    from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
    from webauthn.helpers.exceptions import WebAuthnException
    from webauthn.helpers.structs import AuthenticatorSelectionCriteria, ResidentKeyRequirement, UserVerificationRequirement

    rp_id = urlsplit(origin).hostname
    if action == "enroll":
        account = people.profile(db, user)
        if not account["account"]:
            raise ApiError(403, "Create an account before adding a passkey.")
        registration = webauthn.generate_registration_options(
            rp_id=rp_id, rp_name="Learn Create Play Chat", user_name=account["handle"],
            user_id=bytes.fromhex(user), user_display_name=account["name"],
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.REQUIRED),
        )
        state = reserve(db, user, "enroll", bytes_to_base64url(registration.challenge))
        return {"state": state, "options": json.loads(webauthn.options_to_json(registration))}, None
    if action == "begin":
        authentication = webauthn.generate_authentication_options(
            rp_id=rp_id, user_verification=UserVerificationRequirement.REQUIRED)
        state = reserve(db, user, "authenticate", bytes_to_base64url(authentication.challenge))
        return {"state": state, "options": json.loads(webauthn.options_to_json(authentication))}, None
    operation = "enroll" if action == "save" else "authenticate"
    challenge = base64url_to_bytes(read_challenge(db, user, operation, text(data, "state", 80)))
    credential = data.get("credential")
    if not isinstance(credential, dict) or not isinstance(credential.get("id"), str):
        raise ApiError(400, "Choose a valid passkey.")
    try:
        if operation == "enroll":
            result = webauthn.verify_registration_response(
                credential=credential, expected_challenge=challenge, expected_rp_id=rp_id,
                expected_origin=origin, require_user_verification=True)
            db.execute("INSERT INTO passkeys VALUES (?,?,?,?)",
                       (bytes_to_base64url(result.credential_id), user,
                        bytes_to_base64url(result.credential_public_key), result.sign_count))
            return options(db, user), None
        key = db.execute("SELECT * FROM passkeys WHERE id=?", (credential["id"],)).fetchone()
        if not key:
            raise ApiError(401, "This passkey is not connected to an account.")
        result = webauthn.verify_authentication_response(
            credential=credential, expected_challenge=challenge, expected_rp_id=rp_id,
            expected_origin=origin, credential_public_key=base64url_to_bytes(key["public_key"]),
            credential_current_sign_count=key["sign_count"], require_user_verification=True)
        db.execute("UPDATE passkeys SET sign_count=? WHERE id=?", (result.new_sign_count, key["id"]))
        return people.profile(db, key["user"]), people.session_token(db, key["user"])
    except WebAuthnException as error:
        raise ApiError(401, "The passkey could not be verified.") from error


def verification_service():
    service = os.getenv("LCPC_VERIFY_SERVICE_ID", "")
    account = os.getenv("LCPC_VERIFY_ACCOUNT_ID", "")
    token = os.getenv("LCPC_VERIFY_AUTH_TOKEN", "")
    if service.startswith("VA") and service.isalnum() and account.startswith("AC") and account.isalnum() and token:
        return service, account, token
    return None


def verify_contact(account, kind, code=None):
    from base64 import b64encode

    config = verification_service()
    if not config:
        raise ApiError(503, "Contact verification is not configured on this deployment.")
    if kind not in ("email", "phone") or not account.get(kind):
        raise ApiError(400, "Add this contact when you create your account.")
    service, sid, auth = config
    endpoint = "VerificationCheck" if code else "Verifications"
    body = {"To": account[kind], **({"Code": code} if code else {"Channel": "email" if kind == "email" else "sms"})}
    request = Request(
        f"https://verify.twilio.com/v2/Services/{service}/{endpoint}", data=urlencode(body).encode(),
        headers={"Authorization": "Basic " + b64encode(f"{sid}:{auth}".encode()).decode()},
    )
    try:
        with urlopen(request, timeout=7) as result:
            state = json.load(result)["status"]
    except (URLError, KeyError, ValueError) as error:
        raise ApiError(400, "The verification service could not confirm this request.") from error
    if code and state != "approved":
        raise ApiError(400, "That verification code did not match.")
    return account[kind]
