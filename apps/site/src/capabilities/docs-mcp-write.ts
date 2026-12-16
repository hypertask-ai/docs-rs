import { implement } from "@hypertask-docs/capability/implement";
import {
  DocsMcpWriteError,
  deletePageContract,
  triggerDeployContract,
  updateSidebarConfigContract,
  writePageContract,
} from "@hypertask-docs/core/docs-mcp-write-contracts";
import type { DocsMcpWriteToolResult as DocsMcpToolResult } from "@hypertask-docs/core/docs-mcp-write-contracts";
import { Effect, Option } from "effect";

import { DocsMcpWriteAccess } from "../docs-mcp-write-access.js";
import type { DocsMcpWriteTool } from "../docs-mcp-writer.js";

const titlePattern = /^title:\s*(?<value>.+)$/mu;

const extensionPattern = /\.(?:mdx?|md)$/u;

const quotePattern = /^["']|["']$/gu;

const writeRefusal: DocsMcpToolResult = {
  content: [{ text: "not a docs editor", type: "text" }],
  isError: true,
};

const textResult = (text: string): DocsMcpToolResult => ({
  content: [{ text, type: "text" }],
});

const errorResult = (text: string): DocsMcpToolResult => ({
  content: [{ text, type: "text" }],
  isError: true,
});

const authorizeWrite = (tool: DocsMcpWriteTool) =>
  Effect.serviceOption(DocsMcpWriteAccess).pipe(
    Effect.flatMap((access) =>
      Option.isNone(access)
        ? Effect.succeed(false)
        : access.value.authorize(tool)
    )
  );

const writerUnavailable = () =>
  new DocsMcpWriteError({
    cause: "DocsMcpWriter is not configured",
    message: "Docs MCP writes are not configured.",
    path: "docs-mcp-writer",
    reason: "configuration",
  });

const requireWriter = Effect.gen(function* loadDocsMcpWriter() {
  const { DocsMcpWriter } = yield* Effect.promise(
    () => import("../docs-mcp-writer.js")
  );

  const writer = yield* Effect.serviceOption(DocsMcpWriter);

  if (Option.isNone(writer)) {
    return yield* Effect.fail(writerUnavailable());
  }

  return writer.value;
});

const normalizedPagePath = (path: string, content: string) => {
  if (!content.includes("import ") || path.endsWith(".mdx")) {
    return path;
  }

  const mdxPath = path.replace(/\.md$/u, ".mdx");

  return mdxPath.endsWith(".mdx") ? mdxPath : `${mdxPath}.mdx`;
};

const mdxProblemsResult = (
  path: string,
  problems: readonly string[]
): DocsMcpToolResult => {
  const text = `${problems.map((problem) => `${path}:${problem}`).join("\n")}\ncheck-mdx: ${problems.length} problem(s) would break the docs build. Nothing was saved; fix the lines above and save again.`;

  return errorResult(text);
};

const pageTitle = (path: string, content: string) => {
  const title = titlePattern.exec(content)?.groups?.value;

  return title === undefined ? path : title.replaceAll(quotePattern, "");
};

export const writePage = implement(
  writePageContract,
  ({ commit_message, content, path }) =>
    Effect.gen(function* handleWritePage() {
      const allowed = yield* authorizeWrite("write_page");

      if (!allowed) {
        return writeRefusal;
      }

      const pagePath = normalizedPagePath(path, content);

      if (pagePath.endsWith(".mdx")) {
        const { validateMdxPage } = yield* Effect.promise(
          () => import("../docs-mcp-mdx-rules.js")
        );

        const problems = validateMdxPage(content);

        if (problems.length > 0) {
          return mdxProblemsResult(pagePath, problems);
        }
      }

      const writer = yield* requireWriter;
      const message = commit_message ?? `docs: update ${pagePath}`;
      const outcome = yield* writer.writePage(pagePath, content, message);
      const title = pageTitle(pagePath, content);
      const slug = pagePath.replace(extensionPattern, "");

      let text = outcome.created
        ? `Created new page: ${pagePath}`
        : `Updated page: ${pagePath}`;

      if (outcome.created) {
        text += `\n\nNew page created. Add to sidebar in astro.config.mjs if needed.`;
        text += `\nSlug: '${slug}'`;
        text += `\nTitle: '${title}'`;
        text += `\nUse update_sidebar_config to add it, or trigger_deploy to rebuild.`;
      }

      text += `\n\nCommitted to GitHub: "${message}"`;
      text += `\nRun trigger_deploy to publish changes to docs.hypertask.ai`;

      return textResult(text);
    })
);

export const deletePage = implement(
  deletePageContract,
  ({ commit_message, page }) =>
    Effect.gen(function* handleDeletePage() {
      const allowed = yield* authorizeWrite("delete_page");

      if (!allowed) {
        return writeRefusal;
      }

      const writer = yield* requireWriter;
      const resolved = yield* writer.resolvePagePath(page);

      if (Option.isNone(resolved)) {
        return textResult(`Error: Page '${page}' not found.`);
      }

      const message = commit_message ?? `docs: delete ${resolved.value}`;
      const deleted = yield* writer.deletePage(resolved.value, message);

      if (!deleted) {
        return textResult(`Error: Could not delete '${resolved.value}'.`);
      }

      return textResult(
        `Deleted ${resolved.value}. Remember to remove it from the sidebar config.\nRun trigger_deploy to publish changes.`
      );
    })
);

export const updateSidebarConfig = implement(
  updateSidebarConfigContract,
  ({ commit_message, content }) =>
    Effect.gen(function* handleUpdateSidebarConfig() {
      const allowed = yield* authorizeWrite("update_sidebar_config");

      if (!allowed) {
        return writeRefusal;
      }

      const writer = yield* requireWriter;
      const message = commit_message ?? "docs: update sidebar config";

      yield* writer.updateSidebarConfig(content, message);

      return textResult(
        `Updated astro.config.mjs. Committed: "${message}"\nRun trigger_deploy to publish changes.`
      );
    })
);

export const triggerDeploy = implement(triggerDeployContract, () =>
  Effect.gen(function* handleTriggerDeploy() {
    const allowed = yield* authorizeWrite("trigger_deploy");

    if (!allowed) {
      return writeRefusal;
    }

    const { docsPublishWorkflow } = yield* Effect.promise(
      () => import("../docs-mcp-writer.js")
    );

    const writer = yield* requireWriter;

    yield* writer.triggerDeploy();

    return textResult(
      `Deploy triggered! The ${docsPublishWorkflow} GitHub Actions workflow is publishing docs.hypertask.ai from the latest GitHub commit.`
    );
  })
);

export const docsMcpWriteCapabilities = [
  deletePage,
  triggerDeploy,
  updateSidebarConfig,
  writePage,
] as const;
