"""The Flask binding of the token profile: startup key checks, CORS for allowed origins without
credentials, no CSRF check for bearer requests, WWW-Authenticate on a bad token, cookies left alone."""

from __future__ import annotations

import json

import pytest

from app import routes
from app.auth.authz import role_definitions
from app.auth.mailer import MemoryMailer
from app.auth.tokens import TokenKeyError, new_signing_jwk
from app.config import Config, Env, Tokens
from app.factory import build_auth, create_app
from app.store import DB
from app.store.memory import MemoryStore
from tests.conftest import Harness, make_config

PASSWORD = "correct horse battery staple"
CREDENTIALS = {"email": "maya@example.com", "password": PASSWORD}
SPA = "https://spa.example.test"


def token_config() -> Config:
    def edit(config: Config) -> None:
        config.authentication.tokens = Tokens(
            enabled=True, issuer="https://auth.example.test", audience="api", allowed_browser_origins=[SPA],
        )

    return make_config(edit)


def build(config: Config, key: str):
    env = Env(app_env="test", app_base_url="https://app.example.test", token_signing_key=key)
    store = MemoryStore()
    store.sync_roles(role_definitions(config))
    auth = build_auth(config, env, store, MemoryMailer())
    return create_app(config, auth, mount=lambda a, au: routes.register(a, au, DB())).test_client()


@pytest.mark.parametrize("key", ["", new_signing_jwk("EdDSA"), "{"], ids=["missing", "another algorithm", "not a key"])
def test_the_profile_refuses_to_start_without_a_usable_key(key: str) -> None:
    """JWT-KEY-002."""
    with pytest.raises(TokenKeyError) as info:
        build(token_config(), key)
    if key:
        assert key not in str(info.value)  # the error never repeats the key


def test_with_the_profile_off_the_token_routes_do_not_exist(harness: Harness) -> None:
    """JWT-SCOPE-001: no key needed, and the Authorization header is ignored."""
    assert harness.post("/auth/token", CREDENTIALS).status_code == 404
    assert harness.client.get("/auth/.well-known/jwks.json").status_code == 404
    harness.post("/auth/register", CREDENTIALS)
    assert harness.client.get("/auth/me", headers={"Authorization": "Bearer nope"}).status_code == 200


def test_the_token_profile_binding() -> None:
    client = build(token_config(), new_signing_jwk("ES256"))
    browser = {"X-SelfAuth-CSRF": "1"}

    def post(path: str, body: dict, headers: dict[str, str]):
        return client.post(path, data=json.dumps(body), content_type="application/json", headers=headers)

    assert post("/auth/register", CREDENTIALS, browser).status_code == 201
    client.delete_cookie("dev_session")
    client.delete_cookie("__Host-session")

    pre = client.options("/auth/me", headers={"Origin": SPA, "Access-Control-Request-Method": "GET"})
    assert pre.headers.get("Access-Control-Allow-Origin") == SPA
    assert "Access-Control-Allow-Credentials" not in pre.headers
    assert pre.headers.get("Access-Control-Allow-Headers") == "Content-Type, Authorization"

    refused = post("/auth/token", CREDENTIALS, {"Origin": "https://evil.example"})
    assert refused.status_code == 403 and refused.get_json()["error"]["code"] == "CSRF_FAILED"
    assert post("/auth/token", CREDENTIALS, {"Sec-Fetch-Site": "same-origin"}).status_code == 403

    login = post("/auth/token", CREDENTIALS, {"Origin": SPA})
    assert login.status_code == 200 and "Set-Cookie" not in login.headers
    pair = login.get_json()
    assert pair["tokenType"] == "Bearer" and pair["expiresIn"] == 300 and pair["refreshToken"].startswith("sart_")
    assert pair["user"]["email"] == "maya@example.com"
    bearer = {"Authorization": "Bearer " + pair["accessToken"]}

    me = client.get("/auth/me", headers=bearer)
    assert me.status_code == 200 and "csrfToken" not in me.get_json()
    sessions = client.get("/auth/sessions", headers=bearer).get_json()["sessions"]
    assert sorted(s["kind"] for s in sessions) == ["cookie", "token"]  # registration signed in too

    # Refresh rotates the refresh token; presenting the old one again is reuse (JWT-REFRESH-004).
    refreshed = post("/auth/token/refresh", {"refreshToken": pair["refreshToken"]}, {})
    assert refreshed.status_code == 200
    reused = post("/auth/token/refresh", {"refreshToken": pair["refreshToken"]}, {})
    assert reused.status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer " + refreshed.get_json()["accessToken"]}).status_code == 401

    # A new session: no CSRF header, no Origin. A bearer token is not an ambient credential (JWT-CSRF-001).
    pair = post("/auth/token", CREDENTIALS, {}).get_json()
    bearer = {"Authorization": "Bearer " + pair["accessToken"]}
    changed = post("/auth/password/change", {"currentPassword": PASSWORD, "newPassword": PASSWORD + "!"}, bearer)
    assert changed.status_code == 200 and changed.get_json()["status"] == "changed" and "Set-Cookie" not in changed.headers
    bearer = {"Authorization": "Bearer " + changed.get_json()["accessToken"]}
    logout_all = post("/auth/logout-all", {}, bearer)
    assert logout_all.status_code == 204 and "Set-Cookie" not in logout_all.headers

    bad = client.get("/auth/me", headers=bearer)
    assert bad.status_code == 401 and bad.headers.get("WWW-Authenticate") == 'Bearer error="invalid_token"'
    # The password change used up the refresh token it replaced.
    assert post("/auth/token/refresh", {"refreshToken": pair["refreshToken"]}, {}).status_code == 401

    # With the profile on, an Authorization header decides even when a cookie is also sent.
    assert post("/auth/login", {**CREDENTIALS, "password": PASSWORD + "!"}, browser).status_code == 200
    assert client.get("/auth/me").status_code == 200
    assert client.get("/auth/me", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401

    jwks = client.get("/auth/.well-known/jwks.json")
    assert jwks.status_code == 200 and jwks.headers.get("Cache-Control") == "public, max-age=300"
    assert [set(k) for k in jwks.get_json()["keys"]] == [{"kty", "crv", "x", "y", "kid", "alg", "use"}]
