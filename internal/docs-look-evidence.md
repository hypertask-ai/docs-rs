# Docs look evidence

Valentin's goal is to rebuild the three Hypertask sites on the pinned Rat Stack without changing their look or content. This unit corrects the docs typography, content spacing, action wrapping, and the missing changelog word.

## Reference

- Parent ticket HYST-18, formerly HTPR-9125.
- Parity images from run [46802798978](https://github.com/hypertask-ai/docs-rs/actions/runs/46802798978).
- Publish failure from run [46801944142](https://github.com/hypertask-ai/docs-rs/actions/runs/46801944142). The changelog index was missing `protected`.
- Live `/features/agents/` and `/getting-started/quickstart/` were read in Chromium at 390 and 1440 pixels. The live stylesheet was `/_astro/middleware.Duse0fpq.css`; step styles came from `/_astro/Code.BZUu6Vab.css`.
- Modern web guides used were `typography` and `css-layout`.

## Observed behavior

The live body declares IBM Plex Sans followed by sans-serif and the Starlight system stack, but loads no IBM Plex Sans font. It declares Newsreader for the serif headings but loads no Newsreader font either. Only IBM Plex Mono appears in its font set. Keeping those declared families without the extra downloads preserves the live fallbacks.

Body chrome has a 28-pixel line height. Article text is 16/26 pixels. Sidebar links are 14/19.6 pixels. Contents links are 13/16.25 pixels. Code blocks are 13/22.75 pixels. Letter spacing is normal outside the headings and kicker.

The article starts at x=16 with width 358 on mobile, and x=344 with width 720 on desktop. Paragraphs and lists use top margins, not bottom margins. Normal lists have 40 pixels of indentation. Steps have their own 44-pixel indentation.

The supplied screenshots and live computed styles both show right alignment for the action bar. At 390 pixels the first three buttons share a row and the markdown button occupies the second row. This contradicts the brief's left-alignment description. The change preserves the observed live alignment and fixes the width and font that caused different wrapping.

The missing changelog word comes from Cloudflare serving the source email as `[email protected]` in its email protection markup, which the browser decodes back to the address with `email-decode.min.js`. The publish check now reads that markup as no page content, so the comparison no longer demands the placeholder word, and the changelog index shows the email address its source summary carries.

## Checks and limits

- `pnpm --dir apps/site exec vitest run test/docs-changelog-pages.test.ts` failed both tests with the original renderer, then passed both with the change.
- `pnpm --dir apps/web exec vitest run test/docs-look.test.ts` failed all four checks against downloaded published main HTML and CSS, at the expected font mismatch. Those files were downloaded, not built locally.
- Browser-injected CSS checks against the published preview matched the live agents paragraph, first heading, and first list positions at both widths. These are experiments, not proof of this branch's built output.
- The built-CSS tests use the emitted pages and stylesheets in Chromium. The GitHub runner supplies the build and installed Chrome. They cover fonts, line heights, letter spacing, paragraph and list margins, column edges, and action wrapping on both requested pages at both widths.
- Oxfmt passed on every changed source, test, and evidence file. Oxlint with type-aware rules passed on the six changed TypeScript files. `git diff --check` passed.
- No local build, full test suite, typecheck, development server, deployment, Cloudflare command, or independent agent ran. No checks will be awaited after pushing.

## Setup faults for the orchestrator

`pnpm` was absent from PATH. The installed corepack pnpm entry worked. The permitted frozen install installed dependencies and patched TypeScript, then failed because Lefthook refused the pre-existing global `core.hooksPath`. A clone-local hooks path also failed and was removed. A frozen install with `--ignore-scripts` completed the dependency bookkeeping so formatters, lint, and focused tests could run. No global setting or repository fence file changed. These setup faults should be filed on the Rat Stack board by the orchestrator.
