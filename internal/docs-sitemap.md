# Sitemap publish failure

HYST-143 restores the live docs sitemap under `/ratstack` without changing the smoke check or the zone and domain guard.

## Recorded reproduction

Publish run 46672271409, job 142730439869, built commit `86cbf9e34ecb30b74fa0457e49392ba662c04b40`. The deploy reported no changes. Its smoke check failed because `/ratstack/sitemap-index.xml` answered 404.

Read the job with `gh api repos/hypertask-ai/docs-rs/actions/jobs/142730439869/logs`.

Read-only HTTP requests on 2026-12-01 showed:

- `https://docs.hypertask.ai/sitemap-index.xml` and `/sitemap-0.xml` answer 200 with `Content-Type: application/xml`.
- `https://docs.hypertask.ai/ratstack/ratstack/sitemap-index.xml` answers 200 with `Content-Type: application/xml`. Its sitemap location is `https://ratstack.sh/ratstack/sitemap-0.xml`.
- The live sitemap has the same 695 locations as `apps/web/test/fixtures/docs-addresses/old-addresses.json`.

Commands for the routing reproduction:

```sh
curl -sSI https://docs.hypertask.ai/ratstack/sitemap-index.xml
curl -sSI https://docs.hypertask.ai/ratstack/ratstack/sitemap-index.xml
curl -fsS https://docs.hypertask.ai/ratstack/ratstack/sitemap-index.xml
curl -sSI https://docs.hypertask.ai/sitemap-index.xml
curl -fsS https://docs.hypertask.ai/sitemap-0.xml
```

## Cause and change

The site is Foldkit, not Astro. It already writes sitemap files during reader finalization. Adding an Astro integration would not fix it.

Alchemy's pinned `Workers/Assets.ts` adds Vite's base path to uploaded asset keys. Reader finalization also added that path to sitemap filenames. The doubled live path proves the files were generated and uploaded, rather than skipped because they are XML.

The build now writes both XML files at the asset directory root. Only the URLs inside them carry the base path. Alchemy owns the upload prefix. Explicit `_headers` rules preserve the live XML content type.

The sitemap entries come from `docsPageRoutes` and `readChangelog`, including its legacy entry handling. These existing sources own the docs addresses and changelog ids. The sitemap must not depend on the partial reader slice or include Rat Stack starter pages. Its origin comes from `docsPublishHost`, not the starter reader origin.

## Verification recipe and limits

On GitHub, `apps/web/test/production-bundle.test.ts` builds production with `SITE_BASE_PATH=/ratstack`, reads the emitted sitemap index and its target from disk, and compares every page location against the independently captured live addresses. The existing development build still checks the root mount.

The worker brief forbids local builds, tests, typechecks, servers and deployment. Only formatting, linting, source inspection and read-only HTTP requests run locally.

Local setup faults for the orchestrator: pnpm rejected a linked existing install because its workspace layout differs. Formatting and linting used `--config.verify-deps-before-run=false` with package-level links to the same install, without changing tracked config or running installation. The global commit hook first failed because `pnpm` was not on its PATH. Subsequent commits used the brief's `LEFTHOOK=0` setting to avoid the forbidden local build and test hooks. The production fix remains unverified on Cloudflare until the orchestrator merges and the publish workflow runs its unchanged smoke check.

Fault report for the orchestrator's Hypertask Rat Stack board: the previous publish built and uploaded sitemap files with a doubled base path, the starter origin and the partial reader page list. The worker reported the routing cause before editing code. The orchestrator must file this report because the worker has no board login.
