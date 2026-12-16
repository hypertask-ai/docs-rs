import { expect, it } from "@effect/vitest";
import { DocsMcpPageSchema } from "@hypertask-docs/core/docs-mcp-contracts";
import { Effect, Schema } from "effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import {
  listPages,
  readPage,
  readSidebarConfig,
} from "../src/capabilities/docs-mcp.js";
import { docsMcpHealth } from "../src/docs-mcp-health.js";
import { docsMcpContentReaderLayer } from "../src/docs-mcp-reader.js";

const layer = docsMcpContentReaderLayer({
  pages: [
    {
      content:
        "---\ntitle: Quickstart\ndescription: Start here\n---\n# Quickstart\n",
      path: "getting-started/quickstart.mdx",
    },
    {
      content:
        "---\ntitle: AI features\ndescription: Use AI\n---\n# AI features\n",
      path: "features/ai-features.mdx",
    },
  ],
  sidebarConfig: "export default { sidebar: [] };",
});

it.effect("list_pages returns decoded pages sorted by path", () =>
  Effect.gen(function* listDocsPages() {
    const result = yield* listPages.handler({}).pipe(Effect.provide(layer));

    const pages = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Schema.Array(DocsMcpPageSchema))
    )(result.content[0]?.text ?? "[]");

    expect(pages).toEqual([
      {
        description: "Use AI",
        path: "features/ai-features.mdx",
        slug: "features/ai-features",
        title: "AI features",
      },
      {
        description: "Start here",
        path: "getting-started/quickstart.mdx",
        slug: "getting-started/quickstart",
        title: "Quickstart",
      },
    ]);
  })
);

it.effect("read_page resolves a slug and reports an unknown page", () =>
  Effect.gen(function* readDocsPage() {
    const found = yield* readPage
      .handler({ page: "features/ai-features" })
      .pipe(Effect.provide(layer));

    const missing = yield* readPage
      .handler({ page: "features/missing" })
      .pipe(Effect.provide(layer));

    expect(found.content[0]?.text).toContain("# AI features");
    expect(missing.content[0]?.text).toBe(
      "Error: Page 'features/missing' not found. Use list_pages to see available pages."
    );
  })
);

it.effect("read_sidebar_config returns the config text", () =>
  Effect.gen(function* readDocsSidebar() {
    const result = yield* readSidebarConfig
      .handler({})
      .pipe(Effect.provide(layer));

    expect(result.content[0]?.text).toBe("export default { sidebar: [] };");
  })
);

const fetchHealthEndpoint = (path: string, method: string) =>
  Effect.gen(function* fetchHealth() {
    const request = HttpServerRequest.fromWeb(
      new Request(`https://docs.hypertask.ai${path}`, { method })
    );

    const response = HttpServerResponse.toWeb(yield* docsMcpHealth(request));

    const body = yield* Effect.promise(() => response.text());

    return { body, headers: response.headers, status: response.status };
  });

it.effect("health responds on GET / and /health and 404s elsewhere", () =>
  Effect.gen(function* checkDocsMcpHealth() {
    const root = yield* fetchHealthEndpoint("/", "GET");
    const health = yield* fetchHealthEndpoint("/health", "GET");
    const post = yield* fetchHealthEndpoint("/health", "POST");

    const healthBody = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(
        Schema.Struct({ service: Schema.String, status: Schema.String })
      )
    )(root.body);

    expect(root.status).toBe(200);
    expect(healthBody).toEqual({
      service: "hypertask-docs-mcp",
      status: "ok",
    });
    expect(root.headers.get("access-control-allow-origin")).toBe("*");
    expect(health.status).toBe(200);
    expect(post.status).toBe(404);
  })
);
