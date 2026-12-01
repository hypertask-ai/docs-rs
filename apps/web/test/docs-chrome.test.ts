import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Option, Schema } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { compileReaderBody } from "../../site/scripts/reader-body-document.ts";
import { docsChromeItems } from "../../site/test/docs-chrome-items.ts";
import { ReaderBlock } from "../src/client/reader-document.js";
import { init } from "../src/client/reader/init.js";
import { ReaderFlags } from "../src/client/reader/model.js";
import type { ReaderPageFlags } from "../src/client/reader/model.js";
import { view } from "../src/features/reader-subviews-client.js";
import {
  renderDocument,
  withReaderHead,
} from "../src/server/reader-document.js";
import { withSiteBasePath } from "../src/site-base.js";
import { readerFlagsFixture } from "./reader-fixture.js";

const pageFlags = (path: string, status = 200): ReaderPageFlags => ({
  ...readerFlagsFixture,
  blocks: [],
  heading: "Documentation",
  origin: "https://docs.hypertask.ai",
  page: {
    ...readerFlagsFixture.page,
    metadata: {
      ...readerFlagsFixture.page.metadata,
      canonicalPath: path,
      title: "Documentation | Hypertask Docs",
    },
    path,
    status,
  },
});

const renderPage = (flags: ReaderPageFlags) =>
  renderToString(
    { Flags: ReaderFlags, init, view },
    { flags, isHydratable: false }
  );

it.effect(
  "docs body headings keep inline code, duplicate-title ids and a section link at every heading depth",
  () =>
    Effect.gen(function* bodyHeadingLinks() {
      const body = yield* compileReaderBody(
        '<main><h1>Documentation</h1><h2 id="context-and-projects">Context and projects</h2><h3 id="hypertask_projects"><code>hypertask_projects</code></h3><h4 id="input">Input</h4><h4 id="input-1">Input</h4><h5 id="nested">Nested</h5><h6 id="deepest">Deepest</h6><h3>No fragment id</h3></main>',
        "heading-links"
      );

      const expected = [
        {
          href: "#context-and-projects",
          label: "Section titled “Context and projects”",
          svgCount: 1,
        },
        {
          href: "#hypertask_projects",
          label: "Section titled “hypertask_projects”",
          svgCount: 1,
        },
        { href: "#input", label: "Section titled “Input”", svgCount: 1 },
        { href: "#input-1", label: "Section titled “Input”", svgCount: 1 },
        { href: "#nested", label: "Section titled “Nested”", svgCount: 1 },
        { href: "#deepest", label: "Section titled “Deepest”", svgCount: 1 },
      ];

      for (const path of [
        "/",
        "/api/tools-reference",
        "/cli/commands",
        "/features/reports",
      ]) {
        const rendered = yield* renderPage({
          ...pageFlags(path),
          bodyNodes: Option.some(body.nodes),
        });

        expect(docsChromeItems(rendered.html).headingLinks, path).toEqual(
          expected
        );
        expect(rendered.html).toContain("<code>hypertask_projects</code>");
      }
    }).pipe(Effect.provide(NodeServices.layer))
);

it.effect(
  "headings that already carry a section link keep that link exactly once",
  () =>
    Effect.gen(function* existingHeadingLinks() {
      const body = yield* compileReaderBody(
        '<main><h1>Documentation</h1><div class="sl-heading-wrapper level-h2"><h2 id="existing">Existing</h2><a class="sl-anchor-link" href="#existing"><span class="sr-only">Section titled “Existing”</span></a></div><h2 id="missing">Missing</h2></main>',
        "existing-heading-links"
      );

      const rendered = yield* renderPage({
        ...pageFlags("/"),
        bodyNodes: Option.some(body.nodes),
      });

      expect(docsChromeItems(rendered.html).headingLinks).toEqual([
        { href: "#existing", label: "Section titled “Existing”", svgCount: 0 },
        { href: "#missing", label: "Section titled “Missing”", svgCount: 1 },
      ]);
    }).pipe(Effect.provide(NodeServices.layer))
);

it.effect(
  "the docs heading decoration leaves non-doc reader bodies unchanged",
  () =>
    Effect.gen(function* templateHeadingLinks() {
      const body = yield* compileReaderBody(
        '<main><h1>Documentation</h1><h2 id="section">Section</h2></main>',
        "non-doc-heading"
      );

      const rendered = yield* renderPage({
        ...pageFlags("/lore/services-capture-dependencies"),
        bodyNodes: Option.some(body.nodes),
      });

      expect(docsChromeItems(rendered.html).headingLinks).toEqual([]);
    }).pipe(Effect.provide(NodeServices.layer))
);

it.effect.prop(
  "block headings link to their original fragment and preserve the accessible title",
  {
    level: Schema.Literals([2, 3, 4]),
    title: Schema.String.check(Schema.isPattern(/^[\u0020-\u007E]{0,60}$/u)),
  },
  ({ level, title }) =>
    Effect.gen(function* blockHeadingLinks() {
      const rendered = yield* renderPage({
        ...pageFlags("/"),
        blocks: [ReaderBlock.Heading({ id: "section", level, title })],
      });

      expect(docsChromeItems(rendered.html).headingLinks).toEqual([
        { href: "#section", label: `Section titled “${title}”`, svgCount: 1 },
      ]);
    }).pipe(Effect.provide(NodeServices.layer))
);

const SidebarFixture = Schema.Array(
  Schema.Struct({
    items: Schema.Array(
      Schema.Struct({ href: Schema.String, label: Schema.String })
    ),
    label: Schema.String,
  })
);

it.effect(
  "the complete sidebar keeps the live group labels, link labels, addresses and order",
  () =>
    Effect.gen(function* liveSidebar() {
      const fs = yield* FileSystem.FileSystem;

      const source = yield* fs.readFileString(
        new URL("fixtures/docs-chrome/sidebar.json", import.meta.url).pathname
      );

      const fixture = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SidebarFixture)
      )(source);

      const expected = fixture.map((group) => ({
        ...group,
        items: group.items.map((item) => ({
          ...item,
          href: withSiteBasePath(item.href),
        })),
      }));

      for (const path of [
        "/",
        "/features/custom-fields",
        "/api/tools-reference",
      ]) {
        const rendered = yield* renderPage(pageFlags(path));

        expect(docsChromeItems(rendered.html).sidebar, path).toEqual(expected);
      }
    }).pipe(Effect.provide(NodeServices.layer))
);

it.effect(
  "home, docs, changelog and error documents load the live floating help widget and Fathom exactly once",
  () =>
    Effect.gen(function* sharedScripts() {
      for (const path of [
        "/",
        "/features/boards",
        "/changelog",
        "/changelog/example",
        "/not-found",
      ]) {
        const flags = pageFlags(path, path === "/not-found" ? 404 : 200);
        const rendered = yield* renderPage(flags);

        const document = renderDocument(withReaderHead(rendered, flags), {
          entryScript: "/assets/reader.js",
          modulePreloads: [],
          stylesheets: [],
        });

        const { scripts } = docsChromeItems(document);

        expect(
          scripts.filter(
            (script) =>
              script.src === "https://help.hypertask.ai/widget/widget.js"
          ),
          path
        ).toEqual([
          {
            "data-mode": "floating",
            defer: "",
            src: "https://help.hypertask.ai/widget/widget.js",
          },
        ]);
        expect(
          scripts.filter(
            (script) => script.src === "https://cdn.usefathom.com/script.js"
          ),
          path
        ).toEqual([
          {
            "data-site": "SSBYTYUQ",
            defer: "",
            src: "https://cdn.usefathom.com/script.js",
          },
        ]);
      }
    }).pipe(Effect.provide(NodeServices.layer))
);
