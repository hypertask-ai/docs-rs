import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { ElementType, parseDocument } from "htmlparser2";

import { renderSvxMarkdown } from "../scripts/component-registry.ts";
import { docsPageSourceText } from "../scripts/docs-content.ts";
import { renderMarkdownHtml } from "../scripts/markdown-html.ts";

const Page = Schema.Struct({
  blocks: Schema.Array(Schema.String),
  route: Schema.String,
  source: Schema.String,
});

const tags = new Set(["p", "li", "h2", "h3", "table", "pre"]);

it.effect("preserves the live block sequence of every restored article", () =>
  Effect.gen(function* compareArticleBlocks() {
    const fs = yield* FileSystem.FileSystem;

    const pages = yield* fs
      .readFileString("test/fixtures/docs-blocks.json")
      .pipe(
        Effect.flatMap(
          Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Page)))
        )
      );

    const mismatches: string[] = [];

    for (const page of pages) {
      const source = yield* fs.readFileString(`../../${page.source}`);

      const html = renderMarkdownHtml(
        renderSvxMarkdown(docsPageSourceText(page.source, source), "human"),
        { rawHtmlParagraphs: false, sourcePath: page.source }
      );

      const blocks: string[] = [];

      const walk = (
        node: ReturnType<typeof parseDocument>["children"][number]
      ): void => {
        if (node.type !== ElementType.Tag) {
          return;
        }

        if (node.attribs.role === "tablist") {
          return;
        }

        if (node.name === "aside") {
          blocks.push("callout");
        } else if (tags.has(node.name)) {
          blocks.push(node.name);
        }

        if (node.name === "pre" || node.name === "table") {
          return;
        }

        for (const child of node.children) {
          walk(child);
        }
      };

      for (const node of parseDocument(html).children) {
        walk(node);
      }

      const expected =
        page.route === "features/tasks" ? page.blocks.slice(1) : page.blocks;

      if (JSON.stringify(blocks) !== JSON.stringify(expected)) {
        const index = blocks.findIndex((block, i) => block !== expected[i]);
        mismatches.push(
          `${page.route}: live ${page.blocks.length}, reader ${blocks.length}, first difference ${index}`
        );
      }
    }

    expect(mismatches).toEqual([]);
  }).pipe(Effect.provide(NodeServices.layer))
);
