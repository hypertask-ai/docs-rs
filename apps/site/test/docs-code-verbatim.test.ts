import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { renderSvxMarkdown } from "../scripts/component-registry.ts";
import { docsPageSourceText } from "../scripts/docs-content.ts";
import { renderMarkdownHtml } from "../scripts/markdown-html.ts";

const sourcePath = "apps/site/content/docs/mcp/agent-webhooks.mdx";

const liveLines = [
  `    "events": ["comment.mention", "task.assigned", "task.unassigned", "comment.created", "task.updated", "task.created"]`,
  `app.post("/hypertask", express.raw({ type: "application/json" }), (req, res) => {`,
  `  if (!secret || !Buffer.isBuffer(rawBody) || !Number.isFinite(timestampSeconds) ||`,
];

it.effect("renders a docs fence with the source text unchanged", () =>
  Effect.gen(function* verbatimFence() {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`../../${sourcePath}`);

    const rewritten = liveLines.filter((line) => !source.includes(line));

    expect(rewritten).toEqual([]);

    const html = renderMarkdownHtml(
      renderSvxMarkdown(docsPageSourceText(sourcePath, source), "human"),
      { rawHtmlParagraphs: false, sourcePath }
    );

    const unrendered = liveLines.filter((line) => !html.includes(line));

    expect(unrendered).toEqual([]);
  }).pipe(Effect.provide(NodeServices.layer))
);
