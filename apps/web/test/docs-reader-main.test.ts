import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { renderToString } from "foldkit/experimental/server";

import { docsMainItems } from "../../site/test/docs-main-items.ts";
import { init } from "../src/client/reader/init.js";
import { ReaderFlags } from "../src/client/reader/model.js";
import { buildReaderViewAt } from "../src/features/reader.js";
import { readerFlagsFixture } from "./reader-fixture.js";

const pages = [
  {
    next: ["What is Hypertask?", "/getting-started/introduction/"],
    path: "/",
    previous: null,
  },
  {
    next: ["Agent Chat", "/features/agent-chat/"],
    path: "/features/agents",
    previous: ["Slack", "/features/slack/"],
  },
  {
    next: [
      "Switching from Trello, Jira, or Asana",
      "/getting-started/switching/",
    ],
    path: "/getting-started/quickstart",
    previous: ["What is Hypertask?", "/getting-started/introduction/"],
  },
] as const;

const renderMain = (path: string, basePath: string) =>
  renderToString(
    { Flags: ReaderFlags, init, view: buildReaderViewAt({}, basePath) },
    {
      flags: {
        ...readerFlagsFixture,
        blocks: [],
        copyPrompts: [],
        origin: "https://docs.hypertask.ai",
        page: { ...readerFlagsFixture.page, path },
        references: Option.none(),
      },
      isHydratable: false,
    }
  ).pipe(Effect.map(({ html }) => docsMainItems(html)));

for (const basePath of ["", "/ratstack"]) {
  for (const page of pages) {
    it.effect(
      `the main reader exposes working page actions at ${basePath}${page.path}`,
      () =>
        Effect.gen(function* pageActions() {
          const main = yield* renderMain(page.path, basePath);

          const markdownPath =
            page.path === "/" ? "/llms-full.txt" : `${page.path}.md`;

          const markdownUrl = `https://docs.hypertask.ai${basePath}${markdownPath}`;
          const prompt = `Read ${markdownUrl} and help me with questions about this page.`;

          expect(main.actions).toEqual(["Copy page"]);
          expect(main.markdownUrls).toEqual([markdownUrl]);
          expect(
            main.links.filter(({ text }) =>
              [
                "Open in Claude",
                "Open in ChatGPT",
                "View as markdown",
              ].includes(text)
            )
          ).toEqual([
            {
              href: `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
              rel: "noopener",
              text: "Open in Claude",
            },
            {
              href: `https://chatgpt.com/?hints=search&q=${encodeURIComponent(prompt)}`,
              rel: "noopener",
              text: "Open in ChatGPT",
            },
            { href: markdownUrl, rel: undefined, text: "View as markdown" },
          ]);
          expect(main.text).toContain(
            "Copy page Open in Claude Open in ChatGPT View as markdown"
          );
        }).pipe(Effect.provide(NodeServices.layer))
    );

    it.effect(
      `the main reader ends with sidebar-ordered page links at ${basePath}${page.path}`,
      () =>
        Effect.gen(function* pageNavigation() {
          const main = yield* renderMain(page.path, basePath);

          const expected = [
            ...(page.previous === null
              ? []
              : [
                  {
                    href: `${basePath}${page.previous[1]}`,
                    rel: "prev",
                    text: `Previous ${page.previous[0]}`,
                  },
                ]),
            {
              href: `${basePath}${page.next[1]}`,
              rel: "next",
              text: `Next ${page.next[0]}`,
            },
          ];

          expect(
            main.links.filter(({ rel }) => rel === "prev" || rel === "next")
          ).toEqual(expected);
          expect(
            main.text.endsWith(expected.map(({ text }) => text).join(" "))
          ).toBe(true);
        }).pipe(Effect.provide(NodeServices.layer))
    );
  }
}
