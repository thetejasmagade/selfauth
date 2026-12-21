---
title: selfauth diff and upgrade
description: Update the generated code of a SelfAuth project. How diff and upgrade treat files you edited, the .selfauth-new proposals, moving old layouts and the steps after an upgrade, with real output.
keywords: [selfauth upgrade, selfauth diff, update, .selfauth-new, manifest, reorganize, migrate layout, safe upgrade]
---

# `selfauth diff` and `selfauth upgrade`

The generated code is yours, so a new SelfAuth release doesn't change it on its own. `diff` shows what the release would change. `upgrade` applies the changes to files you haven't edited, and writes a proposal next to each file you have.

Both compare your project with the templates of the CLI you run. To compare with the newest release, run the newest CLI:

```bash
npx selfauth@latest diff
```

## `selfauth diff`

```text
selfauth diff [dir]
```

Lists each file a newer release would change, then prints the changes as a unified diff. It writes nothing.

A Flask project made with 0.23.1, compared with 0.23.3:

```text
Templates 0.23.1 → 0.23.3
  • update  (you never edited it)  app/auth/service.py
  • update  (you never edited it)  app/cmd/server.py
  • update  (you never edited it)  tests/test_app.py
  • update  (you never edited it)  tests/test_env_file.py
  • update  (you never edited it)  tests/test_migrations.py
47 file(s) unchanged.
```

Each line says what `upgrade` would do with the file:

| Line | Your file | The template | `upgrade` |
| --- | --- | --- | --- |
| `update  (you never edited it)` | as generated | changed | Replaces it |
| `add     (new template file)` | doesn't exist | new in this release | Creates it |
| `conflict (proposal → .selfauth-new)` | edited by you | changed | Keeps yours, and writes the new version next to it as `<file>.selfauth-new` |
| `kept    (your edit; template unchanged)` | edited by you | unchanged | Keeps yours |

A file you deleted stays deleted. When nothing differs, `diff` says so:

```text
Templates 0.23.3 → 0.23.3

  ✓ All 35 template files are up to date.
```

## `selfauth upgrade`

```text
selfauth upgrade [dir] [options]
```

| Option | Meaning |
| --- | --- |
| `-y`, `--yes` | Apply without asking |
| `--dry-run` | Print the plan and write nothing |
| `--reorganize` | Move a project made with SelfAuth 0.3 or earlier into the current layout (see below) |

`upgrade` prints the same list as `diff`, then applies it. An Express project made with 0.20.0, where you edited `src/app.ts`, upgraded to 0.23.3:

```text
Templates 0.20.0 → 0.23.3
  • update  (you never edited it)  src/auth/types.ts
  …
  • add     (new template file)  src/auth/core/tokens.ts
  ⚠ conflict (proposal → .selfauth-new)  src/app.ts
  …
16 file(s) unchanged.
  ✓ Updated or added 10 file(s); selfauth.manifest.json updated.
  ⚠ 1 conflict(s): merge each proposal into your file, then delete the proposal:
    src/app.ts.selfauth-new

Then run your tests and `selfauth validate`.
```

It records the new fingerprints in `selfauth.manifest.json`, so a later `diff` compares against this release.

### The steps to follow

1. Commit your work, so `git diff` shows what the upgrade changed.
2. Run `npx selfauth@latest diff`, then `npx selfauth@latest upgrade`.
3. Merge each `.selfauth-new` proposal into the file next to it, then delete the proposal. `git diff --no-index src/app.ts src/app.ts.selfauth-new` shows the difference. `validate` doesn't look for proposals, so check `git status` for any you missed.
4. If the release adds migrations, review and apply them: `npx selfauth db plan`, then `npx selfauth db migrate`, then the seed. Never edit a migration that has been applied.
5. Run your tests and `npx selfauth doctor`.
6. If you installed the agent skill, update it: `npx selfauth skill install --update` (add `--agent` for Codex or Cursor).

### Versioning

SelfAuth is `0.x`, so a minor version can change generated code and behavior. The [changelog](/resources/changelog) lists each change with the steps to take. Security fixes ship as patch releases: upgrade soon, and use `diff` to see which files a fix touches.

## Moving old layouts

Projects made with SelfAuth 0.3 or earlier keep their app files side by side in `src/`. `upgrade` refuses to touch that layout, because the newer templates import each other from other paths:

```text
  ✗ this project uses the flat src/ layout of SelfAuth 0.3 and earlier (src/env.ts, src/mailer.ts, …). Newer templates group those files (src/config/, src/email/, src/db/, src/http/, src/routes/), so `upgrade` cannot update it safely. `doctor` and `validate` still work. Run `selfauth upgrade --reorganize` to move it to the new layout (it moves the files and fixes the imports).
```

`--reorganize` moves the files and changes only the import paths, never the logic:

```bash
git commit -am "before reorganizing"
npx selfauth upgrade --reorganize --dry-run
npx selfauth upgrade --reorganize
npm run typecheck && npm test
```

```text
Reorganize: move the project into the current layout.

Step 1: group the app files in src/ by responsibility
  • move  src/env.ts → src/config/env.ts
  • move  src/selfauth.config.ts → src/config/selfauth.config.ts
  • move  src/dev-config.ts → src/config/dev-config.ts
  • move  src/mailer.ts → src/email/mailer.ts
  • move  src/store.ts → src/db/store.ts
  • move  src/errors.ts → src/http/errors.ts
  • move  src/request-id.ts → src/http/request-id.ts
  • move  src/routes.ts → src/routes/index.ts
9 file(s) get updated import paths (only the paths change): src/app.ts, src/config/dev-config.ts, src/http/errors.ts, src/email/mailer.ts, src/routes/index.ts, src/config/selfauth.config.ts, src/server.ts, src/db/store.ts, test/auth.smoke.test.ts
```

It also moves an earlier full-stack layout, with the API at the root and the frontend in `web/`, into `server/` and `client/`. If a file it would move to already exists, it stops and changes nothing. After moving, run `upgrade` as usual.

## Without the CLI

If you copied the code by hand, compare two release tags in the SelfAuth repository and copy the changes you want. The templates are in `templates/` (Flask's in `apps/playground-flask/`):

```bash
git diff selfauth@0.23.1 selfauth@0.23.3 -- apps/playground-flask
```

 Copy the new `selfauth.manifest.json` too, so a later `diff` stays accurate. New migration folders only add: copy and apply them, and never edit one that has run.
