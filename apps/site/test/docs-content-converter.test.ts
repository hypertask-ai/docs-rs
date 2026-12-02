import { expect, it } from "@effect/vitest";
import { Schema } from "effect";
import * as Arbitrary from "effect/Arbitrary";

import { renderSvxMarkdown } from "../scripts/component-registry.ts";
import {
  checkDocsContent,
  convertDocsPage,
  renderConvertedPage,
  routePathOf,
} from "../scripts/docs-content-converter.ts";
import { renderMarkdownHtml } from "../scripts/markdown-html.ts";
import { htmlPlainText } from "../scripts/svx-ast.ts";

const readerHtml = (source: string) =>
  renderMarkdownHtml(renderSvxMarkdown(source, "human"), {
    rawHtmlParagraphs: false,
    sourcePath: "docs-page.mdx",
  });

const readerText = (source: string) =>
  htmlPlainText(readerHtml(source)).replaceAll(/\s+/gu, " ").trim();

const page = `---
title: Quickstart
description: Start here.
sidebar:
  order: 2
---

import { Aside, LinkButton } from '@astrojs/starlight/components';

<Aside type="note" title="Heads up">
Read this first.
</Aside>

<LinkButton href="https://app.hypertask.ai/login">Open app</LinkButton>

<Badge text="New" />

\`\`\`text
<Unknown />
{x}
\`\`\`

Use {placeholder} here.
`;

it("reports the MDX shapes the reader cannot render", () => {
  expect(checkDocsContent(page)).toEqual([
    "8: import belongs to MDX; the reader has no module scope",
    "14: <LinkButton> has no reader component; register it or remove it",
    "16: <Badge> has no reader component; register it or remove it",
    "23: {placeholder} reads as code; write \\{placeholder\\} or put it in backticks",
  ]);
});

it("reports an unknown component and an invalid Aside type", () => {
  expect(
    checkDocsContent(`<Aside type="warning">Careful</Aside>\n<Pill>New</Pill>`)
  ).toEqual([
    '1: <Aside type="warning"> is not valid; use note, tip, caution or danger',
    "2: <Pill> has no reader component; register it or remove it",
  ]);
});

it("converts Starlight components and drops module scope", () => {
  const converted = convertDocsPage(page, "/getting-started/quickstart");

  expect(converted.frontmatter).toBe(
    "description: Start here.\ntitle: Quickstart\n"
  );
  expect(converted.body).not.toContain("import {");
  expect(converted.body).toContain(
    "[Open app](https://app.hypertask.ai/login)"
  );
  expect(converted.body).toContain("New\n");
  expect(converted.body).toContain('<Aside type="note" title="Heads up">');
  expect(converted.problems).toHaveLength(1);
  expect(converted.problems[0]).toContain(
    "{placeholder} reads as code; write \\{placeholder\\} or put it in backticks"
  );
});

it("keeps LinkCard and turns JSX class attributes into HTML ones", () => {
  const converted = convertDocsPage(
    `---
title: Quickstart
description: Start here.
---

<div className="grid">
<LinkCard title="Core Concepts" description="Read the data model." href="/getting-started/concepts/" />
</div>
`,
    "/getting-started/quickstart"
  );

  expect(converted.problems).toEqual([]);
  expect(converted.body).toContain('<div class="grid">');
  expect(converted.body).not.toContain("className");
  expect(converted.body).toContain("<LinkCard");
});

it("puts a multi line component tag on one line so it stays a block", () => {
  const converted = convertDocsPage(
    `---
title: Quickstart
description: Start here.
---

<LinkCard
  title="Core Concepts"
  href="/getting-started/concepts/"
/>
`,
    "/getting-started/quickstart"
  );

  expect(converted.body).toBe(
    '<LinkCard title="Core Concepts" href="/getting-started/concepts/" />'
  );
});

it("keeps module-scope words inside a code fence", () => {
  const converted = convertDocsPage(
    `---
title: Connect a new agent
description: Start here.
---

\`\`\`bash
export HT_TOKEN="<agent token>"
hypertask context
\`\`\`
`,
    "/connect-an-agent"
  );

  expect(converted.problems).toEqual([]);
  expect(converted.body).toContain('export HT_TOKEN="<agent token>"');
  expect(converted.body).toContain("hypertask context");
});

it("renders a converted page with frontmatter and keeps route paths", () => {
  const converted = convertDocsPage(page, "/features/boards");

  expect(renderConvertedPage(converted)).toMatch(/^---\n/u);
  expect(renderConvertedPage(converted)).toContain("\n---\n");
  expect(routePathOf("repo/src/content/docs/index.mdx")).toBe("/");
  expect(
    routePathOf("repo/src/content/docs/getting-started/introduction.mdx")
  ).toBe("/getting-started/introduction");
  expect(routePathOf("repo/src/content/docs/cli/reference.md")).toBe(
    "/cli/reference"
  );
});

it("strips multiline imports and repeated frontmatter without eating the article", () => {
  const converted = convertDocsPage(`---
title: Tasks
description: Manage tasks.
---

---
title: "Tasks" description: "Manage tasks."
---

import {
  Aside,
  Tabs,
  TabItem,
} from "@astrojs/starlight/components";

# Tasks

Keep every task update.

---

Keep the thematic break too.
`);

  expect(converted.frontmatter).toBe(
    "description: Manage tasks.\ntitle: Tasks\n"
  );
  expect(converted.body).toBe(
    "# Tasks\n\nKeep every task update.\n\n---\n\nKeep the thematic break too."
  );
  expect(converted.problems).toEqual([]);
});

it.prop(
  "renders every callout label and its inline content",
  {
    type: Arbitrary.schema(
      Schema.Literals(["note", "tip", "caution", "danger"])
    ),
  },
  ({ type }) => {
    const converted = convertDocsPage(
      `<Aside type="${type}">Use <kbd>Ctrl</kbd>{" "}or <code>input</code>.\n\nKeep the second paragraph.</Aside>`
    );

    const html = readerHtml(converted.body);

    expect(html).toContain(`class="docs-aside docs-aside--${type}"`);
    expect(html).toContain(
      `class="docs-aside-title docs-aside-title--${type}">${type[0]?.toUpperCase()}${type.slice(1)}</p>`
    );
    expect(readerText(converted.body)).toContain("Use Ctrl or input.");
    expect(readerText(converted.body)).toContain("Keep the second paragraph.");
  }
);

it("keeps a custom callout title and default Note", () => {
  const converted = convertDocsPage(
    `<Aside title="App-shell rail">Keep the rail shortcuts.</Aside>\n\n<Aside>Keep the timer shortcuts.</Aside>`
  );

  expect(readerText(converted.body)).toContain("App-shell rail");
  expect(readerText(converted.body)).toContain("Keep the rail shortcuts.");
  expect(readerText(converted.body)).toContain("Note");
  expect(readerText(converted.body)).toContain("Keep the timer shortcuts.");
});

it("keeps tabs, steps and cards for the reader without losing any panel", () => {
  const converted = convertDocsPage(`<Tabs>
<TabItem label="CLI">
<Steps>
1. Open the terminal.
2. Run the command.
</Steps>
</TabItem>
<TabItem label="MCP">
Keep the other panel too.
</TabItem>
</Tabs>
<CardGrid>
  <Card title="Keyboard Shortcuts">
    [Use keyboard workflows](/features/keyboard-shortcuts/) to surf tasks and filter by skill.
  </Card>
</CardGrid>`);

  expect(converted.body).toContain("<Tabs>");
  expect(converted.body).toContain("<CardGrid>");

  const text = readerText(converted.body);

  for (const line of [
    "CLI",
    "Open the terminal.",
    "Run the command.",
    "MCP",
    "Keep the other panel too.",
    "Keyboard Shortcuts",
    "Use keyboard workflows to surf tasks and filter by skill.",
  ]) {
    expect(text).toContain(line);
  }

  expect(readerHtml(converted.body)).toContain(
    'href="/features/keyboard-shortcuts/"'
  );
  expect(renderSvxMarkdown(converted.body, "agent")).toContain(
    "[Use keyboard workflows](/features/keyboard-shortcuts/)"
  );
  expect(readerHtml(converted.body)).toContain("<ol>");
  expect(readerHtml(converted.body)).not.toContain("<pre");
  expect(converted.problems).toEqual([]);
});

it("keeps inline update labels and keyboard table cells", () => {
  const converted =
    convertDocsPage(`<span className="label label--brand">Security fix</span> Saved views respect board membership.

| Shortcut | Action |
| --- | --- |
| <kbd>B</kbd> | Opens the per-ticket time log modal. |
| <kbd>Option+T</kbd> or <kbd>Alt+T</kbd> | Open time reports. |`);

  const text = readerText(converted.body);

  for (const line of [
    "Security fix",
    "Saved views respect board membership.",
    "Opens the per-ticket time log modal.",
    "Option+T",
    "Alt+T",
    "Open time reports.",
  ]) {
    expect(text).toContain(line);
  }
});

const exampleLines = Arbitrary.array(
  Arbitrary.schema(
    Schema.Literals([
      'import { Aside } from "@astrojs/starlight/components";',
      'export const value = "{placeholder}";',
      '<Aside type="tip">Keep this literal.</Aside>',
      '<Tabs><TabItem label="CLI">Keep the tags.</TabItem></Tabs>',
      '<Badge text="New" />',
      '<div className="original">{" "}</div>',
      "{/* Keep this example comment. */}",
      "---",
      "```ts",
      "const value = 1;  ",
      "```",
      "",
    ])
  ),
  { maxLength: 12 }
);

it.prop(
  "preserves quoted example bytes inside longer fences",
  {
    lines: exampleLines,
    marker: Arbitrary.schema(Schema.Literals(["````", "~~~~"])),
  },
  ({ lines, marker }) => {
    const example = `${marker}markdown\n${lines.join("\n")}\n${marker}`;
    const converted = convertDocsPage(`Before.\n\n${example}\n\nAfter.`);

    expect(converted.body).toBe(`Before.\n\n${example}\n\nAfter.`);
  }
);

it("preserves inline code containing component tags and MDX expressions", () => {
  const source =
    'Use `` `<Aside>` <li>**literal**</li> {" "} <Badge text="New" /> `` literally.';

  expect(convertDocsPage(source).body).toBe(source);
});

it("renders Markdown inside native HTML and after its closing tag", () => {
  const converted = convertDocsPage(`<aside type="note">
Keep the note.
</aside>
@mentioning an agent triggers a **Mentioned notification**.

<Aside type="note">
<ul>
    <li>
      <strong>machines</strong> are stored in _agent_machines_.
    </li>
    <li>
      Use <code>task</code> explicitly.
    </li>
</ul>
<dl>
    <dt>
      <kbd>W</kbd> on a task
    </dt>
    <dd>
      Starts or stops its timer.
    </dd>
</dl>
</Aside>`);

  const text = readerText(converted.body);

  expect(text).toContain(
    "@mentioning an agent triggers a Mentioned notification."
  );
  expect(text).toContain("machines are stored in agent_machines.");
  expect(text).toContain("Use task explicitly.");
  expect(text).toContain("W on a task");
  expect(text).toContain("Starts or stops its timer.");
  expect(readerHtml(converted.body)).not.toContain("<pre");
  expect(text).not.toContain("**");
  expect(text).not.toContain("_agent_machines_");
});

it("preserves labelled reference lines through formatted source and HTML", () => {
  const source =
    "Does: Read boards.&#10;Use when: Discover ids.&#10;Do not use when: Moving tickets.&#10;Parameters and caveats: Use input.";

  const html = readerHtml(convertDocsPage(source).body);

  expect(html).toContain("Read boards.\nUse when:");
  expect(html).toContain("Discover ids.\nDo not use when:");
  expect(html).toContain("Moving tickets.\nParameters and caveats:");
});

it("keeps single-line callout content inline and code bytes literal", () => {
  const html = readerHtml(
    convertDocsPage(
      '<Aside type="note" inline="true">Use `--labels` and `--assignee`.</Aside>'
    ).body
  );

  expect(html).toContain(
    '<div class="docs-aside-content docs-aside-content--note">Use <code>--labels</code> and <code>--assignee</code>.</div>'
  );
});
