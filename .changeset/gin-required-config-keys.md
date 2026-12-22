---
"@selfauth/cli": patch
"selfauth": patch
---

Gin projects refuse to start when a key is missing from `selfauth.config.json`, as Flask projects already do. Go reads a missing key as its zero value, so a file without `authentication.password.rejectCommon` started normally and accepted common passwords, and one without `sessions.touchIntervalSeconds` wrote the session on every request. Now the server, the seed and the migrate command stop with `authentication.password.rejectCommon is required`, listing each missing key. The optional keys are unchanged: the `authentication.tokens` block and its keys, `rateLimit.tokenRefresh`, and the roles you define. A generated configuration has every key, so only a file with keys deleted by hand is affected: run `npx selfauth validate`, which reports the same keys, and add them back.
