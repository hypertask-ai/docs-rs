# HYST-143 layout repair

Valentin's goal is to rebuild hypertask.ai, docs.hypertask.ai and help.hypertask.ai on Rat Stack at `10152920820e717f889628d4c4793fd38967dbd5`, without changing their look, content or addresses. This repair stays on docs PR 32.

## Sources and causes

Read the full Claude verdict at `4e02594cf77c9af760d7c68ce24322fd0fac8e8b` and job `143070267965` before editing. Export all 45 restored sources with read-only `git show origin/main:src/content/docs/<path>` from the old docs checkout. Its `origin/main` is `72dc5559137e94d9aa86381d6ec6879baf318b37`.

The old Tasks source has three separate search-chip list items. The copied source has literal hyphens inside one paragraph. Collaboration's four steps and lists in Inbox and Keyboard Shortcuts have the same loss. Restore their source boundaries, with a blank line before each list or component body so Oxfmt keeps them. Keep labelled tools-reference lines as newline entities. These remain soft newlines in the resulting paragraph, exactly as in live HTML, rather than adding new paragraphs or visible break markers.

The converter also inserted blank lines around a native div inside a list item. That detached its content into a code block. Native li, dt and dd content acquired paragraph wrappers that the MDX source never had. Preserve the div's original position and render single-paragraph native children as phrasing content. Keep fences and inline code untouched.

The existing reader's TabItem renderer emitted a label paragraph and every panel as a stacked section. Retain its registry entry but emit a labelled tab list and initially hidden panels. The reader renders those panels through the installed Foldkit Tabs component. Its state and messages stay in the existing reader model and update path. Keep the tab bundle outside the model module so server-side ReaderFlags imports do not start the UI component. New tab styling uses the docs tokens in StyleX, not Foldkit's appearance.

The callout renderer treated one-line MDX children as paragraphs and styled every title like an inline Note. Mark the copied one-line callouts explicitly, preserve their inline children, and give other callouts their content wrapper, block title, icon and original spacing. StyleX values and icon paths come from the live Starlight stylesheet and HTML. Link-card titles and descriptions use non-paragraph wrappers, as live does.

The one restored Markdown page is not MDX on live. Preserve its literal import text and unstyled native content rather than executing its component-looking tags. Do not introduce the invisible Card attribute titles as new visible headings.

## Live audit

Capture all 45 articles with curl and compare the ordered sequence of p, li, h2, h3, table, pre and callout blocks. Exclude tab-list navigation, heading-link chrome, table internals and code-line internals. Keep every tab panel in this structural comparison, including hidden panels.

```sh
node apps/site/scripts/docs-block-audit.ts .rat/docs-blocks.json
pnpm --filter @hypertask-docs/site exec vitest run test/docs-block-parity.test.ts
```

The capture script saves the full HTML under `.rat/layout/live`. The committed fixture is `apps/site/test/fixtures/docs-blocks.json`. It was recaptured at approximately `2026-12-01T23:54Z`. The first audit fails on 15 pages. The repaired audit passes across all 45. Forty-four sequences match exactly. Tasks omits only live's erroneous repeated-frontmatter H2, the exception already accepted in the verifier's comment. The test removes just that first captured block before comparing Tasks.

During the audit, the live MCP reference changed from schema `743837483c00` with 22 tools to `cea8e0c4373e` with 24 tools. A second capture caught the two new tool sections. Fetch the old docs repository into this clone, without writing its checkout, and copy `src/content/docs/api/tools-reference.mdx` at `22b3f8ed1fa95dd3640020fe0be24b33e231c414`. Reapply the newline-preserving copy conversion and refresh the live fixture. No tool descriptions are authored by hand.

## Final reference fixture refresh

The restored reference already contains all 24 tools from old docs commit `22b3f8ed1fa95dd3640020fe0be24b33e231c414`. Refresh its search-corpus Markdown and its section in the llms-full fixture from that same source. The block fixture already captures the 24-tool page. Preserve the copied page's newline entities and formatting.

The finishing shell cannot find `pnpm` because its PATH omits `/home/valentin/.local/bin`. Report this setup fault before adding that existing directory to this command's PATH. Do not change the shared environment or install another package manager.

## Focused proof

Run each touched test file separately, without a build or test lifecycle script:

- `pnpm --filter @hypertask-docs/site exec vitest run test/docs-content-converter.test.ts` passes 17 tests. It checks labelled-line preservation, literal code bytes and inline callout structure.
- `pnpm --filter @hypertask-docs/site exec vitest run test/docs-block-parity.test.ts` passes the full restored-page block comparison.
- `pnpm --filter @hypertask-docs/web exec vitest run test/docs-tabs.scene.test.ts` passes the compiler-to-reader interaction test. Initial HTML shows only the first client panel. Click, ArrowRight and Home change the selected tab and visible panel through Foldkit.
- Disable the reader's interactive-tabs branch temporarily. The new scene fails because Claude Code has no click handler. Restore it and the scene passes.
- `pnpm --filter @hypertask-docs/web exec vitest run test/reader-body-document.test.ts` passes 6 tests, including generated attribute round trips with aria-selected. That property caught an empty-class attribute being dropped during styling; preserve original attributes before adding StyleX classes.
- Changed-file Oxlint, changed-file Oxfmt and `git diff --check` pass.
- `pnpm git-snapshot` runs after the code commit. Commit its refreshed snapshot separately, last.
- All four `startup:check` ceilings pass. Mischief static startup is 1,109,760 bytes against 1,114,000. LearnFeedbackAuth is 618,626, Workshop is 731,850 and TurboCache is 475,734. No ceiling changes.

Modern Web Guidance searches used `accessible tabs` and `HTML paragraphs lists`. Retrieved guides are `tabs` and `html`. Use the installed Foldkit tab implementation instead of adding a focusgroup polyfill or a second DOM-managed state store. Browser screenshots, pixel parity and link differences remain for the GitHub verifier. The block audit and scene are not claimed as browser proof.

## Unrelated capability timeout

Job `143070267965` fails `packages/capability/test/execute-failure.test.ts:157` after 5,055 ms against its existing 5,000 ms test limit. It starts two Node subprocesses to check CLI exit codes. This PR changes no capability source, capability dependency, lockfile, shared test configuration or workflow.

The test blob is `7f0a3d079f42de0e966096ffbdd4020f8922017c` at both PR head and `origin/main`. Main CI run `46757030555`, job `143035277001`, passes the same test in 2,764 ms at `82fdaeb0f60c9c47ee61679dd7cad4c68b8b93ca`. The capability manifest depends only on Effect. There is no dependency from it to the docs app. This is an unrelated intermittent base-test timeout. No timeout or test is changed.

## Faults for the orchestrator's Rat Stack board

Record these setup faults before their workarounds:

- Frozen install fails in prepare because Lefthook conflicts with the server's global `core.hooksPath`. A frozen retry with `--ignore-scripts` succeeds. Do not change the shared Git setting.
- Workspace exports point to absent dist files in a fresh clone. Initial focused tests and the snapshot cannot load them. Use ignored local dist-to-src links and a local Node resolver for the permitted commands. No compiler or manifest changes.
- Full docs-repository history lacks pinned upstream source objects. Fetch Rat Stack main and detached pins `4019cffbcbdb282d6f006854ff5b1f26d3b407e0` and `72306d84e9b57f068f8e293c0d2f0c7b934338e1`, without changing any content pin. The permitted snapshot command then generates the content needed by the reader test and startup harness.
- The verifier's ticket display searches only for HTPR numbers and reports HYST titles as missing. Leave the workflow fenced and retain the required HYST title.

The rules that changed the repair are find-the-cause-first, which separated damaged source from renderer defects; tests-detect-broken-behavior, which added actual structure and interaction checks; and check-the-actual-artifact, which keeps GitHub browser proof distinct from local focused proof. No helper, other provider, board command, full test suite, typecheck, standalone build, dev server, deploy, Cloudflare, Alchemy or wrangler command runs.
