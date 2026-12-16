# CLAUDE.md

## Docs rewrite

- The documentation site is VitePress and lives in `website/` (pages in `website/**`, config and
  theme in `website/.vitepress/`). `docs/` is not the site: it holds ADRs and internal documents.
  Don't change the VitePress config or theme unless asked.
- Skills, in `.claude/skills/`:
  - `documentation` for writing pages.
  - `documentation-writer` for structure: decide whether a page is a tutorial, a how-to, a
    reference or an explanation, and keep it to that one type.
  - `stop-slop` for a final wording pass.
- Every CLI command in the docs must actually be run, and its real output checked, before it is
  documented. Paste real output, not output you expect.
- Never invent flags, config keys, API endpoints or error codes. Check each one in the source code
  first (`packages/cli/src`, `packages/spec/specs`, the playground apps under `apps/`).
- Run `pnpm docs:check` after changing pages.
