---
"@selfauth/cli": patch
"selfauth": patch
"@selfauth/migration": patch
---

`selfauth db generate` works for every schema change on Prisma projects. It used `prisma migrate dev --create-only`, which asks for confirmation before a change that loses data (dropping a column, for example) and refuses to run without a terminal, so the CLI could not create those migrations. It now writes the migration from `prisma migrate diff` between your development database and `schema.prisma`, with no prompt; `selfauth db plan` still flags the destructive change for approval. With no schema changes it prints `No schema changes.` and writes nothing, instead of an empty migration. It asks you to apply pending migrations first, so a new migration never repeats theirs.
