import { it } from "@effect/vitest";
import { Tabs } from "@foldkit/ui";
import { Effect, Option } from "effect";
import type { HtmlBuilder } from "foldkit/html";
import {
  Command,
  click,
  expect,
  given,
  keydown,
  role,
  scene,
  selector,
} from "foldkit/scene";

import { renderSvxMarkdown } from "../../site/scripts/component-registry.ts";
import { convertDocsPage } from "../../site/scripts/docs-content-converter.ts";
import { renderMarkdownHtml } from "../../site/scripts/markdown-html.ts";
import { compileReaderBody } from "../../site/scripts/reader-body-document.ts";
import type { ReaderMessage } from "../src/client/reader/message.js";
import type { ReaderModel } from "../src/client/reader/model.js";
import { update } from "../src/client/reader/update.js";
import { renderReaderNode } from "../src/features/reader-node.js";
import { readerModelFixture } from "./reader-fixture.js";

const html = renderMarkdownHtml(
  renderSvxMarkdown(
    convertDocsPage(`<Tabs>
<TabItem label="Claude Desktop">Desktop setup.</TabItem>
<TabItem label="Claude Code">Code setup.</TabItem>
<TabItem label="Cursor">Cursor setup.</TabItem>
</Tabs>`).body,
    "human"
  ),
  { rawHtmlParagraphs: false, sourcePath: "tabs.mdx" }
);

const view = (current: ReaderModel, h: HtmlBuilder<ReaderMessage>) => ({
  body: h.main(
    [],
    Option.getOrElse(current.bodyNodes, () => []).map((node) =>
      renderReaderNode(node, h, () => h.span([], []), false, current)
    )
  ),
  title: "Client setup",
});

it.effect(
  "shows one client panel initially and switches by click and keyboard",
  () =>
    Effect.gen(function* clientPanels() {
      const body = yield* compileReaderBody(
        `<main><h1>Clients</h1>${html}</main>`,
        "tabs.mdx"
      );

      const model = {
        ...readerModelFixture,
        bodyNodes: Option.some(body.nodes),
      };

      scene(
        { update, view },
        given(model),
        expect(role("tab", { name: "Claude Desktop" })).toHaveAttr(
          "aria-selected",
          "true"
        ),
        expect(selector("section[role='tabpanel']:not([hidden])")).toHaveText(
          "Desktop setup."
        ),
        expect(selector("section[hidden]")).toExist(),
        click(role("tab", { name: "Claude Code" })),
        Command.resolve(Tabs.FocusTab, Tabs.Message.CompletedFocusTab()),
        expect(role("tab", { name: "Claude Desktop" })).toHaveAttr(
          "aria-selected",
          "false"
        ),
        expect(role("tab", { name: "Claude Code" })).toHaveAttr(
          "aria-selected",
          "true"
        ),
        expect(selector("section[role='tabpanel']:not([hidden])")).toHaveText(
          "Code setup."
        ),
        keydown(role("tab", { name: "Claude Code" }), "ArrowRight"),
        Command.resolve(Tabs.FocusTab, Tabs.Message.CompletedFocusTab()),
        expect(role("tab", { name: "Cursor" })).toHaveAttr(
          "aria-selected",
          "true"
        ),
        expect(selector("section[role='tabpanel']:not([hidden])")).toHaveText(
          "Cursor setup."
        ),
        keydown(role("tab", { name: "Cursor" }), "Home"),
        Command.resolve(Tabs.FocusTab, Tabs.Message.CompletedFocusTab()),
        expect(role("tab", { name: "Claude Desktop" })).toHaveAttr(
          "aria-selected",
          "true"
        ),
        expect(selector("section[role='tabpanel']:not([hidden])")).toHaveText(
          "Desktop setup."
        ),
        Command.expectNone()
      );
    })
);
