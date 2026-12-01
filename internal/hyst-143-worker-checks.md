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

## Startup budget follow-up

Job `143031317888` at `b002962a15ac91d3e14b212785886e62e3495b9d` reports Mischief static startup of 1,115,615 bytes against the unchanged 1,114,000-byte ceiling. The other three Workers pass. Read the complete failing run with `gh run view 46755925874 -R hypertask-ai/docs-rs --log-failed`.

Merge `origin/main` at `82fdaeb0` before the repair. The PR adds docs route matching and Website forwarding, and makes the search scorer normalize query punctuation. The route list becomes statically reachable through `app.ts` and `reader-website.ts`. The scorer and its tokenizer are also statically reachable through `worker.ts`, `content-store.ts` and `docs-search.ts` even when no search runs. The converter, restored page sources and generated search records are build inputs or assets, not new static Worker imports.

Load `docs-search.ts` through `Effect.promise` inside `ContentStore.searchDocs`, after the existing index read. Keep its type-only import for the service signature. There are no other runtime imports of that module in site source. This removes the scorer and query normalization from static startup without changing route matching, search inputs, scoring, outputs, generation checks or successful-read caching. Native module loading retains the loaded module. The first search pays for loading it; subsequent searches reuse it.

The content generator remains the sole writer of the generation-addressed search asset. `ContentStore` still reads and caches that asset. No new store, generated copy or cache is introduced. The existing startup gate detects an eager import, and `test/search-docs.test.ts` exercises the capability through `ContentStore` in GitHub. No new test or budget exception is needed.

### Local receipts and faults for the orchestrator

- Frozen install reaches the existing Lefthook/global `core.hooksPath` conflict. Reported before retrying with `--ignore-scripts`; the frozen retry succeeds without changing Git configuration.
- The shell has Node 22 and no bare `pnpm`. Corepack supplies the pinned pnpm 11.3.0. The installed Cursor runtime supplies Node 24.22.1 for formatting, lint and the focused worker test. GitHub retains Node 24.18.0.
- `pnpm --filter @hypertask-docs/site startup:check` cannot resolve `src/bundled-content.generated.js` in a fresh, unbuilt clone. Its partial measurements are not comparable to the full CI build and are not evidence of a passing budget.
- `pnpm --filter @hypertask-docs/site exec vitest run test/worker.test.ts` cannot collect tests because `@hypertask-docs/capability/code-mode` points to absent workspace build output. No tests run.
- Changed-file Oxfmt and `git diff --check` pass. Changed-file Oxlint runs but reports `typescript/no-unsafe-argument` at the existing `staticAssetGeneration` use because the generated import is absent. No rule is disabled and no generated stub is supplied.
- No local build, content generation, full suite, typecheck, browser server, deploy, Cloudflare, Alchemy CLI or wrangler command runs. The permitted startup harness uses the repository's existing bundler internally. No published content changes, so the Git snapshot needs no refresh.

The rules that changed the repair are `find-the-cause-first` (trace static imports rather than raise the ceiling), `keep-the-stack-floor` (reuse the existing Effect dynamic-import pattern) and `check-the-actual-artifact` (leave the size verdict to GitHub rather than claim partial local measurements).
