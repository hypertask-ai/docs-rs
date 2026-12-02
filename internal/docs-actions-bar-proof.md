# HYST-18 reader actions and page navigation

Valentin's goal is to rebuild hypertask.ai, docs.hypertask.ai and help.hypertask.ai on pinned Rat Stack on Cloudflare without changing their look or content.

## Cause

The reader already rendered the action bar, sidebar-group label and previous/next links, but outside its main landmark. Both `scripts/docs-parity.ts` and the publish content check inspect main. Its generated h1 also touched the first body node, and tab labels and panels lacked separating text nodes.

The live code renderer uses adjacent line elements. Indentation remains text, but line breaks are layout rather than newline text nodes. MDX also omits formatting whitespace inside tab panels and native interface cards. The reader now preserves those same text boundaries without changing the copied markdown.

The existing sidebar groups remain the only page-order source. Existing reader flags and body nodes remain the rendering input. No content source changed.

## Reproduction and focused proof

The supplied publish failure was read with `gh run view 46787066930 -R hypertask-ai/docs-rs --log-failed`. It reported the nine missing home-page words named in the brief. The parity artifact was downloaded from run 46787754464.

The new `apps/web/test/docs-reader-main.test.ts` failed all twelve cases before the fix: every main landmark lacked its copy button and page-navigation links. All twelve cases pass after the fix, covering the home page, Agents and Quick Start at both the root and `/ratstack`.

Fresh live main text was captured on 2026-12-02 for `/`, `/features/agents/` and `/getting-started/quickstart/`, excluding scripts and collapsing whitespace exactly as the parity tool does. Fixtures are in `apps/web/test/fixtures/docs-main/`. The live Agents title is now `AI Agents`, while the historical artifact says `Agents`.

For a focused render without a local build, each corresponding published `/ratstack` page's `script[data-foldkit-flags="app"]` JSON was decoded through `ReaderFlags` and rendered with this checkout's `buildReaderViewAt({}, "/ratstack")`. All three main texts equal the fresh live fixtures. The existing home and quickstart article-text fixtures also still match. This verifies the changed renderer with published inputs, not a local build.

`apps/web/test/docs-main-parity.test.ts` repeats the exact text comparison against actual built HTML in GitHub. It was not run locally because no local build is permitted.

Focused Vitest files run individually and passing:

- `test/docs-reader-main.test.ts`: 12 cases.
- `test/reader.scene.test.ts`: 5 cases, including page-copy success, failure and reset.
- `test/docs-chrome.test.ts`: 6 cases.
- `test/docs-tabs.scene.test.ts`: 1 case.
- `test/docs-page-end.test.ts`: 11 cases.

Changed TypeScript files pass Oxlint. All changed source files and fixtures pass Oxfmt. `git diff --check` passes.

## Local tooling fault for the orchestrator

Report this on the Hypertask Rat Stack board. `pnpm install --frozen-lockfile` installs dependencies but fails in prepare because `lefthook install` refuses the globally configured `core.hooksPath`. No hook setting was changed. `pnpm exec` then refuses to run because the installation did not finish.

The installed Vitest, Oxlint and Oxfmt binaries were invoked directly. Cold workspace package exports point to missing `dist` files, so the focused tests used a temporary Vitest config mapping only internal workspace exports to their declared TypeScript source files. The production config and committed tests are unchanged by this local test setup. No package was built.

## GitHub verification

The verifier should drive the three pages against this PR's own build, including the action links and Previous/Next links, using `.claude/skills/verify-docs-rs/drive.mjs diff`. Markdown fetches are dynamic Worker routes and are not served by the verifier's static preview, as its workflow documents.

The original parity CLI includes inline script source in main text. This unit's comparison excludes only scripts, as the brief requires; its other text boundaries are unchanged.

No local build, typecheck, full suite, dev server, browser preview, deploy or Cloudflare command ran. GitHub checks and browser verification belong to the orchestrator after the push. The git snapshot was not regenerated because no content source changed.

Modern Web Guidance used `copy-button` and `html`. Existing Foldkit commands and native buttons/links were retained rather than adding an independent browser event handler.
