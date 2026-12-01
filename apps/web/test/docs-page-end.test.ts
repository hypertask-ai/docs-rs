// @effect-diagnostics-next-line nodeBuiltinImport:off -- The docs end fixtures are committed next to the test and read once at module evaluation.
import { readdirSync, readFileSync } from "node:fs";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import { renderToString } from "foldkit/experimental/server";

import {
  docsContentsItems,
  docsFooterText,
  docsPageLinkHrefs,
  docsPaginationItems,
  docsPaginationLinkTexts,
} from "../../site/test/docs-page-end-items.ts";
import { init } from "../src/client/reader/init.js";
import { ReaderFlags } from "../src/client/reader/model.js";
import type { ReaderPageFlags } from "../src/client/reader/model.js";
import { docsNormalizedPath } from "../src/features/docs-page-order.js";
import { view } from "../src/features/reader-subviews-client.js";
import { readerFlagsFixture } from "./reader-fixture.js";

const DocsEndFixtureSchema = Schema.Struct({
  contents: Schema.Array(
    Schema.Struct({ href: Schema.String, text: Schema.String })
  ),
  footerText: Schema.String,
  kind: Schema.String,
  pagination: Schema.Array(
    Schema.Struct({
      href: Schema.String,
      label: Schema.String,
      rel: Schema.String,
      text: Schema.String,
    })
  ),
  path: Schema.String,
  title: Schema.String,
  url: Schema.String,
});

type DocsEndFixture = typeof DocsEndFixtureSchema.Type;

const fixtureDirectory = new URL("fixtures/docs-page-end/", import.meta.url);

const fixtures: readonly DocsEndFixture[] = readdirSync(fixtureDirectory)
  .filter((file) => file.endsWith(".json"))
  .toSorted()
  .map((file) =>
    Schema.decodeUnknownSync(Schema.fromJsonString(DocsEndFixtureSchema))(
      readFileSync(new URL(file, fixtureDirectory), "utf-8")
    )
  );

const docsFlags = (fixture: DocsEndFixture): ReaderPageFlags => ({
  ...readerFlagsFixture,
  blocks: [],
  bodyNodes: Option.none(),
  heading: fixture.title,
  page: {
    ...readerFlagsFixture.page,
    metadata: {
      ...readerFlagsFixture.page.metadata,
      canonicalPath: fixture.path,
      title: `${fixture.title} | Hypertask Docs`,
    },
    path: docsNormalizedPath(fixture.path),
  },
  references: Option.some({
    anchors: fixture.contents.map((row) => ({
      id: row.href.replace(/^#/u, ""),
      text: row.text,
    })),
    backlinks: [],
    inboundCounts: {},
  }),
});

const renderDocsPage = (fixture: DocsEndFixture) =>
  Effect.gen(function* renderPage() {
    const rendered = yield* renderToString(
      { Flags: ReaderFlags, init, view },
      { flags: docsFlags(fixture), isHydratable: false }
    );

    return rendered.html;
  }).pipe(Effect.provide(NodeServices.layer));

for (const fixture of fixtures) {
  it.effect(
    `DocsPageEnd ${fixture.kind}: the contents list, previous and next, and the footer match ${fixture.url}`,
    () =>
      Effect.gen(function* pageEnd() {
        const html = yield* renderDocsPage(fixture);

        const contents = docsContentsItems(html);

        expect(
          contents.map(({ href, text }) => ({ href, text })),
          "contents rows in order with their targets"
        ).toEqual(fixture.contents);

        expect(
          contents.filter((item) => item.current).map((item) => item.href),
          "the first contents row is the current one on a static page"
        ).toEqual(
          fixture.contents.length === 0 ? [] : [fixture.contents[0]?.href]
        );

        expect(
          docsPaginationItems(html),
          "previous and next labels, targets and order"
        ).toEqual(fixture.pagination);

        expect(docsFooterText(html)).toBe(fixture.footerText);

        if (fixture.pagination.length > 0) {
          expect(html.indexOf("docs-pagination")).toBeGreaterThan(-1);
          expect(html.indexOf("docs-pagination")).toBeLessThan(
            html.indexOf("docs-footer-note")
          );
        }
      })
  );
}

it.effect(
  "DocsPageEndPaginationText: previous and next read as two words, the direction and the page title, as the old site writes them",
  () =>
    Effect.gen(function* paginationText() {
      for (const fixture of fixtures.filter(
        (row) => row.pagination.length > 0
      )) {
        const html = yield* renderDocsPage(fixture);

        expect(
          docsPaginationLinkTexts(html),
          `${fixture.url} previous and next link text`
        ).toEqual(fixture.pagination.map((row) => `${row.text} ${row.label}`));
      }
    })
);

const templateLinks = new Set([
  "/learn",
  "/glossary",
  "/log",
  "/resources/peers",
  "/llms.txt",
  "/openapi.json",
  "https://github.com/joelhooks/rat-stack",
]);

it.effect(
  "DocsPageEndChrome: the page carries no Rat Stack template links, because the old site has none",
  () =>
    Effect.gen(function* chromeLinks() {
      for (const fixture of fixtures) {
        const html = yield* renderDocsPage(fixture);

        const hrefs = docsPageLinkHrefs(html);

        expect(
          hrefs.filter((href) => templateLinks.has(href)),
          `${fixture.url} template links`
        ).toEqual([]);
      }
    })
);
