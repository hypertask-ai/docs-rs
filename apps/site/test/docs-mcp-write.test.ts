import { expect, it } from "@effect/vitest";
import { Effect, Layer, Predicate } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

import {
  deletePage,
  triggerDeploy,
  updateSidebarConfig,
  writePage,
} from "../src/capabilities/docs-mcp-write.js";
import type { GithubDocsMcpSettings } from "../src/docs-mcp-github.js";
import { checkMdx, validateMdxPage } from "../src/docs-mcp-mdx-rules.js";
import {
  DocsMcpWriteAccess,
  githubDocsMcpWriterLayer,
} from "../src/docs-mcp-writer.js";

const settings: GithubDocsMcpSettings = {
  branch: "main",
  configPath: "astro.config.mjs",
  docsBasePath: "src/content/docs",
  owner: "owner",
  repo: "repo",
  token: "token",
};

const editorRefusal = {
  content: [{ text: "not a docs editor", type: "text" }],
  isError: true,
} as const;

const writerLayer = (client: HttpClient.HttpClient) =>
  githubDocsMcpWriterLayer(settings).pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, client))
  );

const jsonResponse = (
  request: HttpClientRequest.HttpClientRequest,
  body: string,
  status: number
) =>
  HttpClientResponse.fromWeb(
    request,
    new Response(body, {
      headers: { "content-type": "application/json" },
      status,
    })
  );

it.effect(
  "every write tool refuses every caller when writes are disabled by default",
  () =>
    Effect.gen(function* refuseWrites() {
      const calls: HttpClientRequest.HttpClientRequest[] = [];

      const client = HttpClient.make((request) => {
        calls.push(request);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(null, { status: 204 })
          )
        );
      });

      const layer = writerLayer(client);

      const page = "---\ntitle: Test\ndescription: Test page\n---\n# Test\n";

      const results = [
        yield* writePage
          .handler({
            commit_message: "docs: update test",
            content: page,
            path: "test.mdx",
          })
          .pipe(Effect.provide(layer)),
        yield* deletePage
          .handler({ commit_message: "docs: delete test", page: "test.mdx" })
          .pipe(Effect.provide(layer)),
        yield* updateSidebarConfig
          .handler({
            commit_message: "docs: update sidebar",
            content: "export default {};",
          })
          .pipe(Effect.provide(layer)),
        yield* triggerDeploy.handler({}).pipe(Effect.provide(layer)),
      ];

      for (const result of results) {
        expect(result).toEqual(editorRefusal);
      }

      expect(calls).toEqual([]);
    })
);

it.effect(
  "the MDX page validator rejects invalid frontmatter, bad links and forbidden content",
  () =>
    Effect.gen(function* validateMdxRules() {
      expect(
        checkMdx("---\ntitle: Test\ndescription: Test\n---\nHello {your name}")
      ).toEqual([
        "5: {your name} is read as code; write \\{your name\\} or put it in backticks",
      ]);
      expect(
        checkMdx(
          'import { Aside } from "@astrojs/starlight/components";\n<Aside type="warning">Heads up</Aside>'
        )
      ).toEqual([
        '2: <Aside type="warning"> is not valid; use note, tip, caution or danger',
      ]);
      expect(checkMdx("<Tabs>\n</Tabs>")).toEqual([
        "1: <Tabs> is used but never imported",
      ]);
      expect(
        validateMdxPage(
          "---\ntitle: Boxes: one style\ndescription: Test\n---\nHi"
        )
      ).toContain(
        "2: frontmatter is not valid YAML (bad indentation of a mapping entry); quote values that contain a colon"
      );
      expect(
        validateMdxPage(
          '---\ntitle: "Ok: fine"\ndescription: Test\n---\n[x]({{< ref "y" >}})'
        )
      ).toContain("5: MDX cannot be parsed (unsupported shortcode)");
      expect(validateMdxPage("---\ntitle: Test\n---\nClean text.")).toContain(
        "1: frontmatter is missing description; add title and description"
      );
      expect(
        validateMdxPage(`---
title: Clean {page}
description: A clean MDX page.
---
import { Aside } from "@astrojs/starlight/components";

\`\`\`html
{braces}
<Tabs>
\`\`\`

Inline \`{code}\` stays literal.
<Aside type="note">Useful information.</Aside>
`)
      ).toEqual([]);
    })
);

it.effect(
  "write_page returns the check-mdx guard refusal and commits nothing for broken MDX",
  () =>
    Effect.gen(function* rejectBrokenPage() {
      const calls: HttpClientRequest.HttpClientRequest[] = [];

      const client = HttpClient.make((request) => {
        calls.push(request);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(null, { status: 204 })
          )
        );
      });

      const layer = Layer.mergeAll(
        DocsMcpWriteAccess.allowAll,
        writerLayer(client)
      );

      const result = yield* writePage
        .handler({
          commit_message: "docs: update broken",
          content:
            "---\ntitle: Broken\ndescription: Broken page\n---\n<Unimported>{bad}\n",
          path: "broken.mdx",
        })
        .pipe(Effect.provide(layer));

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain(
        "broken.mdx:4: <Unimported> is used but never imported"
      );
      expect(result.content[0]?.text).toContain(
        "check-mdx: 2 problem(s) would break the docs build. Nothing was saved; fix the lines above and save again."
      );
      expect(calls).toEqual([]);
    })
);

it.effect(
  "trigger_deploy dispatches the publish-ratstack workflow only when writes are enabled",
  () =>
    Effect.gen(function* dispatchPublishWorkflow() {
      const calls: HttpClientRequest.HttpClientRequest[] = [];

      const client = HttpClient.make((request) => {
        calls.push(request);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(null, { status: 204 })
          )
        );
      });

      const refused = yield* triggerDeploy
        .handler({})
        .pipe(Effect.provide(writerLayer(client)));

      expect(refused).toEqual(editorRefusal);
      expect(calls).toEqual([]);

      const layer = Layer.mergeAll(
        DocsMcpWriteAccess.allowAll,
        writerLayer(client)
      );

      const result = yield* triggerDeploy
        .handler({})
        .pipe(Effect.provide(layer));

      expect(result.isError).toBeUndefined();
      expect(result.content[0]?.text).toContain("publish-ratstack.yml");
      expect(calls).toHaveLength(1);

      const [request] = calls;

      expect(request?.method).toBe("POST");
      expect(request?.url).toBe(
        "https://api.github.com/repos/owner/repo/actions/workflows/publish-ratstack.yml/dispatches"
      );
      expect(request?.headers.authorization).toBe("Bearer token");
      expect(request?.body._tag).toBe("Uint8Array");

      if (
        request !== undefined &&
        Predicate.isTagged(request.body, "Uint8Array")
      ) {
        expect(new TextDecoder().decode(request.body.body)).toBe(
          JSON.stringify({ ref: "main" })
        );
      }
    })
);

it.effect("write_page commits clean MDX when writes are enabled", () =>
  Effect.gen(function* commitCleanPage() {
    const calls: HttpClientRequest.HttpClientRequest[] = [];

    const client = HttpClient.make((request) => {
      calls.push(request);

      if (request.method === "GET") {
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("Not Found", { status: 404 })
          )
        );
      }

      return Effect.succeed(jsonResponse(request, "{}", 201));
    });

    const layer = Layer.mergeAll(
      DocsMcpWriteAccess.allowAll,
      writerLayer(client)
    );

    const result = yield* writePage
      .handler({
        content:
          "---\ntitle: New page\ndescription: New page description\n---\n# New\n",
        path: "features/new.mdx",
      })
      .pipe(Effect.provide(layer));

    expect(result.isError).toBeUndefined();
    expect(result.content[0]?.text).toContain(
      "Created new page: features/new.mdx"
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]?.method).toBe("GET");
    expect(calls[1]?.method).toBe("PUT");
    expect(calls[1]?.url).toBe(
      "https://api.github.com/repos/owner/repo/contents/src/content/docs/features/new.mdx"
    );
  })
);
