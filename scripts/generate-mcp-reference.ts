// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off globalFetch:off globalTimers:off newPromise:off -- This Node CLI fetches the live MCP tool list and writes the generated page outside an Effect runtime.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { Schema } from "effect";

import {
  canonicalToolsJson,
  parseToolsPayload,
  renderMcpReference,
} from "../packages/core/src/docs-refs-machine.ts";
import type { McpTool } from "../packages/core/src/docs-refs-machine.ts";

const SERVER = process.env.HYPERTASK_MCP_URL ?? "https://mcp.hypertask.ai/mcp";

const OUT = path.join(
  import.meta.dirname,
  "..",
  "apps",
  "site",
  "content",
  "docs",
  "api",
  "tools-reference.mdx"
);

const HELLO_NOTE = path.join(
  import.meta.dirname,
  "reference-notes",
  "hello.md"
);

const HtConfigSchema = Schema.Struct({ token: Schema.String });

const decodeHtConfig = Schema.decodeUnknownSync(
  Schema.fromJsonString(HtConfigSchema)
);

const readToken = (): string => {
  const token = process.env.HYPERTASK_MCP_TOKEN;

  if (token !== undefined && token.length > 0) {
    return token;
  }

  const config = decodeHtConfig(
    readFileSync(path.join(homedir(), ".hypertask", "config.json"), "utf8")
  );

  if (config.token.length === 0) {
    throw new Error("no token in ~/.hypertask/config.json");
  }

  return config.token;
};

const sleep = (milliseconds: number): Promise<void> =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });

const fetchTools = async (token: string): Promise<readonly McpTool[]> => {
  const response = await fetch(SERVER, {
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/list" }),
    headers: {
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    method: "POST",
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`tools/list returned ${response.status}`);
  }

  return parseToolsPayload(await response.text());
};

const retryable = /returned (?:403|429|50\d)/u;

const fetchToolsWithRetry = async (
  token: string,
  attempts: number
): Promise<readonly McpTool[]> => {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetchTools(token);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      lastError = failure;

      if (attempt >= attempts || !retryable.test(failure.message)) {
        throw failure;
      }

      const wait = attempt * 15_000;
      process.stderr.write(
        `${failure.message} - retrying in ${wait / 1000}s\n`
      );
      await sleep(wait);
    }
  }

  throw lastError ?? new Error("tools/list failed");
};

const schemaVersionOf = (tools: readonly McpTool[]): string =>
  createHash("sha256")
    .update(canonicalToolsJson(tools))
    .digest("hex")
    .slice(0, 12);

const main = async (): Promise<void> => {
  try {
    const savedResponse = process.argv[2];

    const tools =
      savedResponse === undefined
        ? await fetchToolsWithRetry(readToken(), 4)
        : parseToolsPayload(readFileSync(savedResponse, "utf8"));

    const helloNote = readFileSync(HELLO_NOTE, "utf8");
    const schemaVersion = schemaVersionOf(tools);

    writeFileSync(OUT, renderMcpReference(tools, helloNote, schemaVersion));
    process.stdout.write(
      `wrote ${OUT}: ${tools.length} tools (${schemaVersion})\n`
    );
  } catch {
    process.stderr.write(
      "<3>MCP reference generation failed; check token and tools/list availability\n"
    );
    process.exitCode = 1;
  }
};

await main();
