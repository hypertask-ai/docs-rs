import { Effect } from "effect";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

export const docsMcpServiceName = "hypertask-docs-mcp";

export const docsMcpCorsHeaders = {
  "access-control-allow-headers":
    "Content-Type, Authorization, mcp-session-id, Mcp-Protocol-Version",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-origin": "*",
} as const;

export const docsMcpHealthBody = {
  service: docsMcpServiceName,
  status: "ok",
} as const;

export const docsMcpHealthResponse = () =>
  HttpServerResponse.jsonUnsafe(docsMcpHealthBody, {
    contentType: "application/json",
    headers: docsMcpCorsHeaders,
  });

export const isDocsMcpHealthPath = (pathname: string) =>
  pathname === "/" || pathname === "/health";

export const docsMcpHealth = (
  request: HttpServerRequest.HttpServerRequest
): Effect.Effect<HttpServerResponse.HttpServerResponse> => {
  const { pathname } = new URL(request.url, "https://docs.hypertask.ai");

  if (request.method === "GET" && isDocsMcpHealthPath(pathname)) {
    return Effect.succeed(docsMcpHealthResponse());
  }

  return Effect.succeed(
    HttpServerResponse.text("Not found", {
      contentType: "text/plain; charset=utf-8",
      status: 404,
    })
  );
};
