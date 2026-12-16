import { DocsMcpWriteError } from "@hypertask-docs/core/docs-mcp-contracts";
import { Context, Effect, Layer, Option, Schema } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import type { GithubDocsMcpSettings } from "./docs-mcp-github.js";
import { docsMcpPagePathCandidates } from "./docs-mcp-reader.js";

export const docsPublishWorkflow = "publish-ratstack.yml";

const GithubFileShaSchema = Schema.Struct({
  sha: Schema.String,
});

export interface DocsMcpWritePageOutcome {
  readonly created: boolean;
}

export interface DocsMcpWriterService {
  readonly deletePage: (
    path: string,
    message: string
  ) => Effect.Effect<boolean, DocsMcpWriteError>;
  readonly resolvePagePath: (
    page: string
  ) => Effect.Effect<Option.Option<string>, DocsMcpWriteError>;
  readonly triggerDeploy: () => Effect.Effect<void, DocsMcpWriteError>;
  readonly updateSidebarConfig: (
    content: string,
    message: string
  ) => Effect.Effect<void, DocsMcpWriteError>;
  readonly writePage: (
    path: string,
    content: string,
    message: string
  ) => Effect.Effect<DocsMcpWritePageOutcome, DocsMcpWriteError>;
}

export class DocsMcpWriter extends Context.Service<
  DocsMcpWriter,
  DocsMcpWriterService
>()("@hypertask-docs/site/DocsMcpWriter") {}

export type DocsMcpWriteTool =
  | "delete_page"
  | "trigger_deploy"
  | "update_sidebar_config"
  | "write_page";

export interface DocsMcpWritePolicy {
  readonly authorize: (tool: DocsMcpWriteTool) => Effect.Effect<boolean>;
}

export class DocsMcpWriteAccess extends Context.Service<
  DocsMcpWriteAccess,
  DocsMcpWritePolicy
>()("@hypertask-docs/site/DocsMcpWriteAccess") {
  static readonly allowAll = Layer.succeed(
    DocsMcpWriteAccess,
    DocsMcpWriteAccess.of({
      authorize: () => Effect.succeed(true),
    })
  );

  static readonly denyAll = Layer.succeed(
    DocsMcpWriteAccess,
    DocsMcpWriteAccess.of({
      authorize: () => Effect.succeed(false),
    })
  );
}

interface GithubPutBody {
  readonly branch: string;
  readonly content: string;
  readonly message: string;
  readonly sha?: string | undefined;
}

interface GithubDeleteBody {
  readonly branch: string;
  readonly message: string;
  readonly sha: string;
}

const githubBaseUrl = (settings: GithubDocsMcpSettings) =>
  `https://api.github.com/repos/${settings.owner}/${settings.repo}`;

const contentsUrl = (settings: GithubDocsMcpSettings, repoPath: string) =>
  `${githubBaseUrl(settings)}/contents/${repoPath}?ref=${encodeURIComponent(settings.branch)}`;

const githubHeaders = (settings: GithubDocsMcpSettings) => ({
  accept: "application/vnd.github.v3+json",
  authorization: `Bearer ${settings.token}`,
  "content-type": "application/json",
  "user-agent": "hypertask-docs-mcp",
});

const getContentsRequest = (
  settings: GithubDocsMcpSettings,
  repoPath: string
) =>
  HttpClientRequest.get(contentsUrl(settings, repoPath)).pipe(
    HttpClientRequest.setHeaders(githubHeaders(settings))
  );

const putContentsRequest = (
  settings: GithubDocsMcpSettings,
  repoPath: string,
  body: GithubPutBody
) =>
  HttpClientRequest.put(`${githubBaseUrl(settings)}/contents/${repoPath}`).pipe(
    HttpClientRequest.setHeaders(githubHeaders(settings)),
    HttpClientRequest.bodyJsonUnsafe(body)
  );

const deleteContentsRequest = (
  settings: GithubDocsMcpSettings,
  repoPath: string,
  body: GithubDeleteBody
) =>
  HttpClientRequest.delete(
    `${githubBaseUrl(settings)}/contents/${repoPath}`
  ).pipe(
    HttpClientRequest.setHeaders(githubHeaders(settings)),
    HttpClientRequest.bodyJsonUnsafe(body)
  );

const sendRequest = (
  client: HttpClient.HttpClient,
  request: HttpClientRequest.HttpClientRequest,
  path: string
) =>
  client.execute(request).pipe(
    Effect.mapError(
      (cause) =>
        new DocsMcpWriteError({
          cause,
          message: `GitHub request failed for ${path}`,
          path,
          reason: "request",
        })
    )
  );

const existingFileSha = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  repoPath: string
): Effect.Effect<Option.Option<string>, DocsMcpWriteError> =>
  Effect.gen(function* readExistingFileSha() {
    const response = yield* sendRequest(
      client,
      getContentsRequest(settings, repoPath),
      repoPath
    );

    if (response.status === 404) {
      return Option.none<string>();
    }

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpWriteError({
        cause: response.status,
        message: `GitHub API error: ${response.status}`,
        path: repoPath,
        reason: "response",
      });
    }

    const body = yield* response.json.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(GithubFileShaSchema)),
      Effect.mapError(
        (cause) =>
          new DocsMcpWriteError({
            cause,
            message: `GitHub API returned an unexpected file response for ${repoPath}`,
            path: repoPath,
            reason: "decode",
          })
      )
    );

    return Option.some(body.sha);
  });

const encodeBase64 = (value: string) => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }

  return btoa(binary);
};

const putFile = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  repoPath: string,
  content: string,
  message: string
): Effect.Effect<DocsMcpWritePageOutcome, DocsMcpWriteError> =>
  Effect.gen(function* writeFile() {
    const existing = yield* existingFileSha(client, settings, repoPath);
    const sha = Option.getOrUndefined(existing);
    const encodedContent = encodeBase64(content);

    const body: GithubPutBody =
      sha === undefined
        ? { branch: settings.branch, content: encodedContent, message }
        : {
            branch: settings.branch,
            content: encodedContent,
            message,
            sha,
          };

    const response = yield* sendRequest(
      client,
      putContentsRequest(settings, repoPath, body),
      repoPath
    );

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpWriteError({
        cause: response.status,
        message: `GitHub write failed (${response.status})`,
        path: repoPath,
        reason: "response",
      });
    }

    return { created: sha === undefined };
  });

const deleteFile = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  repoPath: string,
  message: string
): Effect.Effect<boolean, DocsMcpWriteError> =>
  Effect.gen(function* removeFile() {
    const fullPath = `${settings.docsBasePath}/${repoPath}`;
    const existing = yield* existingFileSha(client, settings, fullPath);

    if (Option.isNone(existing)) {
      return false;
    }

    const body: GithubDeleteBody = {
      branch: settings.branch,
      message,
      sha: existing.value,
    };

    const response = yield* sendRequest(
      client,
      deleteContentsRequest(settings, fullPath, body),
      fullPath
    );

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpWriteError({
        cause: response.status,
        message: `GitHub delete failed (${response.status})`,
        path: fullPath,
        reason: "response",
      });
    }

    return true;
  });

const resolvePagePath = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings,
  page: string
): Effect.Effect<Option.Option<string>, DocsMcpWriteError> =>
  Effect.gen(function* resolvePage() {
    for (const candidate of docsMcpPagePathCandidates(page)) {
      const repoPath = `${settings.docsBasePath}/${candidate}`;

      const response = yield* sendRequest(
        client,
        getContentsRequest(settings, repoPath),
        repoPath
      );

      if (response.status >= 200 && response.status < 300) {
        return Option.some(candidate);
      }

      if (response.status !== 404) {
        return yield* new DocsMcpWriteError({
          cause: response.status,
          message: `GitHub API error: ${response.status}`,
          path: repoPath,
          reason: "response",
        });
      }
    }

    return Option.none<string>();
  });

const dispatchWorkflow = (
  client: HttpClient.HttpClient,
  settings: GithubDocsMcpSettings
): Effect.Effect<void, DocsMcpWriteError> =>
  Effect.gen(function* dispatchPublishWorkflow() {
    const path = `actions/workflows/${docsPublishWorkflow}/dispatches`;

    const request = HttpClientRequest.post(
      `${githubBaseUrl(settings)}/${path}`
    ).pipe(
      HttpClientRequest.setHeaders(githubHeaders(settings)),
      HttpClientRequest.bodyJsonUnsafe({ ref: settings.branch })
    );

    const response = yield* sendRequest(client, request, path);

    if (response.status < 200 || response.status >= 300) {
      return yield* new DocsMcpWriteError({
        cause: response.status,
        message: `GitHub workflow dispatch failed (${response.status})`,
        path,
        reason: "response",
      });
    }
  });

export const githubDocsMcpWriterLayer = (settings: GithubDocsMcpSettings) =>
  Layer.effect(
    DocsMcpWriter,
    Effect.gen(function* makeGithubWriter() {
      const client = yield* HttpClient.HttpClient;

      return DocsMcpWriter.of({
        deletePage: (path, message) =>
          deleteFile(client, settings, path, message),
        resolvePagePath: (page) => resolvePagePath(client, settings, page),
        triggerDeploy: () => dispatchWorkflow(client, settings),
        updateSidebarConfig: (content, message) =>
          putFile(client, settings, settings.configPath, content, message).pipe(
            Effect.asVoid
          ),
        writePage: (path, content, message) =>
          putFile(
            client,
            settings,
            `${settings.docsBasePath}/${path}`,
            content,
            message
          ),
      });
    })
  );
