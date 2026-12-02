import { ChangelogEntry } from "@hypertask-docs/core/changelog";
import type { ChangelogEntryValue } from "@hypertask-docs/core/changelog";
import { CafeData, ResourceNotFound } from "@hypertask-docs/core/contracts";
import { CardSchema } from "@hypertask-docs/core/learn";
import type { Card } from "@hypertask-docs/core/learn";
import { LoreGraph } from "@hypertask-docs/lore";
import type { LoreGraphService } from "@hypertask-docs/lore";
import { Context, Effect, Layer, Option, Ref, Schema } from "effect";

import { staticAssetGeneration } from "./bundled-content.generated.js";
import {
  ContentCatalog,
  ContentResourceSchema,
  GraphSnapshot,
  SearchResource,
  contentPagePath,
} from "./content-data.js";
import { DocsSearchIndex } from "./docs-search-data.js";
import type { DocsSearchIndexData } from "./docs-search-data.js";
import { docsSearchIndexPath } from "./docs-search-index-path.js";
import type { searchDocsIndex } from "./docs-search.js";
import { searchContent } from "./search-content.js";
import { AssetReadError } from "./static-assets-error.js";
import { StaticAssets } from "./static-assets.js";

interface ContentStoreService {
  readonly changelog: Effect.Effect<
    readonly ChangelogEntryValue[],
    AssetReadError
  >;
  readonly tokenmaxx: Effect.Effect<string, AssetReadError>;
  readonly cafe: Effect.Effect<typeof CafeData.Type, AssetReadError>;
  readonly learnDeck: Effect.Effect<readonly Card[], AssetReadError>;
  readonly catalog: Effect.Effect<typeof ContentCatalog.Type, AssetReadError>;
  readonly graph: Effect.Effect<LoreGraphService, AssetReadError>;
  readonly search: (
    query: string,
    limit?: number
  ) => Effect.Effect<ReturnType<typeof searchContent>, AssetReadError>;
  readonly searchDocs: (
    query: string,
    limit?: number
  ) => Effect.Effect<ReturnType<typeof searchDocsIndex>, AssetReadError>;
  readonly read: (
    id: string
  ) => Effect.Effect<
    typeof ContentResourceSchema.Type,
    AssetReadError | ResourceNotFound
  >;
}

const readData = <A>(
  assets: StaticAssets["Service"],
  path: string,
  schema: Schema.Codec<A, unknown>,
  generation: string
) =>
  assets.read(path).pipe(
    Effect.flatMap((bytes) =>
      Schema.decodeEffect(
        Schema.fromJsonString(
          Schema.Struct({
            data: schema,
            generation: Schema.String,
          })
        )
      )(new TextDecoder().decode(bytes))
    ),
    Effect.mapError((cause) =>
      Schema.is(AssetReadError)(cause)
        ? cause
        : new AssetReadError({ cause, path, reason: "decode" })
    ),
    Effect.flatMap((envelope) =>
      envelope.generation === generation
        ? Effect.succeed(envelope.data)
        : Effect.fail(
            new AssetReadError({
              cause: envelope.generation,
              path,
              reason: "generation",
            })
          )
    )
  );

const cacheCompletedData = <A, E>(effect: Effect.Effect<A, E>) =>
  Ref.make<Option.Option<A>>(Option.none()).pipe(
    Effect.map((completed) =>
      Effect.gen(function* readCompletedData() {
        const cached = yield* Ref.get(completed);

        if (Option.isSome(cached)) {
          return cached.value;
        }

        const value = yield* effect;
        yield* Ref.set(completed, Option.some(value));

        return value;
      })
    )
  );

const makeStore = Effect.fn("ContentStore.make")(function* makeStore(
  generation: string
) {
  const assets = yield* StaticAssets;

  const learnDeck = yield* cacheCompletedData(
    readData(
      assets,
      "/_content/learn.json",
      Schema.Struct({
        cards: Schema.Array(CardSchema),
        version: Schema.Literal(1),
      }),
      generation
    ).pipe(Effect.map((deck) => deck.cards))
  );

  const catalog = yield* cacheCompletedData(
    readData(assets, "/_content/catalog.json", ContentCatalog, generation)
  );

  const changelog = yield* cacheCompletedData(
    readData(
      assets,
      "/_content/changelog.json",
      Schema.Struct({
        entries: Schema.Array(ChangelogEntry),
        version: Schema.Literal(1),
      }),
      generation
    ).pipe(Effect.map((data) => data.entries))
  );

  const tokenmaxx = yield* cacheCompletedData(
    readData(assets, "/_content/tokenmaxx.json", Schema.String, generation)
  );

  const cafe = yield* cacheCompletedData(
    readData(assets, "/_content/cafe.json", CafeData, generation)
  );

  const index = yield* cacheCompletedData(
    readData(
      assets,
      "/_content/search.json",
      Schema.Array(SearchResource),
      generation
    )
  );

  const docsIndex = yield* cacheCompletedData(
    readData(assets, docsSearchIndexPath, DocsSearchIndex, generation)
  );

  const graph = yield* cacheCompletedData(
    readData(assets, "/_content/graph.json", GraphSnapshot, generation).pipe(
      Effect.flatMap((snapshot) =>
        LoreGraph.pipe(Effect.provide(LoreGraph.layer(snapshot)))
      )
    )
  );

  return {
    cafe,
    catalog,
    changelog,
    graph,
    learnDeck,
    read: (id) =>
      catalog.pipe(
        Effect.flatMap(
          (
            contents
          ): Effect.Effect<
            typeof ContentResourceSchema.Type,
            ResourceNotFound | AssetReadError
          > => {
            const resource = contents.resources.find(
              (page) => page.id === id || page.routePath === id
            );

            return resource === undefined
              ? Effect.fail(
                  new ResourceNotFound({
                    id,
                    message: `No rat-stack resource has id ${id}`,
                  })
                )
              : readData(
                  assets,
                  contentPagePath(resource.id),
                  ContentResourceSchema,
                  generation
                ).pipe(
                  Effect.filterOrFail(
                    (page) =>
                      page.id === resource.id &&
                      page.digest === resource.digest,
                    () =>
                      new AssetReadError({
                        cause: "Page identity differs from catalog",
                        path: contentPagePath(resource.id),
                        reason: "decode",
                      })
                  )
                );
          }
        )
      ),
    search: (query, limit) =>
      index.pipe(
        Effect.map((resources) => searchContent(resources, query, limit))
      ),
    searchDocs: (query, limit) =>
      docsIndex.pipe(
        Effect.flatMap((data: DocsSearchIndexData) =>
          Effect.promise(() => import("./docs-search.js")).pipe(
            Effect.map(({ searchDocsIndex }) =>
              searchDocsIndex(data, query, limit)
            )
          )
        )
      ),
    tokenmaxx,
  } satisfies ContentStoreService;
});

export class ContentStore extends Context.Service<
  ContentStore,
  ContentStoreService
>()("mischief/ContentStore") {
  static readonly layerForGeneration = (generation: string) =>
    Layer.effect(ContentStore, makeStore(generation));

  static readonly layer = ContentStore.layerForGeneration(
    staticAssetGeneration
  );
}
