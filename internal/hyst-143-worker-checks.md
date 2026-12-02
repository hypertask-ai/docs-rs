# HYST-143 worker check repair

## Production origin follow-up

The goal remains rebuilding the three Hypertask sites on Rat Stack without changing their look, content or addresses.

Job `143122687252` fails at `apps/infra/test/website-build.test.ts:246`, while inspecting prerendered HTML from `runViteBuildChild` with `env: {}`. It does not reach the runtime preview response assertions. The test recognizes only `https://ratstack.sh` as production, but commit `f0335871` correctly changes the production reader origin to `https://docs.hypertask.ai`. Consequently, the test mistakes production for preview and expects a robots meta tag that production must not carry.

This stale template-origin check is a repo gate fault for the orchestrator to file on the Hypertask Rat Stack board. Change only its expected production origin. Keep the preview meta assertion and the runtime `X-Robots-Tag: noindex` assertion unchanged. No production or preview behavior changes, and `SITE_BASE_PATH` handling stays intact.

The frozen install places dependencies but its prepare script fails because Lefthook rejects the server's global `core.hooksPath`. The formatter, linter and focused test then stop at `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN`, before running. These existing setup faults are recorded before retrying the frozen install with `--ignore-scripts`. No shared Git setting is changed. The default shell has Node 22 and lacks pnpm on PATH; use the existing local pnpm and Node 24.18.0 installations for permitted checks.

### Local verification

- The frozen install with `--ignore-scripts` succeeds. Changed-file Oxfmt, changed-file Oxlint and `git diff --check` pass under Node 24.18.0.
- `pnpm --filter @hypertask-docs/site exec vitest run test/reader-asset-headers.test.ts` fails during collection because `@hypertask-docs/core/changelog` points to absent compiled workspace output. No tests run. Record this clean-clone setup fault for the orchestrator; do not build or substitute generated output locally.
- The failed infra test requires a Vite build and is not run locally. The full suite, typecheck, browser verifier and all builds stay on GitHub. No dev server, deploy, Cloudflare, Alchemy or wrangler command runs.
- No public content changes, so `pnpm git-snapshot` is not needed. No HTML, CSS or client-side JavaScript is written, so this follow-up needs no additional Modern Web Guidance guide.
- `find-the-cause-first` changes the repair from adding noindex to production into correcting the stale production discriminator. `tests-detect-broken-behavior` keeps both preview noindex assertions intact. `check-the-actual-artifact` prevents claiming a passing build or runtime check from this source-only correction.

## Asset and metadata follow-up

Job `143043687867` at `34a1505` fails two site tests, the emitted Markdown parity check and production prompt origin check. Its full log also records a web `reader-error-pages.test.ts` metadata failure before Turbo stops the run.

The fresh clone installs dependencies but its prepare script fails because Lefthook conflicts with the server's global `core.hooksPath`. The focused command then stops at pnpm dependency verification. This setup fault is reported here for the orchestrator before retrying the frozen install without lifecycle scripts. No shared Git configuration is changed.

The focused tests cannot collect because workspace exports point to absent compiled files. Startup checking cannot bundle absent generated content, and `pnpm git-snapshot` cannot resolve the core package's absent `dist/index.js`. These are setup faults, not passing checks. Before working around them, record that only an ignored local source resolver and ignored source links will be used for the permitted snapshot and focused test commands. No package manifest, version pin or shared setting changes.

The source-resolved snapshot reaches preflight and reports missing pinned Rat Stack Git objects despite full docs-repository history. Fetching the upstream history and the two detached pins is the same read-only setup repair documented below; no content pins change.

The authoritative shape is the generator's changelog page array and index object. It writes the generation-addressed catalog's `pageRoutes` and the emitted asset manifest. Both copies must contain the changelog routes. The existing `/changelog.md` feed must retain its dedicated handler rather than become the index page's alias. The existing prompt registry owns learn text and already defines the origin token; reader preparation substitutes it. The error metadata property must compare both renderers at the prepared template's origin.

### Causes and proof

The first emitted page is `/changelog/2026-11-10-bulk-archive-clears-the-column-at-once-htpr-8928`. The manifest includes 639 changelog pages, but the catalog contains neither the entries nor the index. Register the generator's existing changelog objects in that catalog. Preserve the dedicated Markdown feed, and check its bytes through the Worker in the existing asset test. The search module deferral does not own this route list.

The learn prompt hardcodes `https://ratstack.sh/mcp` and its learn skill address. Replace both with the registry's existing `__RATSTACK_ORIGIN__` token. The production payload assertion now passes without changing its expected docs address. The metadata comparison in the web error test used `ratstack.sh` for one renderer and the prepared docs origin for the other. Read the same origin from its template for both renderers and the canonical assertion.

After those repairs, the header property reaches the production sitemap completeness check and fails because its old two-page fixture omits the other required pages. Keep that production check unchanged. Supply all required sitemap routes in the fixture, check the original prepared payloads once, and retain the home page plus a generated sample for metadata checks on every transition. Reuse one scoped fixture directory and give the header-only route placeholders empty body data and a shared icon. The property still runs 100 cases and compares both complete header files and sampled canonical and robots metadata after preview and production finalization.

The full-body fixture exceeded the existing 30-second test limit. After minimizing fixture bodies, the 30-second setup hook also timed out. Give this fixture a 60-second setup allowance and this 100-case disk-backed property a 300-second allowance. No shared Vitest configuration changes. The final focused command passes in 249.47 seconds, including preparation and the other 25 tests. An earlier successful run took 180.14 seconds.

### Final local receipts

- `pnpm --filter @hypertask-docs/site exec vitest run test/emit-assets.test.ts test/reader-asset-headers.test.ts test/worker.test.ts` reports `3 passed (3)` and `26 passed (26)` after the final code changes. Ignored workspace source links supply missing compiled exports. No compiler runs.
- `pnpm --filter @hypertask-docs/site startup:check` passes all four unchanged ceilings. Mischief static startup is 1,109,760 bytes, LearnFeedbackAuth is 618,626, Workshop is 731,850 and TurboCache is 475,734. This uses the same ignored source links; GitHub remains the verdict on compiled workspace output.
- Changed-file Oxfmt, changed-file Oxlint and `git diff --check` pass.
- `pnpm git-snapshot` succeeds with the ignored source resolver after fetching the missing pinned Git objects. It is rerun after the repair commit; any changed snapshot is committed separately as the last commit.
- The web error-page test is fixed from the failed GitHub log but not run locally because this unit permits only the three site test files. The full suite, build, typecheck and browser verifier remain on GitHub. No dev server, deploy, Cloudflare, Alchemy CLI or wrangler command runs.
- Modern Web Guidance search `HTML document metadata` returns guide `html`, which was retrieved and read. No production HTML, styles or client-side JavaScript changes in this follow-up. The fixture reuses the existing semantic `main` placeholder.

The rules that changed this repair are `find-the-cause-first` (repair the emitted/catalog mismatch, not search loading), `tests-detect-broken-behavior` (retain sitemap completeness and feed-byte checks) and `check-the-actual-artifact` (distinguish source-linked local proof from GitHub checks and the unrun web test).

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
