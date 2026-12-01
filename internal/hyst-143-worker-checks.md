# HYST-143 worker check repair

The goal is to rebuild the three Hypertask sites on Rat Stack without changing their look, words or addresses. This follow-up repairs the failing checks on docs PR 32.

## Evidence

The full log from job `143006391847` contains 11 failing site tests and additional web failures. The worker file reproduces both reported failures after merging `origin/main` at `bf151ce5`.

Before the repair, the permitted worker command reports `2 failed | 21 passed (23)`. The failures are the old `ratstack.sh` site-name expectation and `/api/rest-api: expected 404 to be 200`.

A read-only request to `https://docs.hypertask.ai/` returns `<meta property="og:site_name" content="Hypertask Docs"/>`.

## Causes and changes

- The machine-route guard reserves every `/api/` and `/mcp/` address, including restored documentation. Exempt only the documented page addresses and their Markdown aliases. Keep actual API and MCP endpoints reserved.
- The Website forwarding list omits restored page addresses. Reuse `docsPageRoutes` and include changelog entries.
- The converter removes trailing spaces at the end of each prose fragment, including fragments ending before inline code. Trim spaces before actual newlines instead.
- Ordinary Markdown already works with the reader. Convert MDX and Markdown containing module imports, rather than rewriting the existing native HTML pages.
- Registered tabs, steps and cards already have human and agent renderers. Keep those components instead of replacing their titles with headings. Separate block tags before registry rendering.
- Search indexes normalized words but queries retain punctuation. Normalize query words before stemming so titles such as `Bring Your Own Key (BYOK)` remain searchable.
- Registry tests must read converted docs sources, while still validating the registry. Calendar documentation legitimately says `For agents:` in its prose; only the generated discovery pointer must remain hidden.
- Asset tests must include generated changelog pages and expect the docs production origin. Main supplies the updated footer behavior.

## Reproduction and verification

From the repository root, run `pnpm install --frozen-lockfile`, fetch the pinned source objects, run `pnpm git-snapshot`, then run `pnpm --filter @hypertask-docs/site exec vitest run test/worker.test.ts`.

After the repair and content regeneration, that worker command reports `23 passed (23)`. It now checks that every public docs page and its Markdown alias return 200 with identical Markdown bytes. Changed-file Oxfmt, changed-file Oxlint and `git diff --check` pass.

The full suite, typecheck, build and browser verifier are left to GitHub. No local dev server, deploy, Cloudflare, Alchemy or wrangler command ran. GitHub results for the pushed head are not claimed here.

## Setup faults for the orchestrator

The normal install fails when Lefthook encounters the server's global `core.hooksPath`. A frozen install without lifecycle scripts succeeds. No shared Git configuration was changed.

A clean clone has workspace exports pointing at absent compiled files. Temporary ignored source links and a local source resolver allow the permitted snapshot and focused test commands without compiling packages. These files are not committed.

Full docs-repository history does not contain every pinned Rat Stack source object. Fetching upstream history and the detached pins `4019cffbcbdb282d6f006854ff5b1f26d3b407e0` and `72306d84e9b57f068f8e293c0d2f0c7b934338e1` resolves snapshot preflight without changing source pins.

Modern Web Guidance used `html`.
