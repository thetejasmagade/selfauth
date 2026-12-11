package auth

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	mrand "math/rand/v2"
	"os"
	"strings"
	"testing"
	"time"

	"example.com/app/internal/config"
)

// Token profile: signing keys (JWT-KEY-002), the JWKS and access token checks (JWT-VERIFY-001/002).

func mustJWK(t *testing.T, algorithm string) string {
	t.Helper()
	jwk, err := NewSigningJWK(algorithm)
	if err != nil {
		t.Fatal(err)
	}
	return jwk
}

func wantKeyError(t *testing.T, err error, contains string) {
	t.Helper()
	var keyErr *TokenKeyError
	if !errors.As(err, &keyErr) {
		t.Fatalf("want a TokenKeyError containing %q, got %v", contains, err)
	}
	if !strings.Contains(err.Error(), contains) {
		t.Fatalf("want %q in %q", contains, err.Error())
	}
}

func edit(t *testing.T, raw string, change func(map[string]any)) string {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		t.Fatal(err)
	}
	change(m)
	out, _ := json.Marshal(m)
	return string(out)
}

func TestSigningKeysAcceptPrivateKeys(t *testing.T) {
	for _, alg := range []string{"ES256", "EdDSA", "RS256"} {
		key, err := LoadSigningKey(mustJWK(t, alg), alg, "KEY")
		if err != nil {
			t.Fatalf("%s: %v", alg, err)
		}
		kid, _ := JWKThumbprint(key.Public)
		if key.Kid != kid || key.Public.Kid != kid || key.Public.Alg != alg || key.Public.Use != "sig" {
			t.Fatalf("%s: unexpected public key %+v", alg, key.Public)
		}
		// Public members only (JWT-KEY-004).
		published, _ := json.Marshal(key.Public)
		for _, member := range []string{`"d"`, `"p"`, `"q"`, `"dp"`, `"dq"`, `"qi"`, `"k"`} {
			if strings.Contains(string(published), member) {
				t.Fatalf("%s: the public key contains %s", alg, member)
			}
		}
	}
}

func TestJWKThumbprintMatchesRFC7638(t *testing.T) {
	// The example key of RFC 7638 §3.1 and its published thumbprint.
	kid, err := JWKThumbprint(PublicJWK{
		Kty: "RSA", E: "AQAB",
		N: "0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw",
	})
	if err != nil || kid != "NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs" {
		t.Fatalf("got %q, %v", kid, err)
	}
}

func TestSigningKeysRefuseUnusableKeys(t *testing.T) {
	_, err := LoadKeyRing("ES256", "", "")
	wantKeyError(t, err, "SELFAUTH_TOKEN_SIGNING_KEY is required")

	for _, raw := range []string{"not json", "[1,2]", "{}", `{"kty":1}`} {
		_, err := LoadSigningKey(raw, "ES256", "KEY")
		wantKeyError(t, err, "not a JSON Web Key")
	}
	_, err = LoadSigningKey(`{"kty":"EC","crv":"P-256","d":"x"}`, "ES256", "KEY")
	wantKeyError(t, err, "can't be parsed")

	public := edit(t, mustJWK(t, "ES256"), func(m map[string]any) { delete(m, "d") })
	_, err = LoadSigningKey(public, "ES256", "KEY")
	wantKeyError(t, err, "not a private key")

	// A private key that doesn't belong to the published coordinates.
	other := edit(t, mustJWK(t, "ES256"), func(m map[string]any) {
		var o map[string]any
		_ = json.Unmarshal([]byte(mustJWK(t, "ES256")), &o)
		m["x"] = o["x"]
	})
	_, err = LoadSigningKey(other, "ES256", "KEY")
	wantKeyError(t, err, "can't be parsed")

	_, err = LoadSigningKey(mustJWK(t, "EdDSA"), "ES256", "KEY")
	wantKeyError(t, err, "P-256")
	_, err = LoadSigningKey(mustJWK(t, "ES256"), "EdDSA", "KEY")
	wantKeyError(t, err, "Ed25519")
	_, err = LoadSigningKey(mustJWK(t, "ES256"), "RS256", "KEY")
	wantKeyError(t, err, "RSA")
}

func TestSigningKeysRefuseWeakKeys(t *testing.T) {
	p384, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	pub, _ := p384.PublicKey.Bytes()
	d, _ := p384.Bytes()
	enc := base64.RawURLEncoding.EncodeToString
	raw, _ := json.Marshal(map[string]string{"kty": "EC", "crv": "P-384", "x": enc(pub[1:49]), "y": enc(pub[49:]), "d": enc(d)})
	_, err = LoadSigningKey(string(raw), "ES256", "KEY")
	wantKeyError(t, err, "P-256")

	// A fixed, deliberately weak test key: only here to prove it is refused.
	weak, err := os.ReadFile("testdata/rsa-1024.jwk.json")
	if err != nil {
		t.Fatal(err)
	}
	_, err = LoadSigningKey(string(weak), "RS256", "KEY")
	wantKeyError(t, err, "2048 bits")
}

func TestKeyRingRefusesAnUnusablePreviousKey(t *testing.T) {
	_, err := LoadKeyRing("ES256", mustJWK(t, "ES256"), mustJWK(t, "EdDSA"))
	wantKeyError(t, err, "SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS")
}

func TestKeysComeFromTheEnvironmentOnly(t *testing.T) {
	current := mustJWK(t, "ES256")
	env, err := config.LoadEnv(func(name string) (string, bool) {
		v, ok := map[string]string{"SELFAUTH_APP_BASE_URL": "https://app.example.test", "SELFAUTH_TOKEN_SIGNING_KEY": current}[name]
		return v, ok
	})
	if err != nil || env.TokenSigningKey != current || env.TokenSigningKeyPrevious != "" {
		t.Fatalf("got %+v, %v", env, err)
	}
	// The configuration file has nowhere to put a key.
	var tokens config.Tokens
	if err := json.Unmarshal([]byte(`{"enabled":true,"signingKey":"x"}`), &tokens); err == nil {
		t.Fatal("a signingKey field was accepted")
	}
}

func TestTokenConfigDefaults(t *testing.T) {
	var tokens config.Tokens
	if err := json.Unmarshal([]byte(`{"enabled":true,"issuer":"https://api.example.test","audience":"example"}`), &tokens); err != nil {
		t.Fatal(err)
	}
	if tokens.Algorithm != "ES256" || tokens.AccessTokenTTLSeconds != 300 || tokens.ClockSkewSeconds != 30 || tokens.AllowedBrowserOrigins == nil {
		t.Fatalf("defaults not applied: %+v", tokens)
	}
}

func tokenSetup(t *testing.T, alg string) (*AccessTokens, *ManualClock) {
	t.Helper()
	key, err := LoadSigningKey(mustJWK(t, alg), alg, "KEY")
	if err != nil {
		t.Fatal(err)
	}
	clock := NewManualClock()
	tokens, err := NewAccessTokens(NewTokenKeyRing(key, nil), config.Tokens{
		Enabled: true, Algorithm: alg, Issuer: "https://api.example.test", Audience: "example",
		AccessTokenTTLSeconds: 300, ClockSkewSeconds: 30,
	}, clock)
	if err != nil {
		t.Fatal(err)
	}
	return tokens, clock
}

func TestAccessTokensRoundTrip(t *testing.T) {
	for _, alg := range []string{"ES256", "EdDSA", "RS256"} {
		tokens, clock := tokenSetup(t, alg)
		token, err := tokens.Issue(AccessTokenFields{Sub: "user-1", Sid: "session-1"})
		if err != nil {
			t.Fatal(err)
		}
		claims := tokens.Verify(token)
		if claims == nil || claims.Sub != "user-1" || claims.Sid != "session-1" || claims.Exp-claims.Iat != 300 {
			t.Fatalf("%s: %+v", alg, claims)
		}
		header, _ := base64.RawURLEncoding.DecodeString(strings.Split(token, ".")[0])
		var h map[string]string
		_ = json.Unmarshal(header, &h)
		if h["alg"] != alg || h["typ"] != "at+jwt" || h["kid"] != tokens.Keys.Current().Kid || len(h) != 3 {
			t.Fatalf("%s: header %v", alg, h)
		}
		// Expiry, with the clock skew allowance.
		clock.Advance(329 * time.Second)
		if tokens.Verify(token) == nil {
			t.Fatalf("%s: rejected inside the skew allowance", alg)
		}
		clock.Advance(time.Second)
		if tokens.Verify(token) != nil {
			t.Fatalf("%s: accepted after expiry", alg)
		}
	}
}

func TestAccessTokensRefuseAKeyForAnotherAlgorithm(t *testing.T) {
	key, _ := LoadSigningKey(mustJWK(t, "EdDSA"), "EdDSA", "KEY")
	_, err := NewAccessTokens(NewTokenKeyRing(key, nil), config.Tokens{Algorithm: "ES256", Issuer: "https://a.test", Audience: "a"}, NewManualClock())
	wantKeyError(t, err, "JWT-KEY-002")
}

func TestAccessTokensVerifyWithThePreviousKey(t *testing.T) {
	tokens, _ := tokenSetup(t, "ES256")
	old, _ := tokens.Issue(AccessTokenFields{Sub: "u", Sid: "s"})
	next, _ := LoadSigningKey(mustJWK(t, "ES256"), "ES256", "KEY")
	tokens.Keys.Replace(next, tokens.Keys.Current())
	if tokens.Verify(old) == nil {
		t.Fatal("a token signed with the previous key was refused")
	}
	if keys := tokens.Keys.JWKS().Keys; len(keys) != 2 {
		t.Fatalf("JWKS has %d keys", len(keys))
	}
	tokens.Keys.Replace(next, nil)
	if tokens.Verify(old) != nil {
		t.Fatal("a token signed with a retired key was accepted")
	}
}

func TestAccessTokensRefuseForgeries(t *testing.T) {
	tokens, _ := tokenSetup(t, "ES256")
	valid, _ := tokens.Issue(AccessTokenFields{Sub: "u", Sid: "s"})
	parts := strings.Split(valid, ".")
	enc := func(v any) string { b, _ := json.Marshal(v); return base64.RawURLEncoding.EncodeToString(b) }
	kid := tokens.Keys.Current().Kid
	for name, token := range map[string]string{
		"alg none":     enc(map[string]string{"alg": "none", "kid": kid, "typ": "at+jwt"}) + "." + parts[1] + ".",
		"alg HS256":    enc(map[string]string{"alg": "HS256", "kid": kid, "typ": "at+jwt"}) + "." + parts[1] + "." + parts[2],
		"embedded jwk": enc(map[string]any{"alg": "ES256", "kid": kid, "typ": "at+jwt", "jwk": map[string]string{}}) + "." + parts[1] + "." + parts[2],
		"wrong typ":    enc(map[string]string{"alg": "ES256", "kid": kid, "typ": "JWT"}) + "." + parts[1] + "." + parts[2],
		"unknown kid":  enc(map[string]string{"alg": "ES256", "kid": "other", "typ": "at+jwt"}) + "." + parts[1] + "." + parts[2],
		"two parts":    parts[0] + "." + parts[1],
		"too large":    valid + strings.Repeat("A", MaxAccessTokenBytes),
	} {
		if tokens.Verify(token) != nil {
			t.Fatalf("%s: verified", name)
		}
	}
}

func TestAccessTokensNeverVerifyAfterARandomEdit(t *testing.T) {
	tokens, _ := tokenSetup(t, "ES256")
	valid, _ := tokens.Issue(AccessTokenFields{Sub: "u", Sid: "s"})
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_."
	for i := 0; i < 2000; i++ {
		b := []byte(valid)
		pos := mrand.IntN(len(b))
		c := alphabet[mrand.IntN(len(alphabet))]
		if b[pos] == c {
			continue
		}
		b[pos] = c
		if claims := tokens.Verify(string(b)); claims != nil {
			// A change in the unused low bits of the last base64url character decodes to the same
			// bytes; anything else must fail.
			if decodedEqual(valid, string(b)) {
				continue
			}
			t.Fatalf("edit at %d to %q verified", pos, c)
		}
	}
}

func decodedEqual(a, b string) bool {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	if len(pa) != len(pb) {
		return false
	}
	for i := range pa {
		da, ea := base64.RawURLEncoding.DecodeString(pa[i])
		db, eb := base64.RawURLEncoding.DecodeString(pb[i])
		if ea != nil || eb != nil || string(da) != string(db) {
			return false
		}
	}
	return true
}

func TestBearerToken(t *testing.T) {
	cases := []struct {
		header  string
		present bool
		token   string
		ok      bool
	}{
		{"", false, "", false},
		{"Bearer abc.def", true, "abc.def", true},
		{"bearer   abc ", true, "abc", true},
		{"Basic abc", true, "", true},
		{"Bearer", true, "", true},
		{"Bearer a b", true, "", true},
	}
	for _, c := range cases {
		token, ok := BearerToken(c.header, c.present)
		if token != c.token || ok != c.ok {
			t.Fatalf("%q: got %q %v", c.header, token, ok)
		}
	}
}
