# Docs reader spacing, second pass

Valentin's goal is to rebuild hypertask.ai, docs.hypertask.ai, and help.hypertask.ai on the pinned Rat Stack with the same look and the same content. HYST-18 closes the accumulated vertical drift the docs parity run still measured after PR 38.

## What was measured

The reference is the live site. The comparison is the published preview at https://docs.hypertask.ai/ratstack, which carries the merge that PR 38 and PR 40 produced. Each measurement opened both pages in Chromium, waited for `document.fonts.ready`, and read `getComputedStyle` and `getBoundingClientRect`. Measures were taken at 1440 and 390 CSS pixels on `/`, `/features/agents/`, `/api/rest-api/`, and `/changelog/2026-11-03-new-sub-task-button-htpr-8250/`.

The live stylesheets read were `https://docs.hypertask.ai/_astro/middleware.Duse0fpq.css` and `https://docs.hypertask.ai/_astro/Code.BZUu6Vab.css`.

## Causes and fixes

- Sidebar group headers were 2.75 px too tall, which pushed every row below them down by 2.75 px per group. The live summary uses a 1.4 line height on its 13 px label and a 20 px caret; the reader used the inherited 1.75 line height and a 16 px caret. `groupLabel` now sets `lineHeight: 1.4` and the caret draws at 20 px. A header is 48 px again and the first link sits 60 px below the sidebar top.
- The paragraph after the "Ask a question about Hypertask…" box lost its live 24 px gap. The live rule is `.ask-help + p`; the reader wraps the link in a `<p>`, so the rule never matched. `docs.css` now also matches `:has(> .ask-help) + p`.
- The card grid under "Choose your interface" had no top margin. The live grid sits 16 px under its heading. `.interface-cards` now sets `margin-top: 16px`.
- The header search box label rendered at 16 px because the StyleX font atom sits in a cascade layer and the plain `button { font: inherit }` reset wins. Live renders 14 px on a 24.5 px line. `.docs-search-label` now sets both, and `.docs-kbd` takes the live `padding: 0 6px`.
- A nested list carried the reader's 16 px top margin even when it opened the list item. Live clears that margin only for a list that starts the item: `/api/rest-api/` has such a list and it sits flush, while the list under "Create your first task." in `/getting-started/quickstart/` follows a paragraph and keeps its 16 px. The rule is `.docs-main li > :is(ul, ol):first-child { margin-top: 0 }`. The earlier draft cleared every nested list and moved "For AI agents (MCP)" on quickstart 15 px up from live.
- The search key row measured 15 px on live at 1440 but 14 px in the docs reader. Live inherits `line-height: normal` on a 12 px IBM Plex Mono key, which lands on 15 px once the font has loaded and 14 px when it has not. `.docs-kbd` sets `line-height: 15px` so the row is 15 px on both paths.
- The page end was 27 px short on every page. Live spaces the previous and next links 96 px below the last block, then keeps 96 px of panel padding and a 27 px gap under the pane before the site footer. The reader used 72 px for the links, then the footer's own 12 px margins. The pagination margin is now 96 px, the pane bottom padding is 96 px at every width (it was 48 px on mobile), and `.docs-layout > .docs-footer-note` carries `margin: 27px 0 0`.

## Result

With those values applied to the published preview, the home, agents, and REST pages match the live document height at both widths with no heading drift:

| Page     | Width | Live | Preview before | Preview with the values |
| -------- | ----- | ---- | -------------- | ----------------------- |
| Home     | 1440  | 1451 | 1400           | 1451                    |
| Home     | 390   | 1785 | 1686           | 1785                    |
| Agents   | 1440  | 4586 | 4559           | 4586                    |
| Agents   | 390   | 6682 | 6607           | 6682                    |
| REST API | 1440  | 6440 | 6429           | 6440                    |
| REST API | 390   | 8585 | 8526           | 8585                    |

The sidebar geometry matched live at every row: group summary 48 px, label line height 18.2 px, caret 20 by 20 px, link 31.59375 px on a 19.6 px line, first link 60 px below the sidebar top.

## Still open

A changelog entry page keeps its own template difference, which is not spacing. The live entry draws a title panel with a 48 px top padding and a separate body panel that starts 24 px in, and the article text begins 333.59 px below the top. The reader draws one flow: the action bar, then the title and body together. That is 73 px shorter on desktop and 120 px on mobile, and it belongs to the changelog entry template rather than this spacing pass. The parity run also counts the highlighted "On this page" item, which is scroll state and is ignored here.

## Checks

`oxfmt` and `oxlint` ran on the changed files. The new test is `apps/web/test/docs-spacing.test.ts`, which reads the built HTML, collects its stylesheets with a DOM parser, and asserts the computed values named above at 390 and 1440: sidebar header and row heights, pagination margin, pane padding, footer margin, search label and key row, the ask help gap, the card grid margin, and nested list margins. Those assertions fail on the base commit.

No build, typecheck, test run, dev server, or deploy ran here. `.brain/data/git-snapshot.json` is unchanged because no `.brain` source changed, and the snapshot only records `.brain` file digests and code queries.

## Guidance used

Modern Web Guidance guides used are `content-based-styling`, `typography` and `css-layout`. The ask help gap uses `:has()` on the paragraph that holds the link, the group label line height is unitless, and the card grid stays CSS grid. The values come from the live stylesheets, so they win over any recommendation that would change the look.
