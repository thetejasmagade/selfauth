---
"@selfauth/migration": minor
"@selfauth/cli": patch
---

The migration review now reads each pending migration against the migrations before it. For MySQL, a `MODIFY` that only appends values to an `ENUM` column (the way MySQL adds an enum value) no longer counts as a destructive type change, so `selfauth db migrate` applies the token profile migration without `--approve-destructive`. Any other `MODIFY` or `CHANGE`, including one that removes, reorders or renames a value, still needs approval.
