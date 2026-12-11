"""Token profile (specs/TOKEN_PROFILE.md): signing keys, JWT access tokens and refresh token values.

The signatures come from `cryptography`; the JWT rules are written out here so the checks run in
the same order as the TypeScript and Go cores. The algorithm always comes from the key, never from
a token's header (JWT-VERIFY-001).
"""

from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import secrets
import threading
from dataclasses import dataclass, field
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature, encode_dss_signature

from ..config import TokenClaims, Tokens
from .clock import Clock, millis
from .crypto import random_token

# The largest access token the issuer will parse (JWT-VERIFY-001).
MAX_ACCESS_TOKEN_BYTES = 8192
# Starts every refresh token value (JWT-REFRESH-001).
REFRESH_TOKEN_PREFIX = "sart_"
# The JWT `typ` of an access token (RFC 9068).
ACCESS_TOKEN_TYPE = "at+jwt"


class TokenKeyError(Exception):
    """A signing key that can't be used. The application must not start (JWT-KEY-002)."""


def b64encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


_BASE64URL = re.compile(r"^[A-Za-z0-9_-]+$")


def b64decode(value: str) -> bytes | None:
    """Unpadded base64url, or None. A length of 4n+1 can't be base64."""
    if not _BASE64URL.match(value) or len(value) % 4 == 1:
        return None
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def jwk_thumbprint(public: dict[str, str]) -> str:
    """The RFC 7638 thumbprint (SHA-256, base64url) of a public JWK: the `kid` of a key (JWT-AT-002)."""
    kty = public.get("kty")
    members = {"EC": ("crv", "kty", "x", "y"), "OKP": ("crv", "kty", "x"), "RSA": ("e", "kty", "n")}.get(kty or "")
    if members is None:
        raise TokenKeyError(f"unsupported key type '{kty}'")
    canonical = json.dumps({m: public[m] for m in members}, separators=(",", ":"), ensure_ascii=False)
    return b64encode(hashlib.sha256(canonical.encode("utf-8")).digest())


def _int_bytes(value: int, size: int | None = None) -> bytes:
    return value.to_bytes(size if size is not None else max(1, (value.bit_length() + 7) // 8), "big")


@dataclass
class SigningKey:
    """A loaded private key and what is published about it."""

    kid: str
    algorithm: str
    private: Any
    public: dict[str, str]
    # The private key as given, for tests and conformance drivers.
    jwk: dict[str, Any] = field(default_factory=dict)


def _wrong_type(algorithm: str, name: str) -> TokenKeyError:
    expected = {"ES256": "an EC key on curve P-256", "EdDSA": "an Ed25519 key"}.get(algorithm, "an RSA key of at least 2048 bits")
    return TokenKeyError(f"{name} must be {expected} for {algorithm} (JWT-KEY-002)")


_CURVES = {"P-256": (ec.SECP256R1, 32), "P-384": (ec.SECP384R1, 48), "P-521": (ec.SECP521R1, 66)}


def load_signing_key(raw: str, algorithm: str, name: str) -> SigningKey:
    """Parses and checks a private JWK for `algorithm` (JWT-KEY-002): it must parse, be private,
    match the algorithm, and be at least P-256, Ed25519 or 2048-bit RSA. `name` is the environment
    variable, for the error message."""
    try:
        jwk = json.loads(raw, parse_constant=_reject)
    except ValueError:
        jwk = None
    if not isinstance(jwk, dict) or not isinstance(jwk.get("kty"), str):
        raise TokenKeyError(f"{name} is not a JSON Web Key (JWT-KEY-002)")
    if not isinstance(jwk.get("d"), str):
        raise TokenKeyError(f"{name} is not a private key (JWT-KEY-002)")
    unparsable = TokenKeyError(f"{name} can't be parsed as a private key (JWT-KEY-002)")

    def member(key: str) -> bytes:
        value = jwk.get(key)
        decoded = b64decode(value) if isinstance(value, str) else None
        if not decoded:
            raise unparsable
        return decoded

    kty = jwk["kty"]
    if kty == "EC":
        crv = jwk.get("crv")
        if crv not in _CURVES:
            raise unparsable
        curve, size = _CURVES[crv]
        d, x, y = member("d"), member("x"), member("y")
        if len(d) != size:
            raise unparsable
        try:
            private = ec.derive_private_key(int.from_bytes(d, "big"), curve())
        except ValueError:
            raise unparsable from None
        numbers = private.public_key().public_numbers()
        if numbers.x != int.from_bytes(x, "big") or numbers.y != int.from_bytes(y, "big"):
            raise unparsable  # x and y must belong to d
        if algorithm != "ES256" or crv != "P-256":
            raise _wrong_type(algorithm, name)  # the ES256 message names P-256
        public = {"kty": "EC", "crv": crv, "x": b64encode(_int_bytes(numbers.x, size)), "y": b64encode(_int_bytes(numbers.y, size))}
    elif kty == "OKP":
        crv = jwk.get("crv")
        if crv in ("X25519", "Ed448", "X448"):
            # A valid key of another kind: report the mismatch, as for other key types.
            raise _wrong_type(algorithm, name)
        if crv != "Ed25519":
            raise unparsable
        d, x = member("d"), member("x")
        if len(d) != 32:
            raise unparsable
        private = ed25519.Ed25519PrivateKey.from_private_bytes(d)
        derived = private.public_key().public_bytes_raw()
        if derived != x:
            raise unparsable
        if algorithm != "EdDSA":
            raise _wrong_type(algorithm, name)
        public = {"kty": "OKP", "crv": "Ed25519", "x": b64encode(x)}
    elif kty == "RSA":
        n, e, d, p, q = (int.from_bytes(member(m), "big") for m in ("n", "e", "d", "p", "q"))
        if e > 2**31 - 1:
            raise unparsable
        if n.bit_length() < 2048:
            raise _wrong_type(algorithm, name)
        try:
            # The members must belong together: n = p·q and d inverts e (like Go's Validate).
            if p * q != n or p < 2 or q < 2 or (d * e) % math.lcm(p - 1, q - 1) != 1:
                raise ValueError
            numbers = rsa.RSAPrivateNumbers(
                p, q, d, rsa.rsa_crt_dmp1(d, p), rsa.rsa_crt_dmq1(d, q), rsa.rsa_crt_iqmp(p, q), rsa.RSAPublicNumbers(e, n),
            )
            private = numbers.private_key()
        except (ValueError, TypeError):
            raise unparsable from None
        if algorithm != "RS256":
            raise _wrong_type(algorithm, name)
        public = {"kty": "RSA", "n": b64encode(_int_bytes(n)), "e": b64encode(_int_bytes(e))}
    else:
        raise unparsable
    kid = jwk_thumbprint(public)
    public = {**public, "kid": kid, "alg": algorithm, "use": "sig"}
    return SigningKey(kid=kid, algorithm=algorithm, private=private, public=public, jwk=jwk)


def _reject(constant: str) -> Any:
    raise ValueError(f"{constant} is not JSON")


class TokenKeyRing:
    """The current signing key and the optional previous key (JWT-KEY-003)."""

    def __init__(self, current: SigningKey, previous: SigningKey | None = None) -> None:
        self._lock = threading.Lock()
        self._current = current
        self._previous = previous

    def replace(self, current: SigningKey, previous: SigningKey | None) -> None:
        """Installs new keys without a restart (tests and conformance drivers)."""
        with self._lock:
            self._current, self._previous = current, previous

    @property
    def current(self) -> SigningKey:
        with self._lock:
            return self._current

    @property
    def previous(self) -> SigningKey | None:
        with self._lock:
            return self._previous

    def find(self, kid: Any) -> SigningKey | None:
        """The key with this kid, if it is the current or the previous key."""
        if not isinstance(kid, str):
            return None
        with self._lock:
            if kid == self._current.kid:
                return self._current
            if self._previous is not None and kid == self._previous.kid:
                return self._previous
        return None

    def jwks(self) -> dict[str, list[dict[str, str]]]:
        """The key set document (JWT-KEY-004): public members only."""
        with self._lock:
            keys = [dict(self._current.public)]
            if self._previous is not None and self._previous.kid != self._current.kid:
                keys.append(dict(self._previous.public))
        return {"keys": keys}


def load_key_ring(algorithm: str, current: str, previous: str) -> TokenKeyRing:
    """Builds the key ring from the two environment values (JWT-KEY-001/002/003). It fails when
    the current key is missing or unusable, so the application refuses to start."""
    if not current:
        raise TokenKeyError("SELFAUTH_TOKEN_SIGNING_KEY is required when authentication.tokens.enabled is true (JWT-KEY-002)")
    cur = load_signing_key(current, algorithm, "SELFAUTH_TOKEN_SIGNING_KEY")
    prev = load_signing_key(previous, algorithm, "SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS") if previous else None
    return TokenKeyRing(cur, prev)


@dataclass
class AccessTokenClaims:
    """The claims of a verified access token (JWT-AT-001)."""

    iss: str
    aud: str
    sub: str
    sid: str
    iat: int
    exp: int
    jti: str
    email: str | None = None


def _sign(key: SigningKey, data: bytes) -> bytes:
    if key.algorithm == "EdDSA":
        return key.private.sign(data)
    if key.algorithm == "ES256":
        r, s = decode_dss_signature(key.private.sign(data, ec.ECDSA(hashes.SHA256())))
        return _int_bytes(r, 32) + _int_bytes(s, 32)  # IEEE P1363: r || s (RFC 7518 §3.4)
    return key.private.sign(data, padding.PKCS1v15(), hashes.SHA256())


def _verify_signature(key: SigningKey, data: bytes, signature: bytes) -> bool:
    public = key.private.public_key()
    try:
        if key.algorithm == "EdDSA":
            public.verify(signature, data)
        elif key.algorithm == "ES256":
            if len(signature) != 64:
                return False
            der = encode_dss_signature(int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big"))
            public.verify(der, data, ec.ECDSA(hashes.SHA256()))
        else:
            public.verify(signature, data, padding.PKCS1v15(), hashes.SHA256())
    except (InvalidSignature, ValueError):
        return False
    return True


def _parse_segment(segment: str) -> dict[str, Any] | None:
    raw = b64decode(segment)
    if raw is None:
        return None
    try:
        value = json.loads(raw.decode("utf-8"), parse_constant=_reject)
    except (ValueError, UnicodeDecodeError):
        return None
    return value if isinstance(value, dict) else None


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        number = float(value)
    except OverflowError:
        return None
    return number if math.isfinite(number) else None


def _audience_matches(aud: Any, audience: str) -> bool:
    if isinstance(aud, str):
        return aud == audience
    if isinstance(aud, list):
        return any(isinstance(item, str) and item == audience for item in aud)
    return False


class AccessTokens:
    """Issues and verifies access tokens (TOKEN_PROFILE §4, §5.1)."""

    def __init__(self, keys: TokenKeyRing, config: Tokens, clock: Clock) -> None:
        if not config.issuer or not config.audience:
            raise TokenKeyError("authentication.tokens.issuer and audience are required (JWT-AT-003)")
        if keys.current.algorithm != config.algorithm:
            raise TokenKeyError(
                f"the signing key is for {keys.current.algorithm}, but authentication.tokens.algorithm "
                f"is {config.algorithm} (JWT-KEY-002)"
            )
        self.keys = keys
        self._config = config
        self._clock = clock

    @property
    def ttl_seconds(self) -> int:
        return self._config.access_token_ttl_seconds

    @property
    def claims(self) -> TokenClaims:
        return self._config.claims

    def issue(
        self, sub: str, sid: str, email: str | None = None,
        roles: list[str] | None = None, permissions: list[str] | None = None,
    ) -> str:
        """Signs a new access token with the current key (JWT-AT-001…004, JWT-KEY-003). An empty
        roles or permissions list is still a claim (a user without roles); None leaves it out."""
        key = self.keys.current
        iat = millis(self._clock.now()) // 1000
        payload: dict[str, Any] = {
            "iss": self._config.issuer, "aud": self._config.audience, "sub": sub, "sid": sid,
            "iat": iat, "exp": iat + self._config.access_token_ttl_seconds, "jti": b64encode(secrets.token_bytes(16)),
        }
        if email is not None:
            payload["email"] = email
        if roles is not None:
            payload["roles"] = list(roles)
        if permissions is not None:
            payload["permissions"] = list(permissions)
        header = {"alg": key.algorithm, "kid": key.kid, "typ": ACCESS_TOKEN_TYPE}
        signing_input = _segment(header) + "." + _segment(payload)
        return signing_input + "." + b64encode(_sign(key, signing_input.encode("ascii")))

    def verify(self, token: str) -> AccessTokenClaims | None:
        """Checks an access token in the order of JWT-VERIFY-001 and stops at the first failure.
        It returns the claims, or None for every kind of failure. The caller still checks the
        session (JWT-VERIFY-003)."""
        if len(token.encode("utf-8")) > MAX_ACCESS_TOKEN_BYTES:
            return None
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header, payload = _parse_segment(parts[0]), _parse_segment(parts[1])
        signature = b64decode(parts[2])
        if header is None or payload is None or signature is None:
            return None
        # No embedded or remote keys, no `crit`, nothing but alg, kid and typ (JWT-VERIFY-002).
        if any(member not in ("alg", "kid", "typ") for member in header):
            return None
        if header.get("typ") != ACCESS_TOKEN_TYPE:
            return None
        key = self.keys.find(header.get("kid"))
        if key is None:
            return None
        # The key decides the algorithm; `none` and HS* never match (JWT-VERIFY-001/002).
        if header.get("alg") != key.algorithm:
            return None
        if not _verify_signature(key, (parts[0] + "." + parts[1]).encode("ascii"), signature):
            return None

        c = self._config
        if payload.get("iss") != c.issuer or not _audience_matches(payload.get("aud"), c.audience):
            return None
        exp, iat = _number(payload.get("exp")), _number(payload.get("iat"))
        if exp is None or iat is None:
            return None
        now = millis(self._clock.now()) / 1000
        skew = c.clock_skew_seconds
        if now >= exp + skew or iat > now + skew:
            return None
        text: dict[str, str] = {}
        for claim in ("sub", "sid", "jti"):
            value = payload.get(claim)
            if not isinstance(value, str) or not value:
                return None
            text[claim] = value
        email = payload.get("email")
        return AccessTokenClaims(
            iss=c.issuer, aud=c.audience, sub=text["sub"], sid=text["sid"], jti=text["jti"],
            iat=int(iat), exp=int(exp), email=email if isinstance(email, str) else None,
        )


def _segment(value: dict[str, Any]) -> str:
    return b64encode(json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))


def new_refresh_token() -> str:
    """A new refresh token value: `sart_` plus 256 random bits (JWT-REFRESH-001)."""
    return REFRESH_TOKEN_PREFIX + random_token()


_BEARER = re.compile(r"^Bearer +([A-Za-z0-9._~+/-]+=*) *$", re.IGNORECASE)


def bearer_token(header: str | None) -> str | None:
    """Reads `Authorization: Bearer <token>` (RFC 6750 §2.1). None without the header; any other
    scheme or a malformed value gives "", which then fails verification."""
    if header is None:
        return None
    match = _BEARER.match(header)
    return match.group(1) if match else ""


def new_signing_jwk(algorithm: str) -> str:
    """Generates a private JWK for `algorithm` (P-256, Ed25519 or 2048-bit RSA), as JSON. The
    server never generates its own key; this is for tests and the conformance harness."""
    if algorithm == "ES256":
        private = ec.generate_private_key(ec.SECP256R1())
        numbers = private.private_numbers()
        jwk = {
            "kty": "EC", "crv": "P-256",
            "x": b64encode(_int_bytes(numbers.public_numbers.x, 32)), "y": b64encode(_int_bytes(numbers.public_numbers.y, 32)),
            "d": b64encode(_int_bytes(numbers.private_value, 32)),
        }
    elif algorithm == "EdDSA":
        private = ed25519.Ed25519PrivateKey.generate()
        jwk = {"kty": "OKP", "crv": "Ed25519", "x": b64encode(private.public_key().public_bytes_raw()), "d": b64encode(private.private_bytes_raw())}
    elif algorithm == "RS256":
        numbers = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_numbers()
        jwk = {
            "kty": "RSA", "n": b64encode(_int_bytes(numbers.public_numbers.n)), "e": b64encode(_int_bytes(numbers.public_numbers.e)),
            "d": b64encode(_int_bytes(numbers.d)), "p": b64encode(_int_bytes(numbers.p)), "q": b64encode(_int_bytes(numbers.q)),
            "dp": b64encode(_int_bytes(numbers.dmp1)), "dq": b64encode(_int_bytes(numbers.dmq1)), "qi": b64encode(_int_bytes(numbers.iqmp)),
        }
    else:
        raise ValueError(f"unknown algorithm {algorithm!r}")
    return json.dumps(jwk)
