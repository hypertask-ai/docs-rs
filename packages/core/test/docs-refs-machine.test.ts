// @effect-diagnostics nodeBuiltinImport:off -- This test reads the repository workflows and reference notes from disk.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  DOCS_REFS_COMMIT_MESSAGE,
  DOCS_REFS_CRON,
  DOCS_REFS_ENVIRONMENT,
  DOCS_REFS_FILES,
  DOCS_REFS_ISSUE_TITLE,
  DOCS_REFS_MCP_FILE,
  DOCS_REFS_REMOTE,
  canonicalToolsJson,
  catalogPaths,
  checkAgentToken,
  docsRefsAction,
  docsRefsIssueBody,
  parseCliCatalog,
  parseHelpCommands,
  parseToolsPayload,
  renderCliReference,
  renderMcpReference,
  runDocsRefsMachine,
  scheduledEnvProblems,
  walkHelp,
} from "../src/docs-refs-machine.js";
import type {
  CliHelpEntry,
  DocsRefsInput,
  McpTool,
  WorkflowSource,
} from "../src/docs-refs-machine.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const helloNote = readFileSync(
  path.join(repoRoot, "scripts/reference-notes/hello.md"),
  "utf-8"
);

const loginNote = readFileSync(
  path.join(repoRoot, "scripts/reference-notes/login.md"),
  "utf-8"
);

const workflowDirectory = path.join(repoRoot, ".github/workflows");

const workflowSources: readonly WorkflowSource[] = readdirSync(
  workflowDirectory
)
  .toSorted((left, right) => left.localeCompare(right, "en"))
  .flatMap((name) =>
    /\.ya?ml$/u.test(name)
      ? [
          {
            content: readFileSync(path.join(workflowDirectory, name), "utf-8"),
            name,
          },
        ]
      : []
  );

const docsRefsWorkflow =
  workflowSources.find((workflow) => workflow.name === "docs-refs.yml")
    ?.content ?? "";

const toolsPayload = JSON.stringify({
  result: {
    tools: [
      {
        description:
          "Does: use {ticket} <tag> safely | now\nUse when: listing work.",
        inputSchema: {
          properties: {
            action: {
              description: "Operation to perform.",
              enum: ["list", "get"],
            },
            z: {
              description: "a | b\nnew row",
              type: "string",
            },
          },
          required: ["action"],
          type: "object",
        },
        name: "hypertask_tasks",
      },
      { name: "hypertask_hello" },
      {
        description: "Say hello",
        inputSchema: {
          properties: {
            input: {
              anyOf: [{ title: "hello" }],
            },
          },
        },
        name: "hypertask_user_context",
      },
    ],
  },
});

const tools: readonly McpTool[] = parseToolsPayload(
  `event: message\ndata: ${toolsPayload}\n`
);

const rootHelp = `hypertask fixture
Usage: hypertask <command>

Commands:
  task          Manage tasks
  project
      Manage boards
  status        Show status
  login         Sign in

Options:
  --help        Show help`;

const taskHelp = `Manage tasks

Usage: hypertask task <command>

Commands:
  list
      List tasks
  get
      Get a task`;

const loginHelp = `Usage: hypertask login [options]

Options:
  --token <jwt>
      JWT token`;

const cliCatalog = parseCliCatalog(
  JSON.stringify({
    commands: [{ commands: [{ name: "list" }], name: "task" }],
  })
);

const cliEntries: readonly CliHelpEntry[] = walkHelp((helpPath) => {
  const key = helpPath.join(" ");

  if (key === "") {
    return rootHelp;
  }

  if (key === "task") {
    return taskHelp;
  }

  if (key === "login") {
    return loginHelp;
  }

  return `Usage: hypertask ${key}`;
}, catalogPaths(cliCatalog));

const agentToken = (agentId: string): string =>
  [
    "e30",
    Buffer.from(JSON.stringify({ agentId, userId: 1 })).toString("base64url"),
    "sig",
  ].join(".");

const baseInput = (overrides: Partial<DocsRefsInput>): DocsRefsInput => ({
  buildSucceeded: true,
  cliEntries,
  cliVersion: "hypertask 0.2.68 (zig)",
  current: { cli: "old cli", mcp: "old mcp" },
  expectedAgentId: "agent-a",
  failureIssueOpen: false,
  helloNote,
  loginNote,
  publishEnabled: true,
  schemaVersion: "schema-test",
  token: agentToken("agent-a"),
  tools,
  ...overrides,
});

const renderedPages = (input: DocsRefsInput) => ({
  cli: renderCliReference(input.cliEntries, input.cliVersion, input.loginNote),
  mcp: renderMcpReference(input.tools, input.helloNote, input.schemaVersion),
});

describe("docs reference rendering", () => {
  it("produces both reference pages in the old job's format", () => {
    const mcp = renderMcpReference(tools, helloNote, "schema-test");

    const cli = renderCliReference(
      cliEntries,
      "hypertask 0.2.68 (zig)",
      loginNote
    );

    expect(mcp).toContain("title: MCP Tools Reference");
    expect(mcp).toContain(
      "import { Aside } from '@astrojs/starlight/components';"
    );
    expect(mcp).toContain(
      "**Source:** Live MCP `tools/list`. Schema version `schema-test`."
    );
    expect(mcp).toContain("**3 tools.**");
    expect(mcp).toContain("### `hypertask_tasks`");
    expect(mcp).toContain("## Getting started");
    expect(mcp).toContain("## Context and projects");
    expect(mcp).toContain("## Tasks");
    expect(mcp).toContain(
      "| `action` | `list` \\| `get` | Yes | Operation to perform. |"
    );
    expect(mcp).toContain("| `z` | string | No | a \\| b new row |");
    expect(mcp).toContain("#### Input for `hello`");
    expect(mcp.split("##### Hello guided start")).toHaveLength(3);
    expect(mcp).not.toContain("undefined");

    expect(cli).toContain("title: CLI Commands");
    expect(cli).toContain(
      "**Source:** Hypertask CLI `hypertask 0.2.68 (zig)`."
    );
    expect(cli).toContain(`**${cliEntries.length - 1} commands.**`);
    expect(cli).toContain("## `hypertask`");
    expect(cli).toContain("## `hypertask task list`");
    expect(cli).toContain("## `hypertask login`");
    expect(cli).toContain("### Guided start after token login");
    expect(cli.split("### Guided start after token login")).toHaveLength(2);
    expect(cli).toContain("signedInAs");
    expect(cli).not.toContain("undefined");

    const fenced = renderCliReference(
      [{ help: "run ``` inside", path: ["demo"] }],
      "test",
      ""
    );

    expect(fenced).toContain("````text");
    expect(parseHelpCommands(rootHelp)).toEqual([
      "login",
      "project",
      "status",
      "task",
    ]);
    expect(parseHelpCommands(taskHelp)).toEqual(["get", "list"]);
    expect(parseHelpCommands("Usage: hypertask\nRun --json")).toEqual([]);
    expect(() => walkHelp(() => "", [])).toThrow("empty help");
  });

  it("canonicalizes tools independently of input order", () => {
    expect(canonicalToolsJson(tools)).toBe(
      canonicalToolsJson([...tools].toReversed())
    );
    expect(parseToolsPayload(toolsPayload)).toEqual(tools);
    expect(() => parseToolsPayload("{}")).toThrow("no tools");
    expect(() => parseToolsPayload("event: empty")).toThrow("no data");
  });
});

describe("docs reference agent login", () => {
  it("accepts only the configured agent login", () => {
    const personal = [
      "e30",
      Buffer.from(JSON.stringify({ userId: 1 })).toString("base64url"),
      "sig",
    ].join(".");

    expect(checkAgentToken(agentToken("agent-a"), "agent-a")).toBe("");
    expect(checkAgentToken(agentToken("agent-b"), "agent-a")).toBe(
      "token belongs to a different agent"
    );
    expect(checkAgentToken(personal, "agent-a")).toBe(
      "token is not an agent login"
    );
    expect(checkAgentToken("not-a-jwt", "agent-a")).toBe(
      "token is not an agent login"
    );
    expect(checkAgentToken("", "agent-a")).toBe(
      "DOCS_REFS_HT_TOKEN is not set"
    );
    expect(checkAgentToken(agentToken("agent-a"), "")).toBe(
      "DOCS_REFS_AGENT_ID is not set"
    );
  });
});

describe("docs references refresh machine", () => {
  it.effect("publishes both pages when changed and publishing is enabled", () =>
    Effect.gen(function* publishesReferences() {
      const outcome = yield* runDocsRefsMachine(baseInput({}));

      const push = outcome.actions.find((action) =>
        docsRefsAction.$is("PushReferences")(action)
      );

      expect(outcome.status).toBe("done");
      expect(outcome.changed).toEqual([...DOCS_REFS_FILES]);
      expect(outcome.skippedReason).toBeUndefined();
      expect(outcome.pages?.mcp).toContain("title: MCP Tools Reference");
      expect(outcome.pages?.cli).toContain("title: CLI Commands");
      expect(push).toBeDefined();

      if (push !== undefined && docsRefsAction.$is("PushReferences")(push)) {
        expect(push.commitMessage).toBe(DOCS_REFS_COMMIT_MESSAGE);
        expect(push.files).toEqual([...DOCS_REFS_FILES]);
        expect(push.remote).toBe(DOCS_REFS_REMOTE);
      }
    })
  );

  it.effect(
    "leaves the repository untouched when publishing is off even when pages changed",
    () =>
      Effect.gen(function* skipsPublishing() {
        const outcome = yield* runDocsRefsMachine(
          baseInput({ publishEnabled: false })
        );

        expect(outcome.status).toBe("done");
        expect(outcome.changed).toEqual([...DOCS_REFS_FILES]);
        expect(outcome.skippedReason).toBe("publish-disabled");
        expect(outcome.actions).toEqual([]);
        expect(
          outcome.actions.some((action) =>
            docsRefsAction.$is("PushReferences")(action)
          )
        ).toBe(false);
      })
  );

  it.effect("opens, updates, and closes the failure issue across runs", () =>
    Effect.gen(function* tracksFailureIssue() {
      const opened = yield* runDocsRefsMachine(
        baseInput({ buildSucceeded: false })
      );

      expect(opened.status).toBe("failed");
      expect(opened.problem).toBe("build failed");
      expect(opened.changed).toEqual([]);
      expect(opened.actions).toEqual([
        docsRefsAction.OpenFailureIssue({
          body: docsRefsIssueBody("build failed"),
          title: DOCS_REFS_ISSUE_TITLE,
        }),
      ]);

      const updated = yield* runDocsRefsMachine(
        baseInput({ buildSucceeded: false, failureIssueOpen: true })
      );

      expect(updated.status).toBe("failed");
      expect(updated.actions).toEqual([
        docsRefsAction.UpdateFailureIssue({
          body: docsRefsIssueBody("build failed"),
          title: DOCS_REFS_ISSUE_TITLE,
        }),
      ]);
      expect(
        updated.actions.some((action) =>
          docsRefsAction.$is("PushReferences")(action)
        )
      ).toBe(false);

      const base = baseInput({});
      const current = renderedPages(base);

      const recovered = yield* runDocsRefsMachine(
        baseInput({ current, failureIssueOpen: true })
      );

      expect(recovered.status).toBe("done");
      expect(recovered.skippedReason).toBe("unchanged");
      expect(recovered.actions).toEqual([
        docsRefsAction.CloseFailureIssue({
          title: DOCS_REFS_ISSUE_TITLE,
        }),
      ]);
    })
  );

  it.effect("fails an agent login mismatch before generation", () =>
    Effect.gen(function* refusesMismatchedAgent() {
      const outcome = yield* runDocsRefsMachine(
        baseInput({ expectedAgentId: "agent-a", token: agentToken("agent-b") })
      );

      expect(outcome.status).toBe("failed");
      expect(outcome.problem).toBe("token belongs to a different agent");
      expect(outcome.pages).toBeUndefined();
      expect(outcome.changed).toEqual([]);
      expect(outcome.actions).toEqual([
        docsRefsAction.OpenFailureIssue({
          body: docsRefsIssueBody("token belongs to a different agent"),
          title: DOCS_REFS_ISSUE_TITLE,
        }),
      ]);
    })
  );
});

describe("docs references workflow", () => {
  it("runs every 30 minutes from main with pinned actions and the scheduled-jobs guard", () => {
    expect(docsRefsWorkflow.length).toBeGreaterThan(0);
    expect(docsRefsWorkflow).toContain(`cron: "${DOCS_REFS_CRON}"`);
    expect(docsRefsWorkflow).toContain("workflow_dispatch:");
    expect(docsRefsWorkflow).toContain(
      "vars.DOCS_REFS_ENABLED == 'true' && github.ref == 'refs/heads/main'"
    );
    expect(docsRefsWorkflow).toContain(`environment: ${DOCS_REFS_ENVIRONMENT}`);

    const uses = [
      ...docsRefsWorkflow.matchAll(/^\s*uses:\s*(?<action>\S+)$/gmu),
    ].map((match) => match.groups?.action ?? "");

    expect(uses).toEqual([
      "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683",
      "actions/setup-node@39370e3970a6d050c480ffad4ff0ed4d3fdee5af",
    ]);

    for (const expected of [
      "node scripts/check-agent-token.ts",
      "node scripts/generate-mcp-reference.ts",
      "node scripts/generate-cli-reference.ts",
      "pnpm exec oxfmt",
      "pnpm turbo run build",
      "secrets.DOCS_REFS_HT_TOKEN",
      "vars.DOCS_REFS_AGENT_ID",
      "vars.DOCS_REFS_PUBLISH",
      "secrets.DOCS_REFS_PUSH_KEY",
      "apps/site/content/docs/api/tools-reference.mdx",
      "apps/site/content/docs/cli/commands.mdx",
      "hypertask-docs-refs@users.noreply.github.com",
      "git@github.com:hypertask-ai/docs-rs.git",
      DOCS_REFS_ISSUE_TITLE,
      "gh issue close",
      "gh issue create",
    ]) {
      expect(docsRefsWorkflow).toContain(expected);
    }

    expect(DOCS_REFS_MCP_FILE).toBe(DOCS_REFS_FILES[0]);
  });

  it("keeps the scheduled-jobs environment on docs-refs.yml alone", () => {
    expect(scheduledEnvProblems(workflowSources)).toEqual([]);
    expect(
      scheduledEnvProblems([
        { content: docsRefsWorkflow, name: "docs-refs.yml" },
        {
          content:
            "on:\n  pull_request_target:\njobs:\n  sneaky:\n    environment: scheduled-jobs\n",
          name: "sneaky.yml",
        },
      ])
    ).toEqual([
      "sneaky.yml names the scheduled-jobs environment; only docs-refs.yml may",
    ]);
    expect(
      scheduledEnvProblems([
        {
          content: docsRefsWorkflow.replace(
            "  workflow_dispatch:",
            "  pull_request:"
          ),
          name: "docs-refs.yml",
        },
      ])
    ).toEqual([
      "docs-refs.yml must run only on schedule and workflow_dispatch",
    ]);
  });
});
