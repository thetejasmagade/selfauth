# Token profile checks for the smoke scripts (sourced, not run). With SMOKE_TOKENS=1 a script
# generates its project with `init --tokens`, checks that doctor flags the missing signing key,
# adds one with `selfauth keys generate`, and runs token_round_trip against the running server.
# Needs the caller's `step` and `expect`, and PORT, EMAIL and PASSWORD set.

# The flag for `selfauth init`: --tokens with SMOKE_TOKENS=1, nothing otherwise.
# TOKEN_TESTS: the generated TypeScript tests' token round trip, skipped while the profile is off.
TOKENS_FLAG=()
TOKEN_TESTS=0
if [[ "${SMOKE_TOKENS:-}" == 1 ]]; then TOKENS_FLAG=(--tokens); TOKEN_TESTS=1; fi

# Reads one top-level string member of the JSON on stdin.
json_member() {
  node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const v=JSON.parse(s)[process.argv[1]];process.stdout.write(typeof v==="string"?v:"")})' "$1"
}

# doctor must refuse a project whose profile is on with no key, before one is added.
expect_doctor_flags_missing_key() {
  local report
  report="$(node "$CLI" doctor 2>&1 || true)"
  expect "doctor flags the missing signing key" "$report" "SELFAUTH_TOKEN_SIGNING_KEY is not set"
}

# token_round_trip <protected path> <text the protected route returns for the user>
token_round_trip() {
  local base="localhost:$PORT" protected="$1" expected="$2"
  local J=(-s -H 'Content-Type: application/json')
  local credentials="{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"
  step "token profile: JWKS, token login, bearer request, refresh, reuse detection, revoke"
  expect "JWKS publishes the public key" "$(curl -s "$base/auth/.well-known/jwks.json")" '"use":"sig"'
  expect "a browser origin can't log in for tokens" \
    "$(curl "${J[@]}" -H 'Origin: https://elsewhere.example' "$base/auth/token" -d "$credentials")" CSRF_FAILED

  local pair access refresh
  pair="$(curl "${J[@]}" "$base/auth/token" -d "$credentials")"
  expect "token login" "$pair" '"tokenType":"Bearer"'
  access="$(json_member accessToken <<< "$pair")"
  refresh="$(json_member refreshToken <<< "$pair")"
  expect "bearer request to a protected route" \
    "$(curl -s -H "Authorization: Bearer $access" "$base$protected")" "$expected"
  expect "the session is a token session" \
    "$(curl -s -H "Authorization: Bearer $access" "$base/auth/sessions")" '"kind":"token"'
  expect "a forged token is refused" \
    "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer ${access}x" "$base/auth/me")" 401

  local next access2 refresh2
  next="$(curl "${J[@]}" "$base/auth/token/refresh" -d "{\"refreshToken\":\"$refresh\"}")"
  expect "refresh returns a new pair" "$next" '"refreshToken":"sart_'
  access2="$(json_member accessToken <<< "$next")"
  refresh2="$(json_member refreshToken <<< "$next")"
  expect "the new access token works" \
    "$(curl -s -H "Authorization: Bearer $access2" "$base/auth/me")" "\"email\":\"$EMAIL\""
  expect "a used refresh token is refused" \
    "$(curl "${J[@]}" "$base/auth/token/refresh" -d "{\"refreshToken\":\"$refresh\"}")" UNAUTHENTICATED
  expect "reuse revoked the whole session" \
    "$(curl -s -H "Authorization: Bearer $access2" "$base/auth/me")" UNAUTHENTICATED
  expect "the session's newest refresh token is revoked too" \
    "$(curl "${J[@]}" "$base/auth/token/refresh" -d "{\"refreshToken\":\"$refresh2\"}")" UNAUTHENTICATED

  pair="$(curl "${J[@]}" "$base/auth/token" -d "$credentials")"
  access="$(json_member accessToken <<< "$pair")"
  refresh="$(json_member refreshToken <<< "$pair")"
  expect "revoke" "$(curl "${J[@]}" -o /dev/null -w '%{http_code}' "$base/auth/token/revoke" -d "{\"refreshToken\":\"$refresh\"}")" 204
  expect "a revoked refresh token is refused" \
    "$(curl "${J[@]}" "$base/auth/token/refresh" -d "{\"refreshToken\":\"$refresh\"}")" UNAUTHENTICATED
  expect "an access token of a revoked session is refused" \
    "$(curl -s -H "Authorization: Bearer $access" "$base/auth/me")" UNAUTHENTICATED
}
