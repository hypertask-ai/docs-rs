import { DocsMcpReadError } from "@hypertask-docs/core/docs-mcp-contracts";
import type { DocsMcpPage } from "@hypertask-docs/core/docs-mcp-contracts";
import { Context, Effect, Layer, Option } from "effect";

export interface DocsMcpPageFile {
  readonly content: string;
  readonly path: string;
}

export interface DocsMcpContent {
  readonly pages: readonly DocsMcpPageFile[];
  readonly sidebarConfig?: string | undefined;
}

const titlePattern = /^title:\s*(?<value>.+)$/mu;

const descriptionPattern = /^description:\s*(?<value>.+)$/mu;

const extensionPattern = /\.(?:mdx?|md)$/u;

const fileBaseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const unquote = (value: string) => value.replaceAll(/^["']|["']$/gu, "");

export const docsMcpPageOf = (file: DocsMcpPageFile): DocsMcpPage => {
  const title = titlePattern.exec(file.content)?.groups?.value;
  const description = descriptionPattern.exec(file.content)?.groups?.value;

  return {
    description: description === undefined ? "" : unquote(description),
    path: file.path,
    slug: file.path.replace(extensionPattern, ""),
    title: title === undefined ? fileBaseName(file.path) : unquote(title),
  };
};

export const docsMcpPagePathCandidates = (page: string): readonly string[] => {
  const slug = page.replace(extensionPattern, "");

  return [...new Set([page, `${slug}.mdx`, `${slug}.md`])];
};

export class DocsMcpContentReader extends Context.Service<
  DocsMcpContentReader,
  {
    readonly listPageFiles: () => Effect.Effect<
      readonly DocsMcpPageFile[],
      DocsMcpReadError
    >;
    readonly readPageFile: (
      path: string
    ) => Effect.Effect<Option.Option<string>, DocsMcpReadError>;
    readonly readSidebarConfig: () => Effect.Effect<
      Option.Option<string>,
      DocsMcpReadError
    >;
    readonly resolvePagePath: (
      page: string
    ) => Effect.Effect<Option.Option<string>, DocsMcpReadError>;
  }
>()("@hypertask-docs/site/DocsMcpContentReader") {}

export const docsMcpContentReaderLayer = (content: DocsMcpContent) => {
  const files = new Map(
    content.pages.map((page) => [page.path, page.content] as const)
  );

  return Layer.succeed(
    DocsMcpContentReader,
    DocsMcpContentReader.of({
      listPageFiles: () => Effect.succeed(content.pages),
      readPageFile: (path) =>
        Effect.succeed(Option.fromUndefinedOr(files.get(path))),
      readSidebarConfig: () =>
        Effect.succeed(Option.fromUndefinedOr(content.sidebarConfig)),
      resolvePagePath: (page) =>
        Effect.succeed(
          Option.fromUndefinedOr(
            docsMcpPagePathCandidates(page).find((candidate) =>
              files.has(candidate)
            )
          )
        ),
    })
  );
};
