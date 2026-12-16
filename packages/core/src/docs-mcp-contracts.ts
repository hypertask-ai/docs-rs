import { defineContract } from "@hypertask-docs/capability/contract";
import { Schema } from "effect";

export const DocsMcpPage = Schema.Struct({
  description: Schema.String,
  path: Schema.String,
  slug: Schema.String,
  title: Schema.String,
});

export type DocsMcpPage = typeof DocsMcpPage.Type;

export const DocsMcpTextPart = Schema.Struct({
  text: Schema.String,
  type: Schema.Literal("text"),
});

export type DocsMcpTextPart = typeof DocsMcpTextPart.Type;

export const DocsMcpToolResult = Schema.Struct({
  content: Schema.Array(DocsMcpTextPart),
});

export type DocsMcpToolResult = typeof DocsMcpToolResult.Type;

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
  output: DocsMcpToolResult,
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
  output: DocsMcpToolResult,
});

export const readSidebarConfigContract = defineContract("read_sidebar_config", {
  annotations: { idempotent: true, readOnly: true },
  description:
    "Read the current astro.config.mjs to see the sidebar structure and site configuration",
  failure: DocsMcpReadError,
  input: Schema.Struct({}),
  output: DocsMcpToolResult,
});
