import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { parse as parseYaml } from "yaml";

import { changelogIndexHtml } from "../scripts/docs-changelog-pages.ts";

const Frontmatter = Schema.Struct({
  date: Schema.String,
  summary: Schema.String,
  tags: Schema.Array(Schema.String),
  title: Schema.String,
});

it.layer(NodeServices.layer)((test) => {
  test.effect(
    "the changelog keeps the live email-protection text without changing its source summary",
    () =>
      Effect.gen(function* changelogEmailPresentation() {
        const fs = yield* FileSystem.FileSystem;

        const source = yield* fs.readFileString(
          new URL(
            "../../../src/content/changelog/2026-10-14-ai-feedback-bot-account-htpr-7200.md",
            import.meta.url
          ).pathname
        );

        const frontmatter = yield* Schema.decodeUnknownEffect(Frontmatter)(
          parseYaml(source.split("---")[1] ?? "")
        );

        const html = changelogIndexHtml([
          {
            ...frontmatter,
            body: "",
            id: "2026-10-14-ai-feedback-bot-account-htpr-7200",
          },
        ]);

        expect(html).toContain(
          'The account <a href="mailto:ai-feedback@crolab.org">[email&#160;protected]</a> is live and properly configured in production.'
        );
        expect(frontmatter.summary).toContain(
          "The account ai-feedback@crolab.org is live"
        );
      })
  );
});

it("summary markup stays escaped when an email is presented like the live site", () => {
  const html = changelogIndexHtml([
    {
      body: "",
      date: "2026-10-14",
      id: "email",
      summary: '<img src=x onerror="alert(1)"> Contact bot@example.org.',
      tags: [],
      title: "Email",
    },
  ]);

  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
  expect(html).toContain(
    '<a href="mailto:bot@example.org">[email&#160;protected]</a>'
  );
});
