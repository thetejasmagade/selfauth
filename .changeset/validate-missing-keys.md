---
"@selfauth/cli": patch
"selfauth": patch
---

`selfauth validate` and `selfauth doctor` report keys left out of the configuration. Both used to fill a missing key with its default and pass, but the Flask server refuses such a file, the TypeScript type rejects it, and the Gin server reads a missing value as zero or `false`. A Gin project without `authentication.password.rejectCommon`, for example, started normally and accepted common passwords. Now each missing key is an error that names it and its default, such as `config authentication.password.rejectCommon: missing; keep every key of the configuration (the default is true)`. The roles you define and the keys inside `authentication.tokens` are not checked: every backend fills in the token defaults.
