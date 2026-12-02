import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";

import { docsMainItems } from "../../site/test/docs-main-items.ts";

const MainFixture = Schema.Struct({ path: Schema.String, text: Schema.String });

it.layer(NodeServices.layer)((test) => {
  for (const name of ["home", "agents", "quickstart"]) {
    test.effect(
      `the built ${name} main text equals the live page, excluding scripts`,
      () =>
        Effect.gen(function* mainTextParity() {
          const fs = yield* FileSystem.FileSystem;

          const fixture = yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(MainFixture)
          )(
            yield* fs.readFileString(
              new URL(`fixtures/docs-main/${name}.json`, import.meta.url)
                .pathname
            )
          );

          const html = yield* fs.readFileString(
            new URL(`../dist/client${fixture.path}index.html`, import.meta.url)
              .pathname
          );

          expect(docsMainItems(html).text).toBe(fixture.text);
        })
    );
  }
});
