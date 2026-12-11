package auth

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"sync"

	"example.com/app/internal/config"
)

// Token profile (specs/TOKEN_PROFILE.md): signing keys, JWT access tokens and refresh token
// values. Only the standard library is used, so the profile adds no dependency. The algorithm
// always comes from the key, never from a token's header (JWT-VERIFY-001).

const (
	// MaxAccessTokenBytes is the largest access token the issuer will parse (JWT-VERIFY-001).
	MaxAccessTokenBytes = 8192
	// RefreshTokenPrefix starts every refresh token value (JWT-REFRESH-001).
	RefreshTokenPrefix = "sart_"
	// AccessTokenType is the JWT `typ` of an access token (RFC 9068).
	AccessTokenType = "at+jwt"
)

// TokenKeyError reports a signing key that can't be used. The application must not start
// (JWT-KEY-002).
type TokenKeyError struct{ Message string }

func (e *TokenKeyError) Error() string { return e.Message }

func keyError(format string, args ...any) error {
	return &TokenKeyError{Message: fmt.Sprintf(format, args...)}
}

// PublicJWK is a published key: public members only (JWT-KEY-004).
type PublicJWK struct {
	Kty string `json:"kty"`
	Crv string `json:"crv,omitempty"`
	X   string `json:"x,omitempty"`
	Y   string `json:"y,omitempty"`
	N   string `json:"n,omitempty"`
	E   string `json:"e,omitempty"`
	Kid string `json:"kid"`
	Alg string `json:"alg"`
	Use string `json:"use"`
}

// SigningKey is a loaded private key and what is published about it.
type SigningKey struct {
	Kid       string
	Algorithm string
	Private   crypto.Signer
	Public    PublicJWK
	// JWK is the private key as given, for tests and conformance drivers.
	JWK map[string]any
}

var b64 = base64.RawURLEncoding

// JWKThumbprint is the RFC 7638 thumbprint (SHA-256, base64url) of a public JWK: the `kid` of a
// key (JWT-AT-002).
func JWKThumbprint(k PublicJWK) (string, error) {
	quote := func(s string) string { b, _ := json.Marshal(s); return string(b) }
	var canonical string
	switch k.Kty {
	case "EC":
		canonical = `{"crv":` + quote(k.Crv) + `,"kty":"EC","x":` + quote(k.X) + `,"y":` + quote(k.Y) + `}`
	case "OKP":
		canonical = `{"crv":` + quote(k.Crv) + `,"kty":"OKP","x":` + quote(k.X) + `}`
	case "RSA":
		canonical = `{"e":` + quote(k.E) + `,"kty":"RSA","n":` + quote(k.N) + `}`
	default:
		return "", keyError("unsupported key type '%s'", k.Kty)
	}
	sum := sha256.Sum256([]byte(canonical))
	return b64.EncodeToString(sum[:]), nil
}

// fixed is a big integer as exactly size big-endian bytes, base64url (EC coordinates).
func fixed(n *big.Int, size int) string { return b64.EncodeToString(n.FillBytes(make([]byte, size))) }

// LoadSigningKey parses and checks a private JWK for algorithm (JWT-KEY-002): it must parse, be
// private, match the algorithm, and be at least P-256, Ed25519 or 2048-bit RSA. name is the
// environment variable, for the error message.
func LoadSigningKey(raw string, algorithm, name string) (*SigningKey, error) {
	var jwk map[string]any
	dec := json.NewDecoder(strings.NewReader(raw))
	if err := dec.Decode(&jwk); err != nil || jwk == nil || dec.More() {
		return nil, keyError("%s is not a JSON Web Key (JWT-KEY-002)", name)
	}
	str := func(member string) (string, bool) { v, ok := jwk[member].(string); return v, ok }
	kty, ok := str("kty")
	if !ok {
		return nil, keyError("%s is not a JSON Web Key (JWT-KEY-002)", name)
	}
	if _, ok := str("d"); !ok {
		return nil, keyError("%s is not a private key (JWT-KEY-002)", name)
	}
	unparsable := keyError("%s can't be parsed as a private key (JWT-KEY-002)", name)
	bytesOf := func(member string) ([]byte, bool) {
		v, ok := str(member)
		if !ok {
			return nil, false
		}
		b, err := b64.DecodeString(v)
		return b, err == nil && len(b) > 0
	}
	mismatch := func(expected string) error {
		return keyError("%s must be %s for %s (JWT-KEY-002)", name, expected, algorithm)
	}

	var signer crypto.Signer
	var public PublicJWK
	switch kty {
	case "EC":
		crv, _ := str("crv")
		curves := map[string]elliptic.Curve{"P-256": elliptic.P256(), "P-384": elliptic.P384(), "P-521": elliptic.P521()}
		curve, known := curves[crv]
		d, okD := bytesOf("d")
		x, okX := bytesOf("x")
		y, okY := bytesOf("y")
		if !known || !okD || !okX || !okY {
			return nil, unparsable
		}
		size := (curve.Params().BitSize + 7) / 8
		key, err := ecdsa.ParseRawPrivateKey(curve, d)
		if err != nil || len(d) != size {
			return nil, unparsable
		}
		pub, err := key.PublicKey.Bytes() // 0x04 || X || Y
		if err != nil || !bytes.Equal(pub[1:1+size], leftPad(x, size)) || !bytes.Equal(pub[1+size:], leftPad(y, size)) {
			return nil, unparsable // x and y must belong to d
		}
		if algorithm != "ES256" {
			return nil, wrongType(algorithm, mismatch)
		}
		if crv != "P-256" {
			return nil, mismatch("an EC key on curve P-256")
		}
		signer = key
		public = PublicJWK{Kty: "EC", Crv: crv, X: b64.EncodeToString(pub[1 : 1+size]), Y: b64.EncodeToString(pub[1+size:])}
	case "OKP":
		crv, _ := str("crv")
		d, okD := bytesOf("d")
		x, okX := bytesOf("x")
		if crv != "Ed25519" || !okD || !okX || len(d) != ed25519.SeedSize {
			if crv == "X25519" || crv == "Ed448" || crv == "X448" {
				// A valid key of another kind: report the mismatch, as for other key types.
				if algorithm == "EdDSA" {
					return nil, mismatch("an Ed25519 key")
				}
				return nil, wrongType(algorithm, mismatch)
			}
			return nil, unparsable
		}
		key := ed25519.NewKeyFromSeed(d)
		if !bytes.Equal(key.Public().(ed25519.PublicKey), x) {
			return nil, unparsable
		}
		if algorithm != "EdDSA" {
			return nil, wrongType(algorithm, mismatch)
		}
		signer = key
		public = PublicJWK{Kty: "OKP", Crv: "Ed25519", X: b64.EncodeToString(x)}
	case "RSA":
		members := map[string]*big.Int{}
		for _, m := range []string{"n", "e", "d", "p", "q"} {
			b, ok := bytesOf(m)
			if !ok {
				return nil, unparsable
			}
			members[m] = new(big.Int).SetBytes(b)
		}
		if !members["e"].IsInt64() || members["e"].Int64() > 1<<31-1 {
			return nil, unparsable
		}
		key := &rsa.PrivateKey{
			PublicKey: rsa.PublicKey{N: members["n"], E: int(members["e"].Int64())},
			D:         members["d"],
			Primes:    []*big.Int{members["p"], members["q"]},
		}
		if key.N.BitLen() < 2048 {
			if algorithm != "RS256" {
				return nil, wrongType(algorithm, mismatch)
			}
			return nil, mismatch("an RSA key of at least 2048 bits")
		}
		if err := key.Validate(); err != nil {
			return nil, unparsable
		}
		key.Precompute()
		if algorithm != "RS256" {
			return nil, wrongType(algorithm, mismatch)
		}
		signer = key
		public = PublicJWK{Kty: "RSA", N: b64.EncodeToString(key.N.Bytes()), E: b64.EncodeToString(big.NewInt(int64(key.E)).Bytes())}
	default:
		return nil, unparsable
	}
	kid, err := JWKThumbprint(public)
	if err != nil {
		return nil, err
	}
	public.Kid, public.Alg, public.Use = kid, algorithm, "sig"
	return &SigningKey{Kid: kid, Algorithm: algorithm, Private: signer, Public: public, JWK: jwk}, nil
}

// wrongType is the error for a key of another type than the algorithm needs.
func wrongType(algorithm string, mismatch func(string) error) error {
	switch algorithm {
	case "ES256":
		return mismatch("an EC key on curve P-256")
	case "EdDSA":
		return mismatch("an Ed25519 key")
	default:
		return mismatch("an RSA key of at least 2048 bits")
	}
}

func leftPad(b []byte, size int) []byte {
	if len(b) >= size {
		return b
	}
	return append(make([]byte, size-len(b)), b...)
}

// TokenKeyRing is the current signing key and the optional previous key (JWT-KEY-003).
type TokenKeyRing struct {
	mu       sync.RWMutex
	current  *SigningKey
	previous *SigningKey
}

func NewTokenKeyRing(current, previous *SigningKey) *TokenKeyRing {
	return &TokenKeyRing{current: current, previous: previous}
}

// Replace installs new keys without a restart (tests and conformance drivers).
func (r *TokenKeyRing) Replace(current, previous *SigningKey) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.current, r.previous = current, previous
}

func (r *TokenKeyRing) Current() *SigningKey {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.current
}

func (r *TokenKeyRing) Previous() *SigningKey {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.previous
}

// Find returns the key with this kid, if it is the current or the previous key.
func (r *TokenKeyRing) Find(kid any) *SigningKey {
	id, ok := kid.(string)
	if !ok {
		return nil
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	if id == r.current.Kid {
		return r.current
	}
	if r.previous != nil && id == r.previous.Kid {
		return r.previous
	}
	return nil
}

// JWKS is the key set document (JWT-KEY-004).
type JWKS struct {
	Keys []PublicJWK `json:"keys"`
}

func (r *TokenKeyRing) JWKS() JWKS {
	r.mu.RLock()
	defer r.mu.RUnlock()
	keys := []PublicJWK{r.current.Public}
	if r.previous != nil && r.previous.Kid != r.current.Kid {
		keys = append(keys, r.previous.Public)
	}
	return JWKS{Keys: keys}
}

// LoadKeyRing builds the key ring from the two environment values (JWT-KEY-001/002/003). It fails
// when the current key is missing or unusable, so the application refuses to start.
func LoadKeyRing(algorithm, current, previous string) (*TokenKeyRing, error) {
	if current == "" {
		return nil, keyError("SELFAUTH_TOKEN_SIGNING_KEY is required when authentication.tokens.enabled is true (JWT-KEY-002)")
	}
	cur, err := LoadSigningKey(current, algorithm, "SELFAUTH_TOKEN_SIGNING_KEY")
	if err != nil {
		return nil, err
	}
	var prev *SigningKey
	if previous != "" {
		if prev, err = LoadSigningKey(previous, algorithm, "SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS"); err != nil {
			return nil, err
		}
	}
	return NewTokenKeyRing(cur, prev), nil
}

// AccessTokenClaims are the claims of a verified access token (JWT-AT-001).
type AccessTokenClaims struct {
	Iss         string   `json:"iss"`
	Aud         string   `json:"aud"`
	Sub         string   `json:"sub"`
	Sid         string   `json:"sid"`
	Iat         int64    `json:"iat"`
	Exp         int64    `json:"exp"`
	Jti         string   `json:"jti"`
	Email       *string  `json:"email,omitempty"`
	Roles       []string `json:"roles,omitempty"`
	Permissions []string `json:"permissions,omitempty"`
}

// AccessTokenFields are what a caller supplies for a new token; nil optional claims are left out.
type AccessTokenFields struct {
	Sub, Sid    string
	Email       *string
	Roles       []string
	Permissions []string
}

var base64url = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

func sign(key *SigningKey, data []byte) ([]byte, error) {
	switch key.Algorithm {
	case "EdDSA":
		return key.Private.Sign(rand.Reader, data, crypto.Hash(0))
	case "ES256":
		digest := sha256.Sum256(data)
		r, s, err := ecdsa.Sign(rand.Reader, key.Private.(*ecdsa.PrivateKey), digest[:])
		if err != nil {
			return nil, err
		}
		out := make([]byte, 64) // IEEE P1363: r || s, 32 bytes each (RFC 7518 §3.4)
		r.FillBytes(out[:32])
		s.FillBytes(out[32:])
		return out, nil
	default:
		digest := sha256.Sum256(data)
		return rsa.SignPKCS1v15(rand.Reader, key.Private.(*rsa.PrivateKey), crypto.SHA256, digest[:])
	}
}

func verifySignature(key *SigningKey, data, signature []byte) bool {
	switch key.Algorithm {
	case "EdDSA":
		return ed25519.Verify(key.Private.Public().(ed25519.PublicKey), data, signature)
	case "ES256":
		if len(signature) != 64 {
			return false
		}
		digest := sha256.Sum256(data)
		pub := key.Private.Public().(*ecdsa.PublicKey)
		return ecdsa.Verify(pub, digest[:], new(big.Int).SetBytes(signature[:32]), new(big.Int).SetBytes(signature[32:]))
	default:
		digest := sha256.Sum256(data)
		return rsa.VerifyPKCS1v15(key.Private.Public().(*rsa.PublicKey), crypto.SHA256, digest[:], signature) == nil
	}
}

func parseSegment(segment string) map[string]any {
	if !base64url.MatchString(segment) {
		return nil
	}
	raw, err := b64.DecodeString(segment)
	if err != nil {
		return nil
	}
	var value map[string]any
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(&value); err != nil || dec.More() {
		return nil
	}
	return value
}

// AccessTokens issues and verifies access tokens (TOKEN_PROFILE §4, §5.1).
type AccessTokens struct {
	Keys  *TokenKeyRing
	cfg   config.Tokens
	clock Clock
}

// NewAccessTokens checks that the keys fit the configuration.
func NewAccessTokens(keys *TokenKeyRing, cfg config.Tokens, clock Clock) (*AccessTokens, error) {
	if cfg.Issuer == "" || cfg.Audience == "" {
		return nil, keyError("authentication.tokens.issuer and audience are required (JWT-AT-003)")
	}
	if alg := keys.Current().Algorithm; alg != cfg.Algorithm {
		return nil, keyError("the signing key is for %s, but authentication.tokens.algorithm is %s (JWT-KEY-002)", alg, cfg.Algorithm)
	}
	return &AccessTokens{Keys: keys, cfg: cfg, clock: clock}, nil
}

func (a *AccessTokens) TTLSeconds() int            { return a.cfg.AccessTokenTTLSeconds }
func (a *AccessTokens) Claims() config.TokenClaims { return a.cfg.Claims }

// Issue signs a new access token with the current key (JWT-AT-001…004, JWT-KEY-003).
func (a *AccessTokens) Issue(f AccessTokenFields) (string, error) {
	key := a.Keys.Current()
	iat := a.clock.Now().Unix()
	jti := make([]byte, 16)
	if _, err := rand.Read(jti); err != nil {
		return "", err
	}
	claims := AccessTokenClaims{
		Iss: a.cfg.Issuer, Aud: a.cfg.Audience, Sub: f.Sub, Sid: f.Sid, Iat: iat,
		Exp: iat + int64(a.cfg.AccessTokenTTLSeconds), Jti: b64.EncodeToString(jti),
		Email: f.Email, Roles: f.Roles, Permissions: f.Permissions,
	}
	// An empty list is still a claim (a user without roles), so it is never left out.
	payload, err := json.Marshal(struct {
		AccessTokenClaims
		Roles       *[]string `json:"roles,omitempty"`
		Permissions *[]string `json:"permissions,omitempty"`
	}{claims, nilIfAbsent(f.Roles), nilIfAbsent(f.Permissions)})
	if err != nil {
		return "", err
	}
	header, _ := json.Marshal(map[string]string{"alg": key.Algorithm, "kid": key.Kid, "typ": AccessTokenType})
	input := b64.EncodeToString(header) + "." + b64.EncodeToString(payload)
	signature, err := sign(key, []byte(input))
	if err != nil {
		return "", err
	}
	return input + "." + b64.EncodeToString(signature), nil
}

func nilIfAbsent(list []string) *[]string {
	if list == nil {
		return nil
	}
	return &list
}

// Verify checks an access token in the order of JWT-VERIFY-001 and stops at the first failure.
// It returns the claims, or nil for every kind of failure. The caller still checks the session
// (JWT-VERIFY-003).
func (a *AccessTokens) Verify(token string) *AccessTokenClaims {
	if len(token) > MaxAccessTokenBytes {
		return nil
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil
	}
	header, payload := parseSegment(parts[0]), parseSegment(parts[1])
	if header == nil || payload == nil || !base64url.MatchString(parts[2]) {
		return nil
	}
	// No embedded or remote keys, no `crit`, nothing but alg, kid and typ (JWT-VERIFY-002).
	for member := range header {
		if member != "alg" && member != "kid" && member != "typ" {
			return nil
		}
	}
	if header["typ"] != AccessTokenType {
		return nil
	}
	key := a.Keys.Find(header["kid"])
	if key == nil {
		return nil
	}
	// The key decides the algorithm; `none` and HS* never match (JWT-VERIFY-001/002).
	if header["alg"] != key.Algorithm {
		return nil
	}
	signature, err := b64.DecodeString(parts[2])
	if err != nil || !verifySignature(key, []byte(parts[0]+"."+parts[1]), signature) {
		return nil
	}

	if payload["iss"] != a.cfg.Issuer || !audienceMatches(payload["aud"], a.cfg.Audience) {
		return nil
	}
	exp, okExp := number(payload["exp"])
	iat, okIat := number(payload["iat"])
	if !okExp || !okIat {
		return nil
	}
	now := float64(a.clock.Now().UnixMilli()) / 1000
	skew := float64(a.cfg.ClockSkewSeconds)
	if now >= exp+skew || iat > now+skew {
		return nil
	}
	text := map[string]string{}
	for _, claim := range []string{"sub", "sid", "jti"} {
		v, ok := payload[claim].(string)
		if !ok || v == "" {
			return nil
		}
		text[claim] = v
	}
	claims := &AccessTokenClaims{
		Iss: a.cfg.Issuer, Aud: a.cfg.Audience, Sub: text["sub"], Sid: text["sid"], Jti: text["jti"],
		Iat: int64(iat), Exp: int64(exp),
	}
	if email, ok := payload["email"].(string); ok {
		claims.Email = &email
	}
	return claims
}

func number(v any) (float64, bool) {
	n, ok := v.(json.Number)
	if !ok {
		return 0, false
	}
	f, err := n.Float64()
	return f, err == nil
}

func audienceMatches(aud any, audience string) bool {
	switch v := aud.(type) {
	case string:
		return v == audience
	case []any:
		for _, item := range v {
			if item == audience {
				return true
			}
		}
	}
	return false
}

// NewRefreshToken is a new refresh token value: `sart_` plus 256 random bits (JWT-REFRESH-001).
func NewRefreshToken() string { return RefreshTokenPrefix + RandomToken() }

var bearerPattern = regexp.MustCompile(`(?i)^Bearer +([A-Za-z0-9._~+/-]+=*) *$`)

// BearerToken reads `Authorization: Bearer <token>` (RFC 6750 §2.1). present is false without the
// header; any other scheme or a malformed value gives "", which then fails verification.
func BearerToken(header string, present bool) (token string, ok bool) {
	if !present {
		return "", false
	}
	if m := bearerPattern.FindStringSubmatch(header); m != nil {
		return m[1], true
	}
	return "", true
}

// NewSigningJWK generates a private JWK for algorithm (P-256, Ed25519 or 2048-bit RSA), as JSON.
// The server never generates its own key; this is for tests and the conformance harness.
func NewSigningJWK(algorithm string) (string, error) {
	var jwk map[string]string
	switch algorithm {
	case "ES256":
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			return "", err
		}
		pub, _ := key.PublicKey.Bytes()
		d, _ := key.Bytes()
		jwk = map[string]string{"kty": "EC", "crv": "P-256", "x": b64.EncodeToString(pub[1:33]), "y": b64.EncodeToString(pub[33:]), "d": b64.EncodeToString(d)}
	case "EdDSA":
		pub, key, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			return "", err
		}
		jwk = map[string]string{"kty": "OKP", "crv": "Ed25519", "x": b64.EncodeToString(pub), "d": b64.EncodeToString(key.Seed())}
	case "RS256":
		key, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			return "", err
		}
		key.Precompute()
		enc := func(n *big.Int) string { return b64.EncodeToString(n.Bytes()) }
		jwk = map[string]string{
			"kty": "RSA", "n": enc(key.N), "e": enc(big.NewInt(int64(key.E))), "d": enc(key.D),
			"p": enc(key.Primes[0]), "q": enc(key.Primes[1]),
			"dp": enc(key.Precomputed.Dp), "dq": enc(key.Precomputed.Dq), "qi": enc(key.Precomputed.Qinv),
		}
	default:
		return "", fmt.Errorf("unknown algorithm %q", algorithm)
	}
	out, err := json.Marshal(jwk)
	return string(out), err
}
