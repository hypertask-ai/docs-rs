import { NodeServices } from "@effect/platform-node";
import { ChangelogEntry } from "@hypertask-docs/core/changelog";
import { Config, Effect, FileSystem, Option, Schema } from "effect";

import { rawReaderTables } from "../../site/scripts/raw-reader-tables.ts";
import { readerBodyFlags } from "../../site/scripts/reader-body-flags.ts";
import { readerCafeFlags } from "../../site/scripts/reader-cafe-flags.ts";
import { readerErrorTemplate } from "../../site/scripts/reader-error-flags.ts";
import { readerHomeFlags } from "../../site/scripts/reader-home-flags.ts";
import { ReaderInputError } from "../../site/scripts/reader-input-error.ts";
import { readerLearnFlags } from "../../site/scripts/reader-learn-flags.ts";
import { readerLoreFlags } from "../../site/scripts/reader-lore-flags.ts";
import { attachMotionDemo } from "../../site/scripts/reader-motion-flags.ts";
import { readerPromptFlags } from "../../site/scripts/reader-prompt-flags.ts";
import { readerSearchFlags } from "../../site/scripts/reader-search-flags.ts";
import { readerAssetInputs } from "../../site/scripts/reader-site-inputs.ts";
import { readerSystemsSkillsFlags } from "../../site/scripts/reader-systems-skills-flags.ts";
import { readerTubeFlags } from "../../site/scripts/reader-tube-flags.ts";
import { writeFileAtomically } from "../../site/scripts/write-file-atomically.ts";
import { docsPageRoutes } from "../../site/src/docs-page-routes.ts";
import { ReaderFlags } from "../src/client/reader/model.ts";
import type { ReaderPageFlags } from "../src/client/reader/model.ts";
import { contentGenerationHeader } from "../src/content-generation-header.ts";
import {
  docsPublishHost,
  docsRedirectsFile,
  docsSitemapIndexPath,
  docsSitemapIndexXml,
  docsSitemapPath,
  docsSitemapXml,
} from "../src/docs-addresses.ts";
import {
  isReaderRoutePath,
  readerNoStoreRoutePaths,
} from "../src/reader-routes.ts";
import { ReaderErrorTemplate } from "../src/server/reader-error-template.ts";
import {
  addSiteBasePath,
  normalizeSiteBasePath,
} from "../src/site-base-path.ts";
import { copyPublicIcons } from "./public-icons.ts";
import { copyReaderAssets } from "./reader-assets.ts";

const encodeFlags = Effect.forEach((page: ReaderPageFlags) =>
  Schema.encodeEffect(ReaderFlags)(page)
);

const optionalPage = <A>(page: A | null): readonly A[] =>
  page === null ? [] : [page];

const withPreviewRobots = (
  page: ReaderPageFlags,
  preview: boolean
): ReaderPageFlags =>
  preview
    ? {
        ...page,
        page: {
          ...page.page,
          metadata: { ...page.page.metadata, robots: "noindex" },
        },
      }
    : page;

const readerPages = Effect.gen(function* readerPages() {
  const previewCommit = yield* Config.option(
    Config.schema(
      Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/u)),
      "PREVIEW_COMMIT"
    )
  );

  const previewOrigin = yield* Config.option(Config.String("PREVIEW_ORIGIN"));

  if (Option.isSome(previewCommit) && Option.isNone(previewOrigin)) {
    return yield* Effect.die(
      new Error(
        "A preview reader build requires PREVIEW_ORIGIN; production canonicals are forbidden"
      )
    );
  }

  const origin = Option.isSome(previewCommit)
    ? Option.getOrElse(previewOrigin, () => "https://ratstack.sh")
    : `https://${docsPublishHost}`;

  const parsedOrigin = yield* Effect.try({
    catch: (cause) =>
      new ReaderInputError({
        cause,
        message: "PREVIEW_ORIGIN must be an HTTPS origin without a path",
        sourcePath: ".env.schema",
      }),
    try: () => new URL(origin),
  });

  if (
    parsedOrigin.protocol !== "https:" ||
    parsedOrigin.origin !== origin ||
    (Option.isSome(previewCommit) &&
      !/^https:\/\/pr-[1-9]\d*\.ratstack\.sh$/u.test(origin))
  ) {
    return yield* Effect.die(
      new Error(
        "Reader origin is invalid; use https://pr-<number>.ratstack.sh for a preview"
      )
    );
  }

  const home = yield* readerHomeFlags(origin);

  const lore = yield* Effect.flatMap(readerLoreFlags(origin), encodeFlags);
  const prompts = yield* readerPromptFlags(origin);
  const learn = yield* readerLearnFlags(origin);
  const bodies = yield* Effect.flatMap(readerBodyFlags(origin), encodeFlags);

  const systemsSkills = yield* Effect.flatMap(
    readerSystemsSkillsFlags(origin),
    attachMotionDemo
  );

  const cafe = yield* readerCafeFlags(origin);
  const search = yield* readerSearchFlags(origin);
  const tube = yield* readerTubeFlags(origin);

  const pages = [
    ...optionalPage(home),
    ...lore,
    learn,
    ...prompts,
    ...cafe,
    search,
    tube,
    ...systemsSkills,
    ...bodies,
  ];

  const error = yield* readerErrorTemplate(origin);

  const decoded = yield* Effect.forEach((page: (typeof pages)[number]) =>
    Schema.decodeUnknownEffect(ReaderFlags)(page).pipe(
      Effect.map((decodedPage) =>
        withPreviewRobots(decodedPage, Option.isSome(previewCommit))
      )
    )
  )(pages);

  return { error, pages: decoded };
}).pipe(Effect.provide(NodeServices.layer));

export const prepareReader = Effect.fn("reader.prepare")(
  function* prepareReader(root: string) {
    const fs = yield* FileSystem.FileSystem;
    const { error, pages } = yield* readerPages;

    const encoded = yield* Schema.encodeEffect(
      Schema.fromJsonString(Schema.Array(ReaderFlags))
    )(pages);

    const encodedError = yield* Schema.encodeEffect(
      Schema.fromJsonString(ReaderErrorTemplate)
    )(error);

    yield* fs.makeDirectory(`${root}/dist`, { recursive: true });
    yield* writeFileAtomically(`${root}/dist/reader-pages.json`, encoded);
    yield* writeFileAtomically(`${root}/dist/reader-error.json`, encodedError);
  },
  Effect.provide(NodeServices.layer)
);

const siteRobotsTag = (siteBasePath: string) =>
  siteBasePath === "" ? "noindex" : "noindex, nofollow";

const readerRouteHeaders = (
  pages: readonly ReaderPageFlags[],
  production: boolean,
  siteBasePath: string
) =>
  pages
    .map((page) => {
      const lines = [
        ...(readerNoStoreRoutePaths.includes(page.page.path)
          ? ["  Cache-Control: no-store"]
          : []),
        ...(production && page.page.metadata.robots === "noindex"
          ? ["  X-Robots-Tag: noindex"]
          : []),
      ];

      return lines.length === 0
        ? ""
        : `${addSiteBasePath(siteBasePath, page.page.path)}\n${lines.join("\n")}\n`;
    })
    .join("");

export const finalizeReader = Effect.fn("reader.finalize")(
  function* finalizeReader(root: string, clientDirectory: string) {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${root}/dist/reader-pages.json`);

    const siteBasePath = yield* Config.String("SITE_BASE_PATH").pipe(
      Config.withDefault(""),
      Config.map(normalizeSiteBasePath)
    );

    const pages = yield* Schema.decodeEffect(
      Schema.fromJsonString(Schema.Array(ReaderFlags))
    )(source);

    yield* copyReaderAssets(
      pages,
      clientDirectory,
      `${root}/dist/reader-pages.json`,
      siteBasePath
    );

    yield* copyPublicIcons(root, clientDirectory, siteBasePath);

    yield* Effect.forEach((page: (typeof pages)[number]) =>
      Effect.gen(function* finalizePage() {
        const route = page.page.path;

        if (!isReaderRoutePath(route)) {
          return yield* new ReaderInputError({
            message:
              "Reader finalization refuses an out-of-slice page; update the route ledger before adding it",
            sourcePath: route,
          });
        }

        const mountedRoute = addSiteBasePath(siteBasePath, route).replace(
          /\/$/u,
          ""
        );

        const path = `${clientDirectory}${mountedRoute}/index.html`;

        if (!(yield* fs.exists(path))) {
          return yield* new ReaderInputError({
            message:
              "Foldkit did not generate this reader page; inspect the prerender output",
            sourcePath: path,
          });
        }

        const html = yield* fs.readFileString(path);
        const findings = rawReaderTables(html);

        if (findings.length > 0) {
          return yield* new ReaderInputError({
            message: findings
              .map(
                ({ line, text }) =>
                  `${route}:${line}: raw Markdown table row: ${text}. Replace the source table with a list.`
              )
              .join("\n"),
            sourcePath: path,
          });
        }

        return yield* Effect.void;
      })
    )(pages);

    const commit = yield* Config.option(
      Config.schema(
        Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/u)),
        "PREVIEW_COMMIT"
      )
    );

    const headerPath = `${clientDirectory}/_headers`;
    const generation = pages[0]?.page.generation;

    const siteRobotsHeader =
      siteBasePath === ""
        ? ""
        : `  X-Robots-Tag: ${siteRobotsTag(siteBasePath)}\n`;

    const generationHeader =
      generation === undefined
        ? ""
        : `  ${contentGenerationHeader}: ${generation}\n`;

    const addresses = pages.map((page) => page.page.path);

    yield* fs.writeFileString(
      `${clientDirectory}/_redirects`,
      docsRedirectsFile(addresses, siteBasePath)
    );

    const origin = `https://${docsPublishHost}`;

    const { directory, manifest } = yield* readerAssetInputs;

    const changelog = yield* fs
      .readFileString(`${directory}/_content/changelog.json`)
      .pipe(
        Effect.flatMap(
          Schema.decodeEffect(
            Schema.fromJsonString(
              Schema.Struct({
                data: Schema.Struct({
                  entries: Schema.Array(ChangelogEntry),
                  version: Schema.Literal(1),
                }),
                generation: Schema.Literal(manifest.generation),
              })
            )
          )
        )
      );

    const sitemapAddresses = [
      ...docsPageRoutes,
      ...changelog.data.entries.map((entry) => `/changelog/${entry.id}`),
    ];

    const pagePaths = new Set(pages.map((page) => page.page.path));

    const missingPages = sitemapAddresses.filter(
      (address) => !pagePaths.has(address)
    );

    if (missingPages.length > 0) {
      return yield* new ReaderInputError({
        message: `The sitemap lists pages missing from the reader: ${missingPages.join(", ")}. Include their source documents before publishing.`,
        sourcePath: docsSitemapPath,
      });
    }

    yield* fs.writeFileString(
      `${clientDirectory}${docsSitemapIndexPath}`,
      docsSitemapIndexXml(origin, siteBasePath)
    );
    yield* fs.writeFileString(
      `${clientDirectory}${docsSitemapPath}`,
      docsSitemapXml(origin, sitemapAddresses, siteBasePath)
    );

    const sitemapHeaders = [docsSitemapIndexPath, docsSitemapPath]
      .map(
        (path) =>
          `${addSiteBasePath(siteBasePath, path)}\n  Content-Type: application/xml\n`
      )
      .join("");

    if (Option.isSome(commit)) {
      if (
        !pages.every(
          (page) =>
            /^https:\/\/pr-[1-9]\d*\.ratstack\.sh$/u.test(page.origin) &&
            page.page.metadata.robots === "noindex"
        )
      ) {
        return yield* new ReaderInputError({
          message:
            "Preview asset headers require preview-only pages and canonicals",
          sourcePath: headerPath,
        });
      }

      return yield* fs.writeFileString(
        headerPath,
        `/*\n  X-Robots-Tag: ${siteRobotsTag(siteBasePath)}\n  X-Preview-Commit: ${commit.value}\n${generationHeader}${readerRouteHeaders(pages, false, siteBasePath)}${sitemapHeaders}`
      );
    }

    const routeHeaders = readerRouteHeaders(pages, true, siteBasePath);

    return yield* fs.writeFileString(
      headerPath,
      `/*\n${siteRobotsHeader}${generationHeader}${routeHeaders}${sitemapHeaders}`
    );
  },
  Effect.provide(NodeServices.layer)
);
