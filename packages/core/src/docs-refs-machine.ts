import { watchActor } from "@hypertask-docs/capability/actor-watch";
import {
  createEffectActor,
  createEffectLogic,
  join,
  setupEffect,
} from "@xstate/effect";
import { Data, Effect, Option, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";
import { types } from "xstate";

export const DOCS_REFS_MCP_FILE =
  "apps/site/content/docs/api/tools-reference.mdx";

export const DOCS_REFS_CLI_FILE = "apps/site/content/docs/cli/commands.mdx";

export const DOCS_REFS_FILES = [
  DOCS_REFS_MCP_FILE,
  DOCS_REFS_CLI_FILE,
] as const;

export const DOCS_REFS_COMMIT_MESSAGE =
  "docs: refresh generated MCP and CLI references";

export const DOCS_REFS_REMOTE = "git@github.com:hypertask-ai/docs-rs.git";

export const DOCS_REFS_ISSUE_TITLE = "Docs references are not refreshing";

export const DOCS_REFS_WORKFLOW = "docs-refs.yml";

export const DOCS_REFS_ENVIRONMENT = "scheduled-jobs";

export const DOCS_REFS_CRON = "0,30 * * * *";

export interface WorkflowSource {
  readonly content: string;
  readonly name: string;
}

const forbiddenTrigger =
  /^\s*(?:pull_request|pull_request_target|workflow_call|workflow_run|repository_dispatch)\s*:/mu;

export const scheduledEnvProblems = (
  workflows: readonly WorkflowSource[]
): readonly string[] => {
  const naming = workflows
    .filter((workflow) => /\.ya?ml$/u.test(workflow.name))
    .filter((workflow) => workflow.content.includes(DOCS_REFS_ENVIRONMENT));

  const problems = naming.flatMap((workflow) =>
    workflow.name === DOCS_REFS_WORKFLOW
      ? []
      : [
          `${workflow.name} names the scheduled-jobs environment; only ${DOCS_REFS_WORKFLOW} may`,
        ]
  );

  const allowed = workflows.find(
    (workflow) => workflow.name === DOCS_REFS_WORKFLOW
  );

  if (allowed !== undefined && forbiddenTrigger.test(allowed.content)) {
    problems.push(
      `${DOCS_REFS_WORKFLOW} must run only on schedule and workflow_dispatch`
    );
  }

  return problems;
};

export interface McpParameter {
  readonly anyOf?: readonly McpParameter[];
  readonly default?: Schema.Json;
  readonly description?: string;
  readonly enum?: readonly Schema.Json[];
  readonly items?: McpParameter;
  readonly properties?: Readonly<Record<string, McpParameter>>;
  readonly required?: readonly string[];
  readonly title?: string;
  readonly type?: string;
}

export const McpParameterSchema: Schema.Codec<McpParameter> = Schema.Struct({
  anyOf: Schema.optionalKey(
    Schema.Array(Schema.suspend(() => McpParameterSchema))
  ),
  default: Schema.optionalKey(Schema.Json),
  description: Schema.optionalKey(Schema.String),
  enum: Schema.optionalKey(Schema.Array(Schema.Json)),
  items: Schema.optionalKey(Schema.suspend(() => McpParameterSchema)),
  properties: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.suspend(() => McpParameterSchema)
    )
  ),
  required: Schema.optionalKey(Schema.Array(Schema.String)),
  title: Schema.optionalKey(Schema.String),
  type: Schema.optionalKey(Schema.String),
});

export interface McpTool {
  readonly description?: string;
  readonly inputSchema?: McpParameter;
  readonly name: string;
}

export const McpToolSchema: Schema.Codec<McpTool> = Schema.Struct({
  description: Schema.optionalKey(Schema.String),
  inputSchema: Schema.optionalKey(McpParameterSchema),
  name: Schema.String,
});

const ToolsResponseSchema = Schema.Struct({
  result: Schema.optionalKey(
    Schema.Struct({
      tools: Schema.optionalKey(Schema.Array(McpToolSchema)),
    })
  ),
});

export const parseToolsPayload = (body: string): readonly McpTool[] => {
  const trimmed = body.trimStart();

  const frame = trimmed.startsWith("{")
    ? trimmed
    : trimmed
        .split("\n")
        .find((line) => line.startsWith("data: "))
        ?.slice(6);

  if (frame === undefined || frame.length === 0) {
    throw new Error("no data frame in the tools/list response");
  }

  const decoded = Schema.decodeUnknownSync(
    Schema.fromJsonString(ToolsResponseSchema)
  )(frame);

  const tools = decoded.result?.tools;

  if (tools === undefined || tools.length === 0) {
    throw new Error("tools/list returned no tools");
  }

  return tools;
};

const JsonRecord = Schema.Record(Schema.String, Schema.Json);

const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json));

const canonicalJson = (value: Schema.Json): Schema.Json => {
  if (Array.isArray(value)) {
    return value.map(canonicalJson);
  }

  if (Schema.is(JsonRecord)(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((key) => [key, canonicalJson(value[key] ?? null)])
    );
  }

  return value;
};

export const canonicalToolsJson = (tools: readonly McpTool[]): string => {
  const sorted = [...tools].toSorted((left, right) =>
    left.name.localeCompare(right.name, "en")
  );

  return JSON.stringify(canonicalJson(decodeJson(JSON.stringify(sorted))));
};

const emptyParameter: McpParameter = {};

const escapeText = (value: string): string =>
  value
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("{", "&#123;");

const escapeCell = (value: string): string =>
  escapeText(value).replaceAll("|", "\\|").replaceAll(/\n+/gu, " ").trim();

const formatJson = (value: Schema.Json): string => {
  if (Schema.is(Schema.String)(value)) {
    return value;
  }

  if (Schema.is(Schema.Number)(value)) {
    return String(value);
  }

  if (Schema.is(Schema.Boolean)(value)) {
    return value ? "true" : "false";
  }

  if (value === null) {
    return "null";
  }

  return JSON.stringify(value);
};

const typeOf = (schema: McpParameter): string => {
  if (schema.enum !== undefined) {
    return schema.enum.map((value) => `\`${formatJson(value)}\``).join(" | ");
  }

  if (schema.anyOf !== undefined) {
    return schema.anyOf.map(typeOf).join(" | ");
  }

  if (schema.type === "array") {
    return `${typeOf(schema.items ?? emptyParameter)}[]`;
  }

  return schema.type ?? "any";
};

export const parameterTable = (
  inputSchema: McpParameter | undefined
): string => {
  const schema = inputSchema ?? emptyParameter;
  const properties = schema.properties ?? {};
  const names = Object.keys(properties).toSorted();

  if (names.length === 0) {
    return "_Takes no parameters._";
  }

  const required = new Set(schema.required);

  const rows = names.map((name) => {
    const property = properties[name] ?? emptyParameter;

    const fallback =
      property.default === undefined
        ? ""
        : ` Defaults to \`${formatJson(property.default)}\`.`;

    return `| \`${name}\` | ${escapeCell(typeOf(property))} | ${required.has(name) ? "Yes" : "No"} | ${escapeCell((property.description ?? "") + fallback)} |`;
  });

  return [
    "| Parameter | Type | Required | Description |",
    "|-----------|------|----------|-------------|",
    ...rows,
  ].join("\n");
};

const referenceGroups: readonly (readonly [string, RegExp])[] = [
  ["Getting started", /^hypertask_hello$/u],
  [
    "Context and projects",
    /(?:user_context|projects|project_members|create_board|create_label)/u,
  ],
  ["Comments", /comment/u],
  [
    "Tasks",
    /(?:_tasks?$|create_task|update_task|assign_user|move_task|attach_files|link_tasks)/u,
  ],
  [
    "Agent coordination",
    /(?:agent_presence|board_manifest|board_playbook|decision_request|task_context)/u,
  ],
  ["Drafts", /draft/u],
  ["Pages", /page/u],
  ["Sections", /section/u],
  ["Views", /view/u],
  ["Skills", /skill/u],
  ["Inbox", /inbox/u],
  ["Time tracking", /time/u],
];

const groupOf = (name: string): string =>
  referenceGroups.find(([, pattern]) => pattern.test(name))?.[0] ?? "Other";

const variantSection = (
  toolName: string,
  variant: McpParameter,
  helloNote: string
): string => {
  const extra =
    toolName === "hypertask_user_context" && variant.title === "hello"
      ? `\n\n${helloNote}`
      : "";

  return `\n#### Input for \`${escapeText(variant.title ?? "action")}\`\n\n${parameterTable(variant)}${extra}`;
};

const toolSection = (tool: McpTool, helloNote: string): string =>
  [
    `### \`${tool.name}\``,
    "",
    escapeText(tool.description ?? ""),
    "",
    parameterTable(tool.inputSchema),
    ...(tool.name === "hypertask_hello" ? ["", helloNote] : []),
    ...(tool.inputSchema?.properties?.input?.anyOf ?? []).map((variant) =>
      variantSection(tool.name, variant, helloNote)
    ),
  ].join("\n");

export const renderMcpReference = (
  tools: readonly McpTool[],
  helloNote: string,
  schemaVersion: string
): string => {
  const grouped = new Map<string, McpTool[]>([
    ...referenceGroups.map(([label]): readonly [string, McpTool[]] => [
      label,
      [],
    ]),
    ["Other", []],
  ]);

  const sorted = [...tools].toSorted((left, right) =>
    left.name.localeCompare(right.name, "en")
  );

  for (const tool of sorted) {
    grouped.get(groupOf(tool.name))?.push(tool);
  }

  const trimmedNote = helloNote.trim();

  const sections = [...grouped]
    .flatMap(([label, group]) =>
      group.length === 0
        ? []
        : [
            `## ${label}\n\n${group
              .map((tool) => toolSection(tool, trimmedNote))
              .join("\n\n")}`,
          ]
    )
    .join("\n\n---\n\n");

  return `---
title: MCP Tools Reference
description: Every tool the Hypertask MCP server exposes, with its parameters.
---

import { Aside } from '@astrojs/starlight/components';

{/* Generated by scripts/generate-mcp-reference.mjs from the live tools/list response. Do not edit by hand. */}

Every tool the Hypertask MCP server exposes at \`https://mcp.hypertask.ai/mcp\`, with its parameters. Requests need a \`Bearer\` token in the \`Authorization\` header.

<Aside type="tip">
This page is generated from the server's own \`tools/list\` response, so it cannot drift from what an agent actually gets. Start with \`hypertask_user_context\` and \`action: "hello"\` for the welcome map.
</Aside>

<Aside type="note">
Built-in chat has its own tool catalogue. See [What AI chat can do](/features/ai-chat-capabilities/) for surface differences.

Each resource tool selects an operation with \`action\`; put its fields in \`input\`. See [MCP Integration](/mcp/overview/) for connection instructions.
</Aside>

**Source:** Live MCP \`tools/list\`. Schema version \`${schemaVersion}\`.

**${tools.length} tools.**

---

${sections}
`;
};

export interface CliCatalogCommand {
  readonly commands?: readonly CliCatalogCommand[];
  readonly name: string;
}

export interface CliCatalog {
  readonly commands?: readonly CliCatalogCommand[];
}

const CliCatalogCommandSchema: Schema.Codec<CliCatalogCommand> = Schema.Struct({
  commands: Schema.optionalKey(
    Schema.Array(Schema.suspend(() => CliCatalogCommandSchema))
  ),
  name: Schema.String,
});

export const CliCatalogSchema: Schema.Codec<CliCatalog> = Schema.Struct({
  commands: Schema.optionalKey(Schema.Array(CliCatalogCommandSchema)),
});

export const parseCliCatalog = (body: string): CliCatalog =>
  Schema.decodeUnknownSync(Schema.fromJsonString(CliCatalogSchema))(body);

const catalogPathsFrom = (
  catalog: CliCatalog,
  parent: readonly string[]
): readonly (readonly string[])[] =>
  (catalog.commands ?? []).flatMap((command) => {
    const path: readonly string[] = [...parent, command.name];

    return [path, ...catalogPathsFrom(command, path)];
  });

export const catalogPaths = (
  catalog: CliCatalog
): readonly (readonly string[])[] => catalogPathsFrom(catalog, []);

export const parseHelpCommands = (help: string): readonly string[] => {
  const lines = help.split("\n");
  const start = lines.findIndex((line) => /^Commands:\s*$/u.test(line));

  if (start === -1) {
    return [];
  }

  const block: string[] = [];

  for (const line of lines.slice(start + 1)) {
    if (line.length > 0 && /^\S/u.test(line)) {
      break;
    }

    block.push(line);
  }

  const names = block.flatMap((line) => {
    const name = /^ {2}(?<name>[a-z][a-z0-9-]*)(?: {2,}.*)?$/u.exec(line)
      ?.groups?.name;

    return name === undefined ? [] : [name];
  });

  return [...new Set(names)].toSorted();
};

export interface CliHelpEntry {
  readonly help: string;
  readonly path: readonly string[];
}

export const CliHelpEntrySchema: Schema.Codec<CliHelpEntry> = Schema.Struct({
  help: Schema.String,
  path: Schema.Array(Schema.String),
});

export const walkHelp = (
  readHelp: (path: readonly string[]) => string,
  seeds: readonly (readonly string[])[]
): readonly CliHelpEntry[] => {
  const pending: (readonly string[])[] = [[], ...seeds];
  const seen = new Map<string, CliHelpEntry>();

  while (pending.length > 0) {
    const path = pending.shift();

    if (path === undefined) {
      break;
    }

    const key = path.join(" ");

    if (seen.has(key)) {
      continue;
    }

    const help = readHelp(path).replaceAll("\r\n", "\n").trim();

    if (help.length === 0) {
      throw new Error(`empty help for hypertask ${key}`);
    }

    seen.set(key, { help, path });

    for (const command of parseHelpCommands(help)) {
      pending.push([...path, command]);
    }

    if (seen.size > 1000) {
      throw new Error("help tree exceeded 1000 commands");
    }
  }

  return [...seen.values()].toSorted((left, right) =>
    left.path.join(" ").localeCompare(right.path.join(" "), "en")
  );
};

const longestBacktickRun = (help: string): number => {
  let longest = 0;
  let current = 0;

  for (const character of help) {
    if (character === "`") {
      current += 1;
      longest = Math.max(longest, current);
    } else {
      current = 0;
    }
  }

  return longest;
};

export const renderCliReference = (
  entries: readonly CliHelpEntry[],
  version: string,
  loginNote: string
): string => {
  const note = loginNote.trim();

  const sections = entries.map(({ help, path }) => {
    const fence = "`".repeat(Math.max(3, longestBacktickRun(help) + 1));
    const command = path.length > 0 ? ` ${path.join(" ")}` : "";
    const login = path.join(" ") === "login" ? `\n\n${note}` : "";

    return `## \`hypertask${command}\`\n\n${fence}text\n${help}\n${fence}${login}`;
  });

  return `---
title: CLI Commands
description: Every command exposed by the released Hypertask CLI, generated from its help.
---

{/* Generated by scripts/generate-cli-reference.mjs. Do not edit by hand. */}

**Source:** Hypertask CLI \`${version}\`.

**${entries.length - 1} commands.** Run any command with \`--help\` for its current usage.

${sections.join("\n\n")}
`;
};

const AgentClaimsSchema = Schema.Struct({
  agentId: Schema.optionalKey(Schema.String),
});

const decodeAgentClaims = Schema.decodeUnknownOption(
  Schema.fromJsonString(AgentClaimsSchema)
);

export const agentIdOf = (token: string): string => {
  const [, part] = token.split(".");

  if (part === undefined) {
    return "";
  }

  const decoded = Result.getOrUndefined(Base64Url.decodeString(part));

  if (decoded === undefined) {
    return "";
  }

  return Option.match(decodeAgentClaims(decoded), {
    onNone: () => "",
    onSome: (claims) => claims.agentId ?? "",
  });
};

export const checkAgentToken = (
  token: string | undefined,
  expected: string | undefined
): string => {
  if (expected === undefined || expected.length === 0) {
    return "DOCS_REFS_AGENT_ID is not set";
  }

  if (token === undefined || token.length === 0) {
    return "DOCS_REFS_HT_TOKEN is not set";
  }

  const actual = agentIdOf(token);

  if (actual.length === 0) {
    return "token is not an agent login";
  }

  return actual === expected ? "" : "token belongs to a different agent";
};

export interface DocsRefsPages {
  readonly cli: string;
  readonly mcp: string;
}

const DocsRefsPagesSchema: Schema.Codec<DocsRefsPages> = Schema.Struct({
  cli: Schema.String,
  mcp: Schema.String,
});

export interface DocsRefsCurrent {
  readonly cli: string | undefined;
  readonly mcp: string | undefined;
}

const DocsRefsCurrentSchema: Schema.Codec<DocsRefsCurrent> = Schema.Struct({
  cli: Schema.UndefinedOr(Schema.String),
  mcp: Schema.UndefinedOr(Schema.String),
});

export const changedReferencePaths = (
  current: DocsRefsCurrent,
  pages: DocsRefsPages
): readonly string[] => {
  const changed: string[] = [];

  if (current.mcp !== pages.mcp) {
    changed.push(DOCS_REFS_MCP_FILE);
  }

  if (current.cli !== pages.cli) {
    changed.push(DOCS_REFS_CLI_FILE);
  }

  return changed;
};

export type DocsRefsAction = Data.TaggedEnum<{
  CloseFailureIssue: { readonly title: string };
  OpenFailureIssue: { readonly body: string; readonly title: string };
  PushReferences: {
    readonly commitMessage: string;
    readonly files: readonly string[];
    readonly remote: string;
  };
  UpdateFailureIssue: { readonly body: string; readonly title: string };
}>;

export const docsRefsAction = Data.taggedEnum<DocsRefsAction>();

export type DocsRefsSkipReason = "publish-disabled" | "unchanged";

export interface DocsRefsOutcome {
  readonly actions: readonly DocsRefsAction[];
  readonly changed: readonly string[];
  readonly pages: DocsRefsPages | undefined;
  readonly problem: string | undefined;
  readonly skippedReason: DocsRefsSkipReason | undefined;
  readonly status: "done" | "failed";
}

export interface DocsRefsInput {
  readonly buildSucceeded: boolean;
  readonly cliEntries: readonly CliHelpEntry[];
  readonly cliVersion: string;
  readonly current: DocsRefsCurrent;
  readonly expectedAgentId: string;
  readonly failureIssueOpen: boolean;
  readonly helloNote: string;
  readonly loginNote: string;
  readonly publishEnabled: boolean;
  readonly schemaVersion: string;
  readonly token: string;
  readonly tools: readonly McpTool[];
}

export const DocsRefsInputSchema: Schema.Codec<DocsRefsInput> = Schema.Struct({
  buildSucceeded: Schema.Boolean,
  cliEntries: Schema.Array(CliHelpEntrySchema),
  cliVersion: Schema.String,
  current: DocsRefsCurrentSchema,
  expectedAgentId: Schema.String,
  failureIssueOpen: Schema.Boolean,
  helloNote: Schema.String,
  loginNote: Schema.String,
  publishEnabled: Schema.Boolean,
  schemaVersion: Schema.String,
  token: Schema.String,
  tools: Schema.Array(McpToolSchema),
});

export const docsRefsIssueBody = (reason: string): string =>
  `The scheduled MCP and CLI reference refresh failed: ${reason}.`;

interface DocsRefsContext {
  readonly actions: readonly DocsRefsAction[];
  readonly changed: readonly string[];
  readonly failureReason: string | undefined;
  readonly generated: DocsRefsPages | undefined;
  readonly input: DocsRefsInput;
  readonly outcome: DocsRefsOutcome | undefined;
  readonly skippedReason: DocsRefsSkipReason | undefined;
}

const checkAgent = createEffectLogic({
  effect: ({ input }) =>
    Effect.succeed({
      problem: checkAgentToken(input.token, input.expectedAgentId),
    }),
  schemas: {
    input: Schema.Struct({
      expectedAgentId: Schema.String,
      token: Schema.String,
    }),
  },
});

const renderPages = createEffectLogic({
  effect: ({ input }) =>
    Effect.succeed({
      cli: renderCliReference(
        input.cliEntries,
        input.cliVersion,
        input.loginNote
      ),
      mcp: renderMcpReference(
        input.tools,
        input.helloNote,
        input.schemaVersion
      ),
    }),
  schemas: {
    input: Schema.Struct({
      cliEntries: Schema.Array(CliHelpEntrySchema),
      cliVersion: Schema.String,
      helloNote: Schema.String,
      loginNote: Schema.String,
      schemaVersion: Schema.String,
      tools: Schema.Array(McpToolSchema),
    }),
  },
});

const buildPages = createEffectLogic({
  effect: ({ input }) =>
    Effect.succeed({
      ok:
        input.buildSucceeded &&
        input.pages.cli.includes("title: CLI Commands") &&
        input.pages.mcp.includes("title: MCP Tools Reference"),
    }),
  schemas: {
    input: Schema.Struct({
      buildSucceeded: Schema.Boolean,
      pages: DocsRefsPagesSchema,
    }),
  },
});

const diffPages = createEffectLogic({
  effect: ({ input }) =>
    Effect.succeed({
      changed: changedReferencePaths(input.current, input.pages),
    }),
  schemas: {
    input: Schema.Struct({
      current: DocsRefsCurrentSchema,
      pages: DocsRefsPagesSchema,
    }),
  },
});

const reportIssue = createEffectLogic({
  effect: ({ input }) => {
    const body = docsRefsIssueBody(input.reason);

    return Effect.succeed(
      input.failureIssueOpen
        ? docsRefsAction.UpdateFailureIssue({
            body,
            title: DOCS_REFS_ISSUE_TITLE,
          })
        : docsRefsAction.OpenFailureIssue({
            body,
            title: DOCS_REFS_ISSUE_TITLE,
          })
    );
  },
  schemas: {
    input: Schema.Struct({
      failureIssueOpen: Schema.Boolean,
      reason: Schema.String,
    }),
  },
});

const closeIssue = createEffectLogic({
  effect: ({ input }) =>
    Effect.succeed(docsRefsAction.CloseFailureIssue({ title: input.title })),
  schemas: {
    input: Schema.Struct({ title: Schema.String }),
  },
});

const doneOutcome = (
  context: DocsRefsContext,
  actions: readonly DocsRefsAction[]
): DocsRefsOutcome => ({
  actions,
  changed: context.changed,
  pages: context.generated,
  problem: undefined,
  skippedReason: context.skippedReason,
  status: "done",
});

const failedOutcome = (
  context: DocsRefsContext,
  actions: readonly DocsRefsAction[]
): DocsRefsOutcome => ({
  actions,
  changed: context.changed,
  pages: context.generated,
  problem: context.failureReason ?? "reference refresh failed",
  skippedReason: context.skippedReason,
  status: "failed",
});

const settleSuccessfulRun = (context: DocsRefsContext) =>
  context.input.failureIssueOpen
    ? { target: "closingIssue" as const }
    : {
        context: { outcome: doneOutcome(context, context.actions) },
        target: "done" as const,
      };

export const docsRefsMachine = setupEffect({
  actors: {
    buildPages,
    checkAgent,
    closeIssue,
    diffPages,
    renderPages,
    reportIssue,
  },
  schemas: {
    context: types<DocsRefsContext>(),
    input: DocsRefsInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({
    actions: [],
    changed: [],
    failureReason: undefined,
    generated: undefined,
    input,
    outcome: undefined,
    skippedReason: undefined,
  }),
  initial: "idle",
  output: ({ context }) => context.outcome,
  states: {
    building: {
      invoke: {
        input: ({ context }) => ({
          buildSucceeded: context.input.buildSucceeded,
          pages: context.generated ?? { cli: "", mcp: "" },
        }),
        onDone: ({ context, event }) =>
          event.output.ok
            ? { target: "diffing" }
            : {
                context: { ...context, failureReason: "build failed" },
                target: "reportingIssue",
              },
        src: "buildPages",
      },
    },
    checkingAgent: {
      invoke: {
        input: ({ context }) => ({
          expectedAgentId: context.input.expectedAgentId,
          token: context.input.token,
        }),
        onDone: ({ context, event }) =>
          event.output.problem.length === 0
            ? { target: "generating" }
            : {
                context: {
                  ...context,
                  failureReason: event.output.problem,
                },
                target: "reportingIssue",
              },
        src: "checkAgent",
      },
    },
    closingIssue: {
      invoke: {
        input: () => ({ title: DOCS_REFS_ISSUE_TITLE }),
        onDone: ({ context, event }) => {
          const actions = [...context.actions, event.output];

          return {
            context: {
              ...context,
              actions,
              outcome: doneOutcome(context, actions),
            },
            target: "done",
          };
        },
        src: "closeIssue",
      },
    },
    diffing: {
      invoke: {
        input: ({ context }) => ({
          current: context.input.current,
          pages: context.generated ?? { cli: "", mcp: "" },
        }),
        onDone: ({ context, event }) => {
          const { changed } = event.output;

          if (changed.length === 0) {
            return {
              context: {
                ...context,
                changed,
                skippedReason: "unchanged",
              },
              target: "skipped",
            };
          }

          if (!context.input.publishEnabled) {
            return {
              context: {
                ...context,
                changed,
                skippedReason: "publish-disabled",
              },
              target: "skipped",
            };
          }

          return {
            context: {
              ...context,
              actions: [
                ...context.actions,
                docsRefsAction.PushReferences({
                  commitMessage: DOCS_REFS_COMMIT_MESSAGE,
                  files: changed,
                  remote: DOCS_REFS_REMOTE,
                }),
              ],
              changed,
            },
            target: "publishing",
          };
        },
        src: "diffPages",
      },
    },
    done: { type: "final" },
    failed: { type: "final" },
    generating: {
      invoke: {
        input: ({ context }) => ({
          cliEntries: context.input.cliEntries,
          cliVersion: context.input.cliVersion,
          helloNote: context.input.helloNote,
          loginNote: context.input.loginNote,
          schemaVersion: context.input.schemaVersion,
          tools: context.input.tools,
        }),
        onDone: ({ context, event }) => ({
          context: { ...context, generated: event.output },
          target: "building",
        }),
        src: "renderPages",
      },
    },
    idle: {
      always: () => ({ target: "checkingAgent" }),
    },
    publishing: {
      always: ({ context }) => settleSuccessfulRun(context),
    },
    reportingIssue: {
      invoke: {
        input: ({ context }) => ({
          failureIssueOpen: context.input.failureIssueOpen,
          reason: context.failureReason ?? "reference refresh failed",
        }),
        onDone: ({ context, event }) => {
          const actions = [...context.actions, event.output];

          return {
            context: {
              ...context,
              actions,
              outcome: failedOutcome(context, actions),
            },
            target: "failed",
          };
        },
        src: "reportIssue",
      },
    },
    skipped: {
      always: ({ context }) => settleSuccessfulRun(context),
    },
  },
});

export const runDocsRefsMachine = Effect.fn("runDocsRefsMachine")(
  function* runDocsRefsMachine(input: DocsRefsInput) {
    const actor = yield* createEffectActor(docsRefsMachine, { input });

    yield* watchActor("docsRefsMachine", actor);
    // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- A machine-level error is a programming error here; the domain outcome travels through the final state, and orDie closes the unknown error channel.
    const outcome = yield* join(actor).pipe(Effect.orDie);

    if (outcome === undefined) {
      return yield* Effect.die(
        new Error("docsRefsMachine completed without an outcome")
      );
    }

    return outcome;
  },
  Effect.scoped
);
