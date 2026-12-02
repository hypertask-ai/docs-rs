import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, FileSystem, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { DomUtils, ElementType, parseDocument } from "htmlparser2";

const tags = new Set(["p", "li", "h2", "h3", "table", "pre"]);

NodeRuntime.runMain(
  Effect.gen(function* captureLiveArticleBlocks() {
    const fs = yield* FileSystem.FileSystem;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    const pages = yield* fs
      .readFileString("apps/site/test/fixtures/docs-blocks.json")
      .pipe(
        Effect.flatMap(
          Schema.decodeUnknownEffect(
            Schema.fromJsonString(
              Schema.Array(Schema.Struct({ source: Schema.String }))
            )
          )
        )
      );

    const records: { blocks: string[]; route: string; source: string }[] = [];

    yield* fs.makeDirectory(".rat/layout/live", { recursive: true });

    for (const { source } of pages) {
      const route = source
        .replace("apps/site/content/docs/", "")
        .replace(/\.mdx?$/u, "");

      const html = yield* spawner.string(
        ChildProcess.make("curl", [
          "--fail",
          "--silent",
          "--show-error",
          "--location",
          `https://docs.hypertask.ai/${route}/`,
        ])
      );

      yield* fs.writeFileString(
        `.rat/layout/live/${route.replaceAll("/", "-")}.html`,
        html
      );

      const document = parseDocument(html);

      const article = DomUtils.findOne(
        (node) =>
          (node.attribs.class ?? "")
            .split(/\s+/u)
            .includes("sl-markdown-content"),
        document.children,
        true
      );

      const blocks: string[] = [];

      const walk = (node: (typeof document.children)[number]): void => {
        if (node.type !== ElementType.Tag) {
          return;
        }

        const classes = (node.attribs.class ?? "").split(/\s+/u);

        if (
          classes.some((value) =>
            ["tablist-wrapper", "sl-anchor-link"].includes(value)
          )
        ) {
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

      if (article === null) {
        return yield* Effect.die(new Error(`No article at ${route}`));
      }

      walk(article);
      records.push({ blocks, route, source });
      yield* Console.log(`${route}: ${blocks.length} blocks`);
    }

    yield* fs.writeFileString(
      process.argv[2] ?? ".rat/docs-blocks.json",
      `${JSON.stringify(records, null, 2)}\n`
    );

    return yield* Effect.void;
  }).pipe(Effect.provide(NodeServices.layer))
);
