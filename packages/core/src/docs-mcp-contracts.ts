import { defineContract } from "@hypertask-docs/capability/contract";
import { Schema } from "effect";

export const DocsMcpPageSchema = Schema.Struct({
  description: Schema.String,
  path: Schema.String,
  slug: Schema.String,
  title: Schema.String,
});

export type DocsMcpPage = typeof DocsMcpPageSchema.Type;

export const DocsMcpTextPartSchema = Schema.Struct({
  text: Schema.String,
  type: Schema.Literal("text"),
});

export type DocsMcpTextPart = typeof DocsMcpTextPartSchema.Type;

export const DocsMcpToolResultSchema = Schema.Struct({
  content: Schema.Array(DocsMcpTextPartSchema),
  isError: Schema.optionalKey(Schema.Boolean),
});

export type DocsMcpToolResult = typeof DocsMcpToolResultSchema.Type;

export class DocsMcpReadError extends Schema.TaggedError<
  DocsMcpReadError,
  { readonly brand: unique symbol }
>()("DocsMcpReadError", {
  cause: Schema.Defect(),
  message: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["request", "response", "decode"]),
}) {}

export const listPagesContract = defineContract("list_pages", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "List all documentation pages with their paths, titles, and descriptions",
  failure: DocsMcpReadError,
  input: Schema.Struct({}),
  output: DocsMcpToolResultSchema,
});

export const readPageContract = defineContract("read_page", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Read the full MDX content of a documentation page by slug or path (e.g. 'features/ai-features' or 'getting-started/quickstart.mdx')",
  failure: DocsMcpReadError,
  input: Schema.Struct({
    page: Schema.String.annotate({
      description: "Page slug or file path, e.g. 'features/ai-features'",
    }),
  }),
  output: DocsMcpToolResultSchema,
});

export const readSidebarConfigContract = defineContract("read_sidebar_config", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Read the current astro.config.mjs to see the sidebar structure and site configuration",
  failure: DocsMcpReadError,
  input: Schema.Struct({}),
  output: DocsMcpToolResultSchema,
});

export class DocsMcpWriteError extends Schema.TaggedError<
  DocsMcpWriteError,
  { readonly brand: unique symbol }
>()("DocsMcpWriteError", {
  cause: Schema.Defect(),
  message: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["configuration", "decode", "request", "response"]),
}) {}

export const writePageContract = defineContract("write_page", {
  annotations: { idempotent: true, openWorld: true, readOnly: false },
  description: `Create or update a documentation page. Provide the full MDX content including frontmatter.

Rules:
- Path should be relative to docs dir, e.g. 'features/new-feature.mdx'
- Files using Starlight components (Aside, Tabs, Card, etc.) MUST use .mdx extension
- Frontmatter must include 'title' and 'description'
- Use HTML in code examples (Hypertask API uses HTML, not Markdown)
- Available Starlight components: Aside, Tabs, TabItem, Steps, Card, CardGrid, LinkCard

Example frontmatter:
---
title: My Page Title
description: Short description for SEO.
---`,
  failure: DocsMcpWriteError,
  input: Schema.Struct({
    commit_message: Schema.optionalKey(Schema.String).annotate({
      description: "Git commit message (default: 'docs: update {path}')",
    }),
    content: Schema.String.annotate({
      description: "Full page content including frontmatter",
    }),
    path: Schema.String.annotate({
      description:
        "File path relative to docs dir, e.g. 'features/new-feature.mdx'",
    }),
  }),
  output: DocsMcpToolResultSchema,
});

export const deletePageContract = defineContract("delete_page", {
  annotations: { destructive: true, idempotent: true, openWorld: true },
  description: "Delete a documentation page from the repository",
  failure: DocsMcpWriteError,
  input: Schema.Struct({
    commit_message: Schema.optionalKey(Schema.String).annotate({
      description: "Git commit message",
    }),
    page: Schema.String.annotate({
      description: "Page slug or file path to delete",
    }),
  }),
  output: DocsMcpToolResultSchema,
});

export const updateSidebarConfigContract = defineContract(
  "update_sidebar_config",
  {
    annotations: { idempotent: true, openWorld: true },
    description:
      "Update the astro.config.mjs file. Provide the FULL file content. This controls sidebar navigation and site config.",
    failure: DocsMcpWriteError,
    input: Schema.Struct({
      commit_message: Schema.optionalKey(Schema.String).annotate({
        description: "Git commit message",
      }),
      content: Schema.String.annotate({
        description: "Full content of astro.config.mjs",
      }),
    }),
    output: DocsMcpToolResultSchema,
  }
);

export const triggerDeployContract = defineContract("trigger_deploy", {
  annotations: { idempotent: false, openWorld: true },
  description:
    "Trigger the publish-ratstack GitHub Actions workflow to publish the latest changes from GitHub to docs.hypertask.ai.",
  failure: DocsMcpWriteError,
  input: Schema.Struct({}),
  output: DocsMcpToolResultSchema,
});
