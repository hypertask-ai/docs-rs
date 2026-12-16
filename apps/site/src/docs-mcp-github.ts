import { DocsMcpReadError } from "@hypertask-docs/core/docs-mcp-contracts";
import { Effect, Layer, Option, Schema } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import {
  DocsMcpContentReader,
  docsMcpPagePathCandidates,
  type DocsMcpPageFile,
} from "./docs-mcp-reader.js";

export interface GithubDocsMcpSettings {
  readonly branch: string;
  readonly configPath: string;
  readonly docsBasePath: string;
  readonly owner: string;
  readonly repo: string;
  readonly token: string;
}

const GithubContentItem = Schema.Struct({
  name: Schema.String,
  path: Schema.String,
  type: Schema.String,
});

const GithubFileContent = Schema.Struct({
  content: Schema.String,
  encoding: Schema.String,
});

const githubUrl = (settings: GithubDocsMcpSettings, path: string) =>
  `https://api.github.com/repos/${settings.owner}/${settings.repo}/${path}?ref=${encodeURIComponent(settings.branch)}`;

const githubRequest = (settings: GithubDocsMcpSettings, path: string) =>
  HttpClientRequest.get(githubUrl(settings, path)).pipe(
    HttpClientRequest.setHeaders({
      accept: "application/vnd.github.v3+json",
      authorization: `Bearer ${settings.token}`,
      "content-type": "application/json",
      "user-agent": "hypertask-docs-mcp",
    })
  );

const sendGithub = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  path: string
) =>
  client.execute(githubRequest(settings, path)).pipe(
    Effect.mapError(
      (cause) =>
        new DocsMcpReadError({
          cause,
          message: `GitHub request failed for ${path}`,
          path,
          reason: "request",
        })
    )
  );

const decodeBase64 = (encoded: string) => {
  const binary = atob(encoded.replaceAll("\n", ""));

  const bytes = Uint8Array.from(
    binary,
    (character) => character.codePointAt(0) ?? 0
  );

  return new TextDecoder().decode(bytes);
};

const relativeDocsPath = (basePath: string, path: string) => {
  const prefix = `${basePath}/`;

  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
};

const readGithubRepoFile = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  repoPath: string
): Effect.Effect<Option.Option<string>, DocsMcpReadError> =>
  Effect.gen(function* readRepoFile() {
    const response = yield* sendGithub(
      client,
      settings,
      `contents/${repoPath}`
    );

    if (response.status === 404) {
      return Option.none<string>();
    }

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpReadError({
        cause: response.status,
        message: `GitHub API error: ${response.status}`,
        path: repoPath,
        reason: "response",
      });
    }

    const body = yield* response.json.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(GithubFileContent)),
      Effect.mapError(
        (cause) =>
          new DocsMcpReadError({
            cause,
            message: `GitHub API returned an unexpected file response for ${repoPath}`,
            path: repoPath,
            reason: "decode",
          })
      )
    );

    const content = yield* Effect.try({
      catch: (cause) =>
        new DocsMcpReadError({
          cause,
          message: `GitHub API returned invalid base64 for ${repoPath}`,
          path: repoPath,
          reason: "decode",
        }),
      try: () => decodeBase64(body.content),
    });

    return Option.some(content);
  });

const listGithubDirectory = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  directory: string
): Effect.Effect<readonly DocsMcpPageFile[], DocsMcpReadError> =>
  Effect.gen(function* listDirectory() {
    const response = yield* sendGithub(
      client,
      settings,
      `contents/${directory}`
    );

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpReadError({
        cause: response.status,
        message: `GitHub API error listing ${directory}: ${response.status}`,
        path: directory,
        reason: "response",
      });
    }

    const items = yield* response.json.pipe(
      Effect.flatMap(
        Schema.decodeUnknownEffect(Schema.Array(GithubContentItem))
      ),
      Effect.mapError(
        (cause) =>
          new DocsMcpReadError({
            cause,
            message: `GitHub API returned an unexpected listing for ${directory}`,
            path: directory,
            reason: "decode",
          })
      )
    );

    // oxlint-disable-next-line unicorn/no-array-method-this-argument -- Effect.forEach is the Effect combinator, not Array#forEach with a thisArg.
    const groups = yield* Effect.forEach(items, (item) => {
      if (item.type === "dir") {
        return listGithubDirectory(client, settings, item.path);
      }

      if (item.name.endsWith(".md") || item.name.endsWith(".mdx")) {
        return readGithubRepoFile(client, settings, item.path).pipe(
          Effect.map((file) =>
            Option.isNone(file)
              ? []
              : [
                  {
                    content: file.value,
                    path: relativeDocsPath(settings.docsBasePath, item.path),
                  },
                ]
          )
        );
      }

      return Effect.succeed([]);
    });

    return groups.flat();
  });

const resolveGithubPagePath = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  page: string
): Effect.Effect<Option.Option<string>, DocsMcpReadError> =>
  Effect.gen(function* resolvePage() {
    for (const candidate of docsMcpPagePathCandidates(page)) {
      const response = yield* sendGithub(
        client,
        settings,
        `contents/${settings.docsBasePath}/${candidate}`
      );

      if (response.status === 404) {
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        return yield* new DocsMcpReadError({
          cause: response.status,
          message: `GitHub API error: ${response.status}`,
          path: candidate,
          reason: "response",
        });
      }

      return Option.some(candidate);
    }

    return Option.none<string>();
  });

export const githubDocsMcpContentReaderLayer = (
  settings: GithubDocsMcpSettings
) =>
  Layer.effect(
    DocsMcpContentReader,
    Effect.gen(function* makeGithubReader() {
      const client = yield* HttpClient.HttpClient;

      return DocsMcpContentReader.of({
        listPageFiles: () =>
          listGithubDirectory(client, settings, settings.docsBasePath),
        readPageFile: (path) =>
          readGithubRepoFile(
            client,
            settings,
            `${settings.docsBasePath}/${path}`
          ),
        readSidebarConfig: () =>
          readGithubRepoFile(client, settings, settings.configPath),
        resolvePagePath: (page) =>
          resolveGithubPagePath(client, settings, page),
      });
    })
  );
