"""Token profile: signing keys (JWT-KEY-002), the JWKS and access token checks (JWT-VERIFY-001/002)."""

from __future__ import annotations

import base64
import json
import random
from datetime import timedelta
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.auth.clock import ManualClock
from app.auth.tokens import (
    MAX_ACCESS_TOKEN_BYTES,
    AccessTokens,
    TokenKeyError,
    TokenKeyRing,
    b64encode,
    bearer_token,
    jwk_thumbprint,
    load_key_ring,
    load_signing_key,
    new_refresh_token,
    new_signing_jwk,
)
from app.config import ConfigError, Tokens, load_env

ALGORITHMS = ("ES256", "EdDSA", "RS256")


def edit(raw: str, change) -> str:
    jwk = json.loads(raw)
    change(jwk)
    return json.dumps(jwk)


def refused(raw: str, algorithm: str, contains: str) -> None:
    with pytest.raises(TokenKeyError) as info:
        load_signing_key(raw, algorithm, "KEY")
    assert contains in str(info.value)


@pytest.mark.parametrize("algorithm", ALGORITHMS)
def test_signing_keys_accept_private_keys(algorithm: str) -> None:
    key = load_signing_key(new_signing_jwk(algorithm), algorithm, "KEY")
    assert key.kid == jwk_thumbprint(key.public) == key.public["kid"]
    assert key.public["alg"] == algorithm and key.public["use"] == "sig"
    # Public members only (JWT-KEY-004).
    assert not {"d", "p", "q", "dp", "dq", "qi", "k"} & set(key.public)


def test_jwk_thumbprint_matches_rfc7638() -> None:
    # The example key of RFC 7638 §3.1 and its published thumbprint.
    n = (
        "0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw"
    )
    assert jwk_thumbprint({"kty": "RSA", "e": "AQAB", "n": n}) == "NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs"


def test_signing_keys_refuse_unusable_keys() -> None:
    with pytest.raises(TokenKeyError, match="SELFAUTH_TOKEN_SIGNING_KEY is required"):
        load_key_ring("ES256", "", "")
    for raw in ("not json", "[1,2]", "{}", '{"kty":1}', "NaN"):
        refused(raw, "ES256", "not a JSON Web Key")
    refused('{"kty":"EC","crv":"P-256","d":"x"}', "ES256", "can't be parsed")
    refused(edit(new_signing_jwk("ES256"), lambda m: m.pop("d")), "ES256", "not a private key")
    # A private key that doesn't belong to the published coordinates.
    other = json.loads(new_signing_jwk("ES256"))
    refused(edit(new_signing_jwk("ES256"), lambda m: m.update(x=other["x"])), "ES256", "can't be parsed")
    # RSA members that don't belong together.
    rsa_other = json.loads(new_signing_jwk("RS256"))
    refused(edit(new_signing_jwk("RS256"), lambda m: m.update(d=rsa_other["d"])), "RS256", "can't be parsed")

    refused(new_signing_jwk("EdDSA"), "ES256", "P-256")
    refused(new_signing_jwk("ES256"), "EdDSA", "Ed25519")
    refused(new_signing_jwk("ES256"), "RS256", "RSA")
    refused(new_signing_jwk("RS256"), "EdDSA", "Ed25519")


def test_signing_keys_refuse_weak_keys() -> None:
    p384 = ec.generate_private_key(ec.SECP384R1()).private_numbers()
    raw = json.dumps({
        "kty": "EC", "crv": "P-384", "x": b64encode(p384.public_numbers.x.to_bytes(48, "big")),
        "y": b64encode(p384.public_numbers.y.to_bytes(48, "big")), "d": b64encode(p384.private_value.to_bytes(48, "big")),
    })
    refused(raw, "ES256", "P-256")
    # A fixed, deliberately weak test key: only here to prove it is refused.
    weak = (Path(__file__).parent / "testdata" / "rsa-1024.jwk.json").read_text()
    refused(weak, "RS256", "2048 bits")


def test_key_ring_refuses_an_unusable_previous_key() -> None:
    with pytest.raises(TokenKeyError, match="SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS"):
        load_key_ring("ES256", new_signing_jwk("ES256"), new_signing_jwk("EdDSA"))


def test_keys_come_from_the_environment_only() -> None:
    current = new_signing_jwk("ES256")
    env = load_env({"SELFAUTH_APP_BASE_URL": "https://app.example.test", "SELFAUTH_TOKEN_SIGNING_KEY": current}.get)
    assert env.token_signing_key == current and env.token_signing_key_previous == ""


def test_the_configuration_has_nowhere_to_put_a_key(tmp_path: Path) -> None:
    from tests.conftest import DEFAULT

    from app.config import Config

    data = json.loads(DEFAULT.read_text())
    data["authentication"]["tokens"] = {"enabled": True, "issuer": "https://api.example.test", "audience": "example", "signingKey": "x"}
    with pytest.raises(ConfigError, match="unknown field authentication.tokens.signingKey"):
        Config.parse(json.dumps(data))


def test_token_config_defaults() -> None:
    from tests.conftest import DEFAULT

    from app.config import Config

    data = json.loads(DEFAULT.read_text())
    data["authentication"]["tokens"] = {"enabled": True, "issuer": "https://api.example.test", "audience": "example"}
    config = Config.parse(json.dumps(data))
    tokens = config.authentication.tokens
    assert tokens is not None and config.tokens_enabled
    assert (tokens.algorithm, tokens.access_token_ttl_seconds, tokens.clock_skew_seconds) == ("ES256", 300, 30)
    assert tokens.allowed_browser_origins == [] and not tokens.claims.email and not tokens.claims.roles
    rule = config.authentication.rate_limit.token_refresh_rule()
    assert (rule.limit, rule.window_seconds) == (60, 60)


def setup(algorithm: str = "ES256") -> tuple[AccessTokens, ManualClock]:
    key = load_signing_key(new_signing_jwk(algorithm), algorithm, "KEY")
    clock = ManualClock()
    tokens = AccessTokens(
        TokenKeyRing(key),
        Tokens(enabled=True, algorithm=algorithm, issuer="https://api.example.test", audience="example"),
        clock,
    )
    return tokens, clock


def decode(segment: str) -> dict:
    return json.loads(base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4)))


@pytest.mark.parametrize("algorithm", ALGORITHMS)
def test_access_tokens_round_trip(algorithm: str) -> None:
    tokens, clock = setup(algorithm)
    token = tokens.issue("user-1", "session-1")
    claims = tokens.verify(token)
    assert claims is not None and claims.sub == "user-1" and claims.sid == "session-1"
    assert claims.exp - claims.iat == 300
    assert decode(token.split(".")[0]) == {"alg": algorithm, "kid": tokens.keys.current.kid, "typ": "at+jwt"}
    if algorithm == "ES256":
        assert len(base64.urlsafe_b64decode(token.split(".")[2] + "==")) == 64  # P1363, not DER
    # Expiry, with the clock skew allowance.
    clock.advance(timedelta(seconds=329))
    assert tokens.verify(token) is not None
    clock.advance(timedelta(seconds=1))
    assert tokens.verify(token) is None


def test_optional_claims_keep_empty_lists() -> None:
    tokens, _ = setup()
    payload = decode(tokens.issue("u", "s", email="a@example.test", roles=[], permissions=[]).split(".")[1])
    assert payload["email"] == "a@example.test" and payload["roles"] == [] and payload["permissions"] == []
    assert not {"email", "roles", "permissions"} & set(decode(tokens.issue("u", "s").split(".")[1]))


def test_access_tokens_refuse_a_key_for_another_algorithm() -> None:
    key = load_signing_key(new_signing_jwk("EdDSA"), "EdDSA", "KEY")
    with pytest.raises(TokenKeyError, match="JWT-KEY-002"):
        AccessTokens(TokenKeyRing(key), Tokens(algorithm="ES256", issuer="https://a.test", audience="a"), ManualClock())


def test_access_tokens_verify_with_the_previous_key() -> None:
    tokens, _ = setup()
    old = tokens.issue("u", "s")
    following = load_signing_key(new_signing_jwk("ES256"), "ES256", "KEY")
    tokens.keys.replace(following, tokens.keys.current)
    assert tokens.verify(old) is not None
    assert len(tokens.keys.jwks()["keys"]) == 2
    tokens.keys.replace(following, None)
    assert tokens.verify(old) is None


def test_access_tokens_refuse_forgeries() -> None:
    tokens, _ = setup()
    valid = tokens.issue("u", "s")
    header, payload, signature = valid.split(".")
    kid = tokens.keys.current.kid

    def enc(value) -> str:
        return b64encode(json.dumps(value).encode())

    def claims(**changes) -> str:
        return enc({**decode(payload), **changes})

    forgeries = {
        "alg none": enc({"alg": "none", "kid": kid, "typ": "at+jwt"}) + "." + payload + ".",
        "alg HS256": enc({"alg": "HS256", "kid": kid, "typ": "at+jwt"}) + "." + payload + "." + signature,
        "embedded jwk": enc({"alg": "ES256", "kid": kid, "typ": "at+jwt", "jwk": {}}) + "." + payload + "." + signature,
        "wrong typ": enc({"alg": "ES256", "kid": kid, "typ": "JWT"}) + "." + payload + "." + signature,
        "unknown kid": enc({"alg": "ES256", "kid": "other", "typ": "at+jwt"}) + "." + payload + "." + signature,
        "two parts": header + "." + payload,
        "too large": valid + "A" * MAX_ACCESS_TOKEN_BYTES,
        "padded": valid + "=",
    }
    for name, token in forgeries.items():
        assert tokens.verify(token) is None, name

    # Claims signed with the real key but wrong: each check still applies.
    key = tokens.keys.current
    for change in (
        {"iss": "https://other.test"}, {"aud": "other"}, {"aud": ["other"]}, {"exp": True}, {"iat": "0"},
        {"sub": ""}, {"sid": 1}, {"jti": None},
    ):
        token = _resign(key, header, claims(**change))
        assert tokens.verify(token) is None, change
    assert tokens.verify(_resign(key, header, claims(aud=["other", "example"]))) is not None


def _resign(key, header: str, payload: str) -> str:
    from app.auth.tokens import _sign

    signing_input = header + "." + payload
    return signing_input + "." + b64encode(_sign(key, signing_input.encode()))


def test_access_tokens_never_verify_after_a_random_edit() -> None:
    tokens, _ = setup()
    valid = tokens.issue("u", "s")
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_."
    rng = random.Random(7)
    for _ in range(2000):
        pos = rng.randrange(len(valid))
        char = rng.choice(alphabet)
        if valid[pos] == char:
            continue
        edited = valid[:pos] + char + valid[pos + 1:]
        if tokens.verify(edited) is not None:
            # A change in the unused low bits of the last base64url character decodes to the same
            # bytes; anything else must fail.
            assert _decoded_equal(valid, edited), f"edit at {pos} to {char!r} verified"


def _decoded_equal(a: str, b: str) -> bool:
    pa, pb = a.split("."), b.split(".")
    if len(pa) != len(pb):
        return False
    try:
        return all(
            base64.urlsafe_b64decode(x + "=" * (-len(x) % 4)) == base64.urlsafe_b64decode(y + "=" * (-len(y) % 4))
            for x, y in zip(pa, pb)
        )
    except ValueError:
        return False


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        (None, None),
        ("Bearer abc.def", "abc.def"),
        ("bearer   abc ", "abc"),
        ("Basic abc", ""),
        ("Bearer", ""),
        ("Bearer a b", ""),
    ],
)
def test_bearer_token(header: str | None, expected: str | None) -> None:
    assert bearer_token(header) == expected


def test_refresh_tokens_have_the_prefix_and_256_bits() -> None:
    value = new_refresh_token()
    assert value.startswith("sart_") and len(base64.urlsafe_b64decode(value[5:] + "=")) == 32
