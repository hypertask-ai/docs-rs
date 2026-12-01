# HYST-18 shared docs chrome

Valentin's goal is to rebuild hypertask.ai, docs.hypertask.ai and help.hypertask.ai on Rat Stack on Cloudflare without changing their look or content. This unit restores missing section links in the shared docs reader. HTPR-9125 is the old ticket number.

## Source observations

The branch starts at `bf151ce5`. Read PR 32's last PASS+NOTES comment through `gh api repos/hypertask-ai/docs-rs/issues/32/comments`. Also read the failed checks in run `46748946542`. Its converter, route and content failures belong to the parallel content unit; this branch does not edit them.

Fetched these documents with `curl -fsSL` on 2026-12-01:

- `https://docs.hypertask.ai/`
- `https://docs.hypertask.ai/api/tools-reference/`
- `https://docs.hypertask.ai/cli/commands/`
- `https://docs.hypertask.ai/ratstack/`
- `https://docs.hypertask.ai/_astro/middleware.Duse0fpq.css`
- `https://help.hypertask.ai/widget/widget.js`

The three live pages and the published preview home each carry the same 49 sidebar links in the same three groups, including `Custom Fields`. Extracted each group's summary and its links from `nav[aria-label="Main"]`, trimmed surrounding whitespace and removed the preview's `/ratstack` prefix. All four results equal `apps/web/test/fixtures/docs-chrome/sidebar.json`. No sidebar production change is justified by this comparison.

Both home documents already load `https://help.hypertask.ai/widget/widget.js` with `data-mode="floating"`. Both load Fathom from `https://cdn.usefathom.com/script.js` with `data-site="SSBYTYUQ"`. The reader document renderer already owns both tags. The preview uses deferred head scripts; live puts the widget after its footer and Cloudflare Rocket Loader rewrites its script type. This unit preserves the existing deferred loader rather than inserting a second widget. Script presence is verified by HTML, not proof that the launcher is visible in a browser.

The live theme explicitly sets `.sl-markdown-content .sl-anchor-icon { display: none }`. The link SVG and hidden `Section titled “…”` label still exist in the live DOM. The new StyleX styles preserve that hidden glyph, the existing heading layout and the live link hit-area expansion.

## Cause and correction

The imported docs body headings pass through `renderReaderNode` without section links. The block-based reader has a separate heading renderer with the same gap. Both now use the same chrome renderer, retaining each original heading element, id, text and inline formatting.

Some generated content, including the published home page, already supplies `sl-heading-wrapper` and `sl-anchor-link` nodes. The node renderer detects an existing sibling section link and leaves it alone. It does not nest another decorated heading or duplicate that link. Non-doc reader bodies stay unchanged.

The runtime sidebar registry remains `docsSidebarGroups`. The live-derived fixture is test evidence only, not another runtime store. No converter, generated page, reader build, workflow, pin or compiler configuration changes.

## Verification and reproduction

`apps/web/test/docs-chrome.test.ts` exercises the real reader view and document renderer. It covers body and block headings, all supported heading depths, inline code, duplicate titles with distinct ids, existing links, non-doc pages, the entire live sidebar, and both scripts on home, docs, changelog and error documents. The heading expectations describe links absent from undecorated body/block output on the base. The sidebar and script tests protect behavior already present on the base.

The generated-title property checks the escaped accessible label and original fragment. No failing or passing test execution is claimed here. Local test execution, builds, typechecks, dev servers and browser previews are forbidden by the worker brief. GitHub runs the tests and the independent browser verifier.

Changed-file Oxfmt and full Oxlint passed with the pinned `0.77.0` and `1.92.0` tools. The clone has no installed workspace. Cached lint packages and published pinned package types were linked or unpacked under ignored `node_modules` to resolve lint imports without installing or building the workspace. The invocation used `pnpm --config.verify-deps-before-run=false exec` because pnpm otherwise refuses with `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN`. No repository config or lint rule was changed.

For GitHub browser proof, follow `.claude/skills/verify-docs-rs/features/docs-page-chrome.md`. Compare `/`, `/getting-started/introduction/`, `/api/tools-reference/` and `/cli/commands/` when present on the combined content build. Record section-link counts, fragment navigation, the full sidebar and the floating launcher after scripts finish, at desktop and phone widths. The verifier must distinguish an unchanged loader from proof of a visible launcher.

Modern Web Guidance guides used: `html` and `accessibility`. Native fragment links provide keyboard navigation. Decorative SVGs are hidden from assistive technology, while the live label supplies the link's accessible name.

## Faults for the orchestrator's Rat Stack board

- `gh pr view 32 --comments` fails on the retired Projects Classic `projectCards` GraphQL field. REST comment retrieval works.
- A clean clone cannot run permitted lint tools with plain `pnpm exec` because pnpm requires workspace install state. The exec-only dependency-state setting above and ignored package types allow lint without a forbidden workspace install.
- The brief's missing-sidebar and missing-script assumptions are stale at this base. Their regression tests cannot honestly fail on current main. Browser launcher visibility remains for GitHub verification.

## Rules that changed the implementation

Find the cause first kept this correction in shared rendering instead of the parallel content converter. Make tests detect broken behavior led to rendered-link assertions and an independent live-sidebar fixture. Check the actual artifact separates HTML observations, local lint, unrun tests and GitHub browser proof.
