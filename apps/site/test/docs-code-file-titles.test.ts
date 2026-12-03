import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { renderSvxMarkdown } from "../scripts/component-registry.ts";
import { docsPageSourceText } from "../scripts/docs-content.ts";
import { renderMarkdownHtml } from "../scripts/markdown-html.ts";

it.effect(
  "shows a leading file comment on the agent SDK page as the fence title",
  () =>
    Effect.gen(function* agentSdkFenceTitles() {
      const fs = yield* FileSystem.FileSystem;
      const sourcePath = "apps/site/content/docs/mcp/agent-sdk.mdx";
      const source = yield* fs.readFileString(`../../${sourcePath}`);

      const html = renderMarkdownHtml(
        renderSvxMarkdown(docsPageSourceText(sourcePath, source), "human"),
        { rawHtmlParagraphs: false, sourcePath }
      );

      expect(html).not.toContain("// server.ts");
      expect(html).toContain('<span class="title">server.ts</span>');
      expect(html).not.toContain("// templates/replyOnly.ts");
      expect(html).toContain(
        '<span class="title">templates/replyOnly.ts</span>'
      );
      expect(html).toContain(
        '<span class="title">templates/ticketWorker.ts</span>'
      );
      expect(html).toContain(
        '<span class="title">templates/scheduledBot.ts</span>'
      );
    }).pipe(Effect.provide(NodeServices.layer))
);

it.effect(
  "keeps the scheduling page shebang and titles its script blocks",
  () =>
    Effect.gen(function* schedulingFenceTitles() {
      const fs = yield* FileSystem.FileSystem;
      const sourcePath = "apps/site/content/docs/mcp/scheduling.mdx";
      const source = yield* fs.readFileString(`../../${sourcePath}`);

      const html = renderMarkdownHtml(
        renderSvxMarkdown(docsPageSourceText(sourcePath, source), "human"),
        { rawHtmlParagraphs: false, sourcePath }
      );

      expect(html).not.toContain(
        "# /home/you/hypertask-cron/weekly-summary.sh"
      );
      expect(html).toContain(
        '<span class="title">/home/you/hypertask-cron/weekly-summary.sh</span>'
      );
      expect(html).toContain(
        '<span class="title">/home/you/hypertask-cron/next-task-handler.sh</span>'
      );
      expect(html).toContain("#!/bin/bash");
      expect(html).toContain('<span class="sr-only">Terminal window</span>');
    }).pipe(Effect.provide(NodeServices.layer))
);
