import { Effect, FileSystem, Path, Schema } from "effect";

import type { SourceSpec } from "./content-specs.ts";
import {
  convertDocsPage,
  renderConvertedPage,
} from "./docs-content-converter.ts";
import { ReaderInputError } from "./reader-input-error.ts";
import { frontmatterData } from "./svx-ast.ts";

export const docsContentDirectory = "apps/site/content/docs";

const repositoryRoot = new URL("../../../", import.meta.url).pathname;

const DocsFrontmatter = Schema.Struct({
  description: Schema.String,
  title: Schema.String,
});

export const docsRoutePath = (relativePath: string): `/${string}` => {
  const withoutExtension = relativePath.replace(/\.mdx?$/u, "");

  if (withoutExtension === "index") {
    return "/";
  }

  return `/${withoutExtension.replace(/\/index$/u, "")}`;
};

export const docsPageSourceText = (
  sourcePath: string,
  source: string
): string =>
  sourcePath.endsWith(".mdx") ||
  (sourcePath.startsWith(`${docsContentDirectory}/`) &&
    /^import\s/mu.test(source))
    ? renderConvertedPage(convertDocsPage(source))
    : source;

const specOf = (
  relativePath: string,
  source: string
): Effect.Effect<SourceSpec, ReaderInputError> =>
  Effect.gen(function* readDocsPage() {
    const sourcePath = `${docsContentDirectory}/${relativePath}`;
    const routePath = docsRoutePath(relativePath);

    const frontmatter = yield* Schema.decodeUnknownEffect(DocsFrontmatter)(
      frontmatterData(source, sourcePath)
    ).pipe(
      Effect.mapError(
        (cause) =>
          new ReaderInputError({
            cause,
            message:
              "A docs page needs a title and description in its frontmatter",
            sourcePath,
          })
      )
    );

    return {
      description: frontmatter.description,
      routePath,
      sourcePath,
      title: frontmatter.title,
    };
  });

const markdownFiles = (
  relativeDirectory: string
): Effect.Effect<
  readonly string[],
  ReaderInputError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* listDocsPages() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const entries = yield* fs
      .readDirectory(
        path.join(repositoryRoot, docsContentDirectory, relativeDirectory),
        { recursive: true }
      )
      .pipe(
        Effect.mapError(
          (cause) =>
            new ReaderInputError({
              cause,
              message: "Cannot read the docs content directory",
              sourcePath: docsContentDirectory,
            })
        )
      );

    return entries
      .filter((entry) => /\.mdx?$/u.test(entry))
      .map((entry) =>
        relativeDirectory === "" ? entry : `${relativeDirectory}/${entry}`
      )
      .toSorted();
  });

export const readDocsPageSpecs: Effect.Effect<
  readonly SourceSpec[],
  ReaderInputError,
  FileSystem.FileSystem | Path.Path
> = Effect.gen(function* docsPageSpecs() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* markdownFiles("");

  return yield* Effect.forEach(
    files,
    (file) =>
      fs
        .readFileString(path.join(repositoryRoot, docsContentDirectory, file))
        .pipe(
          Effect.mapError(
            (cause) =>
              new ReaderInputError({
                cause,
                message: "Cannot read a docs page",
                sourcePath: `${docsContentDirectory}/${file}`,
              })
          ),
          Effect.flatMap((source) => specOf(file, source))
        ),
    { concurrency: "unbounded" }
  );
});
