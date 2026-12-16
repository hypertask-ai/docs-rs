import { implement } from "@hypertask-docs/capability/implement";
import {
  listPagesContract,
  readPageContract,
  readSidebarConfigContract,
} from "@hypertask-docs/core/docs-mcp-contracts";
import type { DocsMcpToolResult } from "@hypertask-docs/core/docs-mcp-contracts";
import { Effect, Option } from "effect";

import { DocsMcpContentReader, docsMcpPageOf } from "../docs-mcp-reader.js";

const textResult = (text: string): DocsMcpToolResult => ({
  content: [{ text, type: "text" }],
});

const pageNotFound = (page: string) =>
  textResult(
    `Error: Page '${page}' not found. Use list_pages to see available pages.`
  );

const pageUnreadable = (path: string) =>
  textResult(`Error: Could not read '${path}'.`);

export const listPages = implement(listPagesContract, () =>
  DocsMcpContentReader.use((reader) =>
    reader.listPageFiles().pipe(
      Effect.map((files) =>
        textResult(
          JSON.stringify(
            files
              .map(docsMcpPageOf)
              .toSorted((left, right) => left.path.localeCompare(right.path)),
            null,
            2
          )
        )
      )
    )
  )
);

export const readPage = implement(readPageContract, ({ page }) =>
  DocsMcpContentReader.use((reader) =>
    reader.resolvePagePath(page).pipe(
      Effect.flatMap((resolved) => {
        if (Option.isNone(resolved)) {
          return Effect.succeed(pageNotFound(page));
        }

        return reader
          .readPageFile(resolved.value)
          .pipe(
            Effect.map((file) =>
              Option.isNone(file)
                ? pageUnreadable(resolved.value)
                : textResult(file.value)
            )
          );
      })
    )
  )
);

export const readSidebarConfig = implement(readSidebarConfigContract, () =>
  DocsMcpContentReader.use((reader) =>
    reader
      .readSidebarConfig()
      .pipe(
        Effect.map((config) =>
          Option.isNone(config)
            ? textResult("Error: Could not read astro.config.mjs")
            : textResult(config.value)
        )
      )
  )
);

export const docsMcpReadCapabilities = [
  listPages,
  readPage,
  readSidebarConfig,
] as const;

export {
  deletePage,
  docsMcpWriteCapabilities,
  triggerDeploy,
  updateSidebarConfig,
  writePage,
} from "./docs-mcp-write.js";
