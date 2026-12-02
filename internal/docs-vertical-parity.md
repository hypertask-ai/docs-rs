# Docs vertical spacing

Valentin's goal is to rebuild hypertask.ai, docs.hypertask.ai, and help.hypertask.ai on the pinned Rat Stack without changing their look or content. HYST-18 corrects accumulated spacing differences in the docs reader.

## Reference and scope

The reference is the live `/features/agents/` and `/getting-started/quickstart/` pages, measured on 2026-12-02 at 1440 and 390 CSS pixels. The comparison is the published `/ratstack` preview. The branch starts at `baef6274239a4f68e6e5912653d8ec385e790a2e`.

The earlier screenshot baseline is [parity run 46813956566](https://github.com/hypertask-ai/docs-rs/actions/runs/46813956566). Its images remain outside this clone in `/tmp/ratstack/work/docs-vertical-art/parity-46813956566/images`.

The measured live styles are the authority. `docs.css` keeps the existing reader selectors. `docs-content.stylex.ts` owns the callout icon and tab recipes. The fixture `apps/web/test/fixtures/docs-main/vertical.json` records live heading offsets relative to the first h2, so unrelated header changes do not conceal or create accumulated content drift. This worker is the only writer in this clone. No content source changes.

The live stylesheets used were:

- `https://docs.hypertask.ai/_astro/middleware.Duse0fpq.css`, SHA-256 `b5c12f2575969d30791f8758f93b5abec91ad72d2fb624b11b6c4ce35ca21b07`.
- `https://docs.hypertask.ai/_astro/ec.v4551.css`, SHA-256 `3a5b919ac33d8d19bb5dde4662a0e287ec71991605b307e1eb9d1762c68f64a3`.
- `https://docs.hypertask.ai/_astro/Code.BZUu6Vab.css` for the steps and tabs.

## Cause

Changing h2 margins, paragraph spacing, or ordinary list item spacing would be wrong. Their computed values already match. Desktop h2 wrappers use 52.5 px top margins after other blocks, mobile wrappers use 43.5 px, paragraphs use 16 px, and adjacent list items use 4 px.

Code blocks lacked the live 16 px preceding gap. Their padding was also 14 px instead of 12 px per side vertically. Expressive Code adds an outer 1 px frame around an inner 1 px border. Terminal frames omit the inner top border. The existing plain pre representation now reserves the same combined border thickness. A one-line terminal block is 49.75 px tall. A one-line ordinary block is 50.75 px tall.

Tip and caution icons were 18 px instead of 23.984375 px. The live icon uses `font-size: 1.333em` and `width` and `height` of `1em`. That makes its title row 23.984375 px tall rather than 21.59375 px. The title's existing weight of 600 already matches. Notes retain their smaller inline title.

The generated table wrapper and the table both had a 16 px top margin. The wrapper now owns that gap. The live table uses separate borders and inherits wrapping from its surrounding list. At 390 px the quickstart header wraps, producing a 267 px table instead of 241 px. At 1440 px it remains 215 px tall.

Step items counted their 1 px bottom padding outside their minimum height. The live items use border-box sizing. The first child's 1 px bottom margin also comes from Starlight's baseline adjustment.

The tab labels used different line height, padding, and wrapping. The live labels use a 1.2 line height, 0.275rem by 1.25rem padding, a 2 px underline shadow, and a shared 2 px bottom border. The tab list is 29.96875 px tall on desktop and 49.15625 px tall on mobile. The reader now keeps those dimensions without changing tab behavior.

## Experiments and results

A read-only Playwright probe opened both live pages and their published previews, waited for `document.fonts.ready`, and read `getComputedStyle` and `getBoundingClientRect`. Text came from the browser DOM, not regular-expression tag stripping.

Before changes, the first displaced agents heading, `Agent status`, was 13 px too high at both widths. The last h2 was 22.5625 px too high. Quickstart's last h2 was 34.359375 px too high on desktop and 80.546875 px too high on mobile.

Applying the measured CSS overrides to the published preview aligned all 26 h2 positions and all 10 h3 positions exactly across the four page and width combinations. Maximum measured heading difference was 0 CSS px. This was a browser-only experiment on published artifacts, not a build or a screenshot-diff verdict for this PR.

The same experiment on downloaded HTML and CSS also matched after preserving the HTML doctype. Omitting the doctype creates quirks mode and incorrectly shortens desktop heading rows by 6 px. The new built-page test preserves standards mode and loads the built Mono font files.

The focused regression command was:

```sh
pnpm --filter @hypertask-docs/web exec vitest run test/docs-vertical.test.ts
```

It ran against downloaded, unchanged published-preview HTML, CSS, and fonts placed in the ignored `apps/web/dist/client` directory. All four cases failed on the intended geometry assertion. Agents failed with a 13 px discrepancy. Quickstart failed with 16 px on desktop and 10 px on mobile at its first displaced h2. No local build ran.

The test will read this PR's actual built artifacts in GitHub. It checks every h2 and h3 offset within 2 px, code padding and borders, callout icon and title height and weight, and table height and border collapse. A successful test against this PR's build remains unverified locally because builds are forbidden here.

## Checks and setup faults

Report these setup faults on the Hypertask Rat Stack board through the orchestrator. This worker has no board login.

- The shell PATH has no `pnpm`. The global installation is pnpm 12.18.0 with Node 22.23.5, not the repo pins. Its first install rejected the git dependency's build permission. Using Node 24.18.0 and pnpm 11.3.0 resolved that version mismatch without changing the repository.
- The pinned install's `prepare` step patched TypeScript but failed at `lefthook install` because the host has a global `core.hooksPath`. No hook path was changed. Repeating the frozen install with `--ignore-scripts` completed dependency metadata after the earlier patch had succeeded.
- The existing `docs-tabs.scene.test.ts` could not start because `@hypertask-docs/core/contracts` points at absent compiled output. The bare `pnpm git-snapshot` command failed for the same reason. A temporary, uncommitted Node resolve hook maps missing workspace outputs to the source paths already declared in their manifests. This permits the explicitly allowed snapshot command without compiling packages. Missing pinned Git objects were fetched with the repo's `pnpm sources:fetch` command.

`pnpm git-snapshot` completed through that source resolver. A repeat after the code commit produced an unchanged `.brain/data/git-snapshot.json`, so there is no snapshot-only diff to commit. Existing learn-coverage warnings were not changed.

Oxfmt and Oxlint run on the changed files. Full builds, the full test suite, typecheck, the dev server, deployment, and Cloudflare operations are skipped by the worker brief. GitHub checks and the independent verifier judge this PR's build. This worker does not wait for them.

## Rules that changed the implementation

`find-the-cause-first` kept the already matching heading and ordinary list spacing unchanged. `tests-detect-broken-behavior` led to tests on built styles and measured positions, with observed failures against the unchanged preview. `check-the-actual-artifact` keeps the browser override experiment separate from verification of this PR's eventual build.

Modern Web Guidance guides used are `typography` and `content-based-styling`. Text remains content-sized, the new tab line height is unitless, and the existing scoped heading `:has()` rules remain unchanged. Exact live typography takes priority over recommendations that would change the site's appearance.
