import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";

import { ReaderNode } from "../client/reader-node.js";
import type { ReaderNodeValue } from "../client/reader-node.js";
import { docsTabs } from "../client/reader/docs-tabs.js";
import { Message } from "../client/reader/message.js";
import type { ReaderMessage } from "../client/reader/message.js";
import { docsTabState } from "../client/reader/model.js";
import type { ReaderModel } from "../client/reader/model.js";
import { docsHeading } from "./docs-chrome.js";
import { docsContent } from "./docs-content.stylex.js";

const asideIcons = new Map<string, string>([
  [
    "docs-aside-title--caution",
    "M12 16a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm10.67 1.47-8.05-14a3 3 0 0 0-5.24 0l-8 14A3 3 0 0 0 3.94 22h16.12a3 3 0 0 0 2.61-4.53Zm-1.73 2a1 1 0 0 1-.88.51H3.94a1 1 0 0 1-.88-.51 1 1 0 0 1 0-1l8-14a1 1 0 0 1 1.78 0l8.05 14a1 1 0 0 1 .05 1.02v-.02ZM12 8a1 1 0 0 0-1 1v4a1 1 0 0 0 2 0V9a1 1 0 0 0-1-1Z",
  ],
  [
    "docs-aside-title--tip",
    "M1.44 8.855v-.001l3.527-3.516c.34-.344.802-.541 1.285-.548h6.649l.947-.947c3.07-3.07 6.207-3.072 7.62-2.868a1.821 1.821 0 0 1 1.557 1.557c.204 1.413.203 4.55-2.868 7.62l-.946.946v6.649a1.845 1.845 0 0 1-.549 1.286l-3.516 3.528a1.844 1.844 0 0 1-3.11-.944l-.858-4.275-4.52-4.52-2.31-.463-1.964-.394A1.847 1.847 0 0 1 .98 10.693a1.843 1.843 0 0 1 .46-1.838Zm5.379 2.017-3.873-.776L6.32 6.733h4.638l-4.14 4.14Zm8.403-5.655c2.459-2.46 4.856-2.463 5.89-2.33.134 1.035.13 3.432-2.329 5.891l-6.71 6.71-3.561-3.56 6.71-6.711Zm-1.318 15.837-.776-3.873 4.14-4.14v4.639l-3.364 3.374Z",
  ],
]);

const contentStyles = new Map<string, stylex.StyleXStyles>([
  ["docs-aside-content", docsContent.asideContent],
  ["docs-aside-content--note", docsContent.asideContentNote],
  ["docs-aside-lead", docsContent.asideLead],
  ["docs-aside-paragraph", docsContent.asideParagraph],
  ["docs-aside-paragraph--following", docsContent.asideParagraphFollowing],
  ["docs-aside-title", docsContent.asideTitle],
  ["docs-aside-title--caution", docsContent.asideTitleCaution],
  ["docs-aside-title--danger", docsContent.asideTitleDanger],
  ["docs-aside-title--note", docsContent.asideTitleNote],
  ["docs-aside-title--tip", docsContent.asideTitleTip],
]);

const emptyTabStates = { docsTabStates: {} };

const nodeText = (node: ReaderNodeValue): string =>
  ReaderNode.$match(node, {
    CopyPrompt: () => "",
    Element: ({ children }) => children.map(nodeText).join(""),
    Text: ({ value }) => value,
  });

const videoIdPattern =
  /^https:\/\/(?:www\.)?youtube\.com\/watch\?(?:.*&)?v=(?<id>[\w-]{11})/u;

const videoIdOf = (href: string): string | undefined =>
  videoIdPattern.exec(href)?.groups?.id;

const videoEmbed = (
  tag: string,
  classes: readonly string[],
  attributes: readonly { readonly name: string; readonly value: string }[],
  children: readonly ReaderNodeValue[],
  h: HtmlBuilder<ReaderMessage>
): Html | undefined => {
  const videoId = videoIdOf(
    attributes.find(({ name }) => name === "href")?.value ?? ""
  );

  if (tag !== "a" || !classes.includes("docs-video") || videoId === undefined) {
    return undefined;
  }

  return h.span(
    [
      h.Attribute(
        "style",
        "display: block; aspect-ratio: 16/9; margin: 0.75rem 0;"
      ),
    ],
    [
      h.iframe([
        h.Attribute("style", "width: 100%; height: 100%;"),
        h.Src(`https://www.youtube-nocookie.com/embed/${videoId}`),
        h.Title(children.map(nodeText).join("")),
        h.Attribute("frameborder", "0"),
        h.Allow(
          "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        ),
        h.Attribute("allowfullscreen", ""),
      ]),
    ]
  );
};

export const renderReaderNode = (
  node: ReaderNodeValue,
  h: HtmlBuilder<ReaderMessage>,
  copyControl: (id: string, primary: boolean) => Html,
  linkHeadings = false,
  model: Pick<ReaderModel, "docsTabStates"> = emptyTabStates
): Html | string =>
  ReaderNode.$match(node, {
    CopyPrompt: ({ id, primary }) => copyControl(id, primary),
    Element: ({ attributes, children, tag }) => {
      const classes = (
        attributes.find(({ name }) => name === "class")?.value ?? ""
      ).split(/\s+/u);

      const id = attributes.find((attribute) => attribute.name === "id")?.value;

      if (classes.includes("docs-tabs") && id !== undefined) {
        const panels = children
          .filter(ReaderNode.$is("Element"))
          .filter((child) => child.tag === "section");

        const state = docsTabState(model, id);

        return h.submodel({
          model: state.interaction,
          slotId: id,
          toParentMessage: (message) =>
            Message.GotDocsTabMessage({ id, message }),
          view: docsTabs.view,
          viewInputs: {
            ariaLabel: "Options",
            panelMount: "All",
            selectedValue: state.selected,
            tabs: panels.map((_panel, index) => String(index)),
            toView: (render) =>
              h.div(
                attributes.map(({ name, value }) => h.Attribute(name, value)),
                [
                  h.ul(
                    [
                      ...render.tablist,
                      h.Class(
                        stylex.props(docsContent.tabList).className ?? ""
                      ),
                    ],
                    render.tabs.flatMap((tab) => [
                      h.li(
                        [h.Role("presentation")],
                        [
                          h.button(
                            [
                              ...tab.tab,
                              h.Class(
                                stylex.props(
                                  docsContent.tab,
                                  tab.isActive && docsContent.tabActive
                                ).className ?? ""
                              ),
                            ],
                            [
                              panels[tab.index]?.attributes.find(
                                ({ name }) => name === "data-label"
                              )?.value ?? "",
                            ]
                          ),
                        ]
                      ),
                      " ",
                    ])
                  ),
                  " ",
                  ...render.tabs.flatMap((tab) => [
                    h.section(
                      [
                        ...tab.panel,
                        h.Class("docs-tab"),
                        h.Hidden(!tab.isActive),
                      ],
                      (panels[tab.index]?.children ?? [])
                        .filter(
                          (child) =>
                            !ReaderNode.$is("Text")(child) ||
                            child.value.trim() !== ""
                        )
                        .map((child) =>
                          renderReaderNode(
                            child,
                            h,
                            copyControl,
                            linkHeadings,
                            model
                          )
                        )
                    ),
                    " ",
                  ]),
                ]
              ),
          },
        });
      }

      const embed = videoEmbed(tag, classes, attributes, children, h);

      if (embed !== undefined) {
        return embed;
      }

      const hasHeadingLink = children.some(
        (child) =>
          ReaderNode.$is("Element")(child) &&
          child.tag === "a" &&
          child.attributes.some(
            ({ name, value }) =>
              name === "class" && value.split(/\s+/u).includes("sl-anchor-link")
          )
      );

      const contentClass = stylex.props(
        ...classes.map((name) => contentStyles.get(name))
      ).className;

      const icon = classes
        .map((name) => asideIcons.get(name))
        .find((path) => path !== undefined);

      const element = h[tag](
        [
          ...attributes.map(({ name, value }) =>
            h.Attribute(
              name,
              name === "class" &&
                contentClass !== undefined &&
                contentClass !== ""
                ? `${value} ${contentClass}`
                : value
            )
          ),
          ...(contentClass === undefined ||
          contentClass === "" ||
          attributes.some(({ name }) => name === "class")
            ? []
            : [h.Class(contentClass)]),
        ],
        [
          ...(icon === undefined
            ? []
            : [
                h.svg(
                  [
                    h.AriaHidden(true),
                    h.ViewBox("0 0 24 24"),
                    h.Fill("currentColor"),
                    h.Class(
                      stylex.props(docsContent.asideIcon).className ?? ""
                    ),
                  ],
                  [
                    h.path([
                      h.D(icon),
                      h.Attribute("fill-rule", "evenodd"),
                      h.Attribute("clip-rule", "evenodd"),
                    ]),
                  ]
                ),
              ]),
          ...(linkHeadings &&
          tag === "code" &&
          children.every(ReaderNode.$is("Text")) &&
          children.some((child) => child.value.includes("\n"))
            ? children
                .map(nodeText)
                .join("")
                .split("\n")
                .map((line) =>
                  h.div(
                    [
                      h.Class(
                        `${stylex.props(docsContent.codeLine).className ?? ""} docs-code-line`
                      ),
                    ],
                    [line]
                  )
                )
            : children
                .filter(
                  (child) =>
                    !linkHeadings ||
                    !classes.some((name) =>
                      ["frame", "interface-cards", "interface-card"].includes(
                        name
                      )
                    ) ||
                    !ReaderNode.$is("Text")(child) ||
                    child.value.trim() !== ""
                )
                .map((child) =>
                  renderReaderNode(
                    child,
                    h,
                    copyControl,
                    linkHeadings && !hasHeadingLink,
                    model
                  )
                )),
        ]
      );

      return linkHeadings &&
        /^h[2-6]$/u.test(tag) &&
        id !== undefined &&
        id !== ""
        ? docsHeading(element, id, children.map(nodeText).join("").trim(), h)
        : element;
    },
    Text: ({ value }) => value,
  });
