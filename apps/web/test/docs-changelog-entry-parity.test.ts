import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Option, Schema } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { compileReaderBody } from "../../site/scripts/reader-body-document.ts";
import { prepareReaderSiteInputs } from "../../site/scripts/reader-site-inputs.ts";
import { docsChromeItems } from "../../site/test/docs-chrome-items.ts";
import { docsMainItems } from "../../site/test/docs-main-items.ts";
import { init } from "../src/client/reader/init.js";
import { ReaderFlags } from "../src/client/reader/model.js";
import { buildReaderViewAt } from "../src/features/reader.js";
import { readerFlagsFixture } from "./reader-fixture.js";

const EntryFixture = Schema.Struct({
  path: Schema.String,
  text: Schema.String,
});

it.layer(NodeServices.layer)((test) => {
  for (const id of [
    "2016-08-02-compact-modal-headers-by-default-f247d6",
    "2026-08-13-consistent-modal-header-spacing-0f3afb",
    "2026-08-19-mobile-modals-clear-the-android-status-bar-bfde78",
  ]) {
    test.effect(`the ${id} entry reads exactly like the live page`, () =>
      Effect.gen(function* entryTextParity() {
        const fs = yield* FileSystem.FileSystem;

        const fixture = yield* Schema.decodeUnknownEffect(
          Schema.fromJsonString(EntryFixture)
        )(
          yield* fs.readFileString(
            new URL(`fixtures/changelog-main/${id}.json`, import.meta.url)
              .pathname
          )
        );

        const inputs = yield* prepareReaderSiteInputs;
        const page = inputs.pages.find((item) => item.path === fixture.path);

        expect(page).toBeDefined();

        const body = yield* compileReaderBody(page?.html ?? "", fixture.path);

        for (const basePath of ["", "/ratstack"]) {
          const rendered = yield* renderToString(
            { Flags: ReaderFlags, init, view: buildReaderViewAt({}, basePath) },
            {
              flags: {
                ...readerFlagsFixture,
                blocks: [],
                bodyNodes: Option.some(body.nodes),
                breadcrumb: Option.fromUndefinedOr(body.breadcrumb),
                copyPrompts: [],
                heading: body.heading,
                origin: "https://docs.hypertask.ai",
                page: { ...readerFlagsFixture.page, path: fixture.path },
                references: Option.none(),
              },
              isHydratable: false,
            }
          );

          const main = docsMainItems(rendered.html);

          expect(main.text, basePath).toBe(fixture.text);
          expect(main.links).toContainEqual({
            href: `${basePath}/changelog/`,
            rel: undefined,
            text: "← Back to all",
          });
          expect(docsChromeItems(rendered.html).headingLinks).toEqual([]);
        }
      })
    );
  }

  test.effect(
    "every generated changelog entry has plain section headings",
    () =>
      Effect.gen(function* entryHeadingParity() {
        const inputs = yield* prepareReaderSiteInputs;

        const entries = inputs.pages.filter((page) =>
          page.path.startsWith("/changelog/")
        );

        expect(entries.length).toBeGreaterThan(0);

        for (const entry of entries) {
          expect(docsChromeItems(entry.html).headingLinks, entry.path).toEqual(
            []
          );
        }
      })
  );
});
