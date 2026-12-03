import { Button } from "@foldkit/ui";
import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Attribute, Html, HtmlBuilder } from "foldkit/html";

import { CopyStatus, currentAnchorText } from "../client/reader/model.js";
import type { ReaderModel } from "../client/reader/model.js";
import { docsChrome } from "./docs-chrome.stylex.js";
import { docsSearchIcon } from "./docs-search-icon.js";
import { docsSearchDialogId } from "./docs-search.js";
import {
  docsHeaderLinks,
  docsHeaderTabs,
  docsHref,
  docsSidebarGroups,
} from "./docs-sidebar.js";
import type { DocsHeaderTab, DocsSidebarGroup } from "./docs-sidebar.js";
import { homeRouter } from "./site-route.js";

const className = (...styles: stylex.StyleXStyles[]) =>
  stylex.props(...styles).className ?? "";

export const TOP_ANCHOR_ID = "_top";

export const docsHeading = <Message>(
  heading: Html,
  id: string,
  title: string,
  h: HtmlBuilder<Message>
): Html =>
  h.div(
    [h.Class(`${className(docsChrome.headingWrapper)} sl-heading-wrapper`)],
    [
      heading,
      h.a(
        [
          h.Href(`#${id}`),
          h.Class(`${className(docsChrome.headingAnchor)} sl-anchor-link`),
        ],
        [
          h.span(
            [
              h.AriaHidden(true),
              h.Class(`${className(docsChrome.headingIcon)} sl-anchor-icon`),
            ],
            [
              h.svg(
                [h.Width("16"), h.Height("16"), h.ViewBox("0 0 24 24")],
                [
                  h.path([
                    h.Fill("currentColor"),
                    h.D(
                      "m12.11 15.39-3.88 3.88a2.52 2.52 0 0 1-3.5 0 2.47 2.47 0 0 1 0-3.5l3.88-3.88a1 1 0 0 0-1.42-1.42l-3.88 3.89a4.48 4.48 0 0 0 6.33 6.33l3.89-3.88a1 1 0 1 0-1.42-1.42Zm8.58-12.08a4.49 4.49 0 0 0-6.33 0l-3.89 3.88a1 1 0 0 0 1.42 1.42l3.88-3.88a2.52 2.52 0 0 1 3.5 0 2.47 2.47 0 0 1 0 3.5l-3.88 3.88a1 1 0 1 0 1.42 1.42l3.88-3.89a4.49 4.49 0 0 0 0-6.33ZM8.83 15.17a1 1 0 0 0 1.1.22 1 1 0 0 0 .32-.22l4.92-4.92a1 1 0 0 0-1.42-1.42l-4.92 4.92a1 1 0 0 0 0 1.42Z"
                    ),
                  ]),
                ]
              ),
            ]
          ),
          h.span(
            [h.Class("sr-only"), h.DataAttribute("pagefind-ignore", "")],
            [`Section titled “${title}”`]
          ),
        ]
      ),
    ]
  );

const activeTab = (active: boolean) => (active ? docsChrome.tabActive : false);

const tabAttributes = <Message>(
  tab: DocsHeaderTab,
  path: string,
  h: HtmlBuilder<Message>
): readonly Attribute<Message>[] => {
  const attributes: readonly Attribute<Message>[] = [
    h.Key(tab.path),
    h.Href(docsHref(tab.path)),
    h.Class(className(docsChrome.tab, activeTab(tab.isActive(path)))),
  ];

  return tab.isActive(path)
    ? [...attributes, h.AriaCurrent("page")]
    : attributes;
};

const activeLink = (current: boolean) =>
  current ? docsChrome.sidebarLinkActive : false;

const copyLabel = CopyStatus.match({
  Copied: () => "Copied",
  Copying: () => "Copy page",
  Failed: () => "Copy failed",
  Idle: () => "Copy page",
});

const searchIcon = <Message>(h: HtmlBuilder<Message>) =>
  docsSearchIcon(h, "docs-search-icon", 14);

const copyIcon = <Message>(h: HtmlBuilder<Message>) =>
  h.svg(
    [
      h.Width("14"),
      h.Height("14"),
      h.ViewBox("0 0 24 24"),
      h.Fill("none"),
      h.Stroke("currentColor"),
      h.StrokeWidth("2"),
      h.StrokeLinecap("round"),
      h.StrokeLinejoin("round"),
      h.AriaHidden(true),
    ],
    [
      h.rect([
        h.X("9"),
        h.Y("9"),
        h.Width("13"),
        h.Height("13"),
        h.Rx("2"),
        h.Attribute("ry", "2"),
      ]),
      h.path([h.D("M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1")]),
    ]
  );

const groupCaret = <Message>(h: HtmlBuilder<Message>) =>
  h.svg(
    [
      h.Class(`${className(docsChrome.groupCaret)} docs-group-caret`),
      h.Width("20"),
      h.Height("20"),
      h.ViewBox("0 0 24 24"),
      h.Fill("currentColor"),
      h.AriaHidden(true),
    ],
    [
      h.path([
        h.D(
          "m14.83 11.29-4.24-4.24a1 1 0 1 0-1.42 1.41L12.71 12l-3.54 3.54a1 1 0 0 0 0 1.41 1 1 0 0 0 .71.29 1 1 0 0 0 .71-.29l4.24-4.24a1.002 1.002 0 0 0 0-1.42Z"
        ),
      ]),
    ]
  );

const sidebarGroup = <Message>(
  group: DocsSidebarGroup,
  path: string,
  h: HtmlBuilder<Message>
) =>
  h.li(
    [h.Key(group.label)],
    [
      h.details(
        [h.Open(true), h.Class("docs-group")],
        [
          h.summary(
            [h.Class(className(docsChrome.groupLabel))],
            [h.span([], [group.label]), groupCaret(h)]
          ),
          h.ul(
            [h.Class(className(docsChrome.groupList))],
            group.items.map((item) =>
              h.li(
                [h.Key(item.path)],
                [
                  h.a(
                    [
                      h.Href(docsHref(item.path)),
                      h.Class(
                        className(
                          docsChrome.sidebarLink,
                          activeLink(item.path === path)
                        )
                      ),
                      h.Attribute(
                        "aria-current",
                        item.path === path ? "page" : "false"
                      ),
                    ],
                    [item.label]
                  ),
                ]
              )
            )
          ),
        ]
      ),
    ]
  );

export const docsHeader = <Message>(
  path: string,
  h: HtmlBuilder<Message>
): Html =>
  h.header(
    [h.Class(`${className(docsChrome.header)} docs-header`)],
    [
      h.div(
        [h.Class(`${className(docsChrome.headerMain)} docs-header-main`)],
        [
          h.a(
            [h.Href(homeRouter()), h.Class(className(docsChrome.brand))],
            [
              h.img([
                h.Src("/glyph-white.png"),
                h.Alt(""),
                h.Width("22"),
                h.Height("26"),
                h.Class(className(docsChrome.glyph)),
              ]),
              h.span(
                [h.Class(`${className(docsChrome.wordmark)} ht-wordmark`)],
                ["Hypertask"]
              ),
              " ",
              h.span([h.Class(className(docsChrome.docsLabel))], ["Docs"]),
            ]
          ),
          h.button(
            [
              h.Class(`${className(docsChrome.search)} docs-search`),
              h.AriaLabel("Search docs"),
              h.Attribute("aria-keyshortcuts", "Control+K"),
              h.Attribute("command", "show-modal"),
              h.Attribute("commandfor", docsSearchDialogId),
            ],
            [
              searchIcon(h),
              h.span(
                [h.Class("docs-search-label"), h.AriaHidden(true)],
                ["Search docs"]
              ),
              h.kbd(
                [h.Class(`${className(docsChrome.kbd)} docs-kbd`)],
                [
                  h.kbd([h.Class(className(docsChrome.kbdKey))], ["Ctrl"]),
                  h.kbd([h.Class(className(docsChrome.kbdKey))], ["K"]),
                ]
              ),
            ]
          ),
          h.div(
            [h.Class(`${className(docsChrome.headerLinks)} docs-header-links`)],
            docsHeaderLinks.map((link) =>
              h.a(
                [
                  h.Href(link.path),
                  h.Class(
                    className(
                      link.openApp ? docsChrome.openApp : docsChrome.textLink
                    )
                  ),
                ],
                [link.label]
              )
            )
          ),
        ]
      ),
      h.nav(
        [
          h.AriaLabel("Documentation sections"),
          h.Class(`${className(docsChrome.tabs)} docs-section-tabs`),
        ],
        docsHeaderTabs.map((tab) =>
          h.a(tabAttributes(tab, path, h), [tab.label])
        )
      ),
    ]
  );

export const docsSkipLink = <Message>(h: HtmlBuilder<Message>): Html =>
  h.a(
    [h.Href(`#${TOP_ANCHOR_ID}`), h.Class("docs-skip-link")],
    ["Skip to content"]
  );

const themeIcon = <Message>(h: HtmlBuilder<Message>) =>
  h.svg(
    [
      h.Class("docs-theme-icon"),
      h.Width("16"),
      h.Height("16"),
      h.ViewBox("0 0 24 24"),
      h.Fill("currentColor"),
      h.AriaHidden(true),
    ],
    [
      h.path([
        h.D(
          "M21 14h-1V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v7H3a1 1 0 0 0-1 1v2a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3v-2a1 1 0 0 0-1-1ZM6 7a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v7H6V7Zm14 10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-1h16v1Z"
        ),
      ]),
    ]
  );

const themeCaret = <Message>(h: HtmlBuilder<Message>) =>
  h.svg(
    [
      h.Class("docs-theme-caret"),
      h.Width("16"),
      h.Height("16"),
      h.ViewBox("0 0 24 24"),
      h.Fill("currentColor"),
      h.AriaHidden(true),
    ],
    [
      h.path([
        h.D(
          "M17 9.17a1 1 0 0 0-1.41 0L12 12.71 8.46 9.17a1 1 0 1 0-1.41 1.42l4.24 4.24a1.002 1.002 0 0 0 1.42 0L17 10.59a1.002 1.002 0 0 0 0-1.42Z"
        ),
      ]),
    ]
  );

const themePicker = <Message>(h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class("docs-theme-preferences")],
    [
      h.label(
        [h.Class("docs-theme-label")],
        [
          h.span([h.Class("visually-hidden")], ["Select theme"]),
          themeIcon(h),
          h.select(
            [
              h.Id("docs-theme-select"),
              h.Class("docs-theme-select"),
              h.Attribute("autocomplete", "off"),
            ],
            [
              h.option([h.Value("dark")], ["Dark"]),
              h.option([h.Value("light")], ["Light"]),
              h.option([h.Value("auto"), h.Selected(true)], ["Auto"]),
            ]
          ),
          themeCaret(h),
        ]
      ),
    ]
  );

export const docsSidebar = <Message>(
  path: string,
  h: HtmlBuilder<Message>
): Html =>
  h.nav(
    [
      h.AriaLabel("Main"),
      h.Class(className(docsChrome.sidebar)),
      h.Id("docs-sidebar"),
    ],
    [
      h.ul(
        [h.Class(className(docsChrome.groupList))],
        docsSidebarGroups.map((group) => sidebarGroup(group, path, h))
      ),
      themePicker(h),
    ]
  );

export const docsMenuButton = <Message>(
  open: boolean,
  onToggle: () => Message,
  h: HtmlBuilder<Message>
): Html =>
  h.button(
    [
      h.Id("docs-menu-button"),
      h.Class("docs-menu-button"),
      h.Attribute("type", "button"),
      h.AriaLabel("Menu"),
      h.AriaExpanded(open),
      h.AriaControls("docs-sidebar"),
      h.OnClick(onToggle()),
    ],
    [
      h.svg(
        [
          h.Class("docs-menu-icon docs-menu-open"),
          h.Width("16"),
          h.Height("16"),
          h.ViewBox("0 0 24 24"),
          h.Fill("currentColor"),
          h.AriaHidden(true),
        ],
        [
          h.path([
            h.D(
              "M3 8h18a1 1 0 1 0 0-2H3a1 1 0 0 0 0 2Zm18 8H3a1 1 0 0 0 0 2h18a1 1 0 0 0 0-2Zm0-5H3a1 1 0 0 0 0 2h18a1 1 0 0 0 0-2Z"
            ),
          ]),
        ]
      ),
      h.svg(
        [
          h.Class("docs-menu-icon docs-menu-close"),
          h.Width("16"),
          h.Height("16"),
          h.ViewBox("0 0 24 24"),
          h.Fill("currentColor"),
          h.AriaHidden(true),
        ],
        [
          h.path([
            h.D(
              "m13.41 12 6.3-6.29a1.004 1.004 0 1 0-1.42-1.42L12 10.59l-6.29-6.3a1.004 1.004 0 0 0-1.42 1.42l6.3 6.29-6.3 6.29a1 1 0 0 0 0 1.42.998.998 0 0 0 1.42 0l6.29-6.3 6.29 6.3a.999.999 0 0 0 1.42 0 1 1 0 0 0 0-1.42L13.41 12Z"
            ),
          ]),
        ]
      ),
    ]
  );

export const docsBreadcrumb = <Message>(
  path: string,
  title: string,
  h: HtmlBuilder<Message>
): Html =>
  h.nav(
    [h.AriaLabel("Breadcrumb"), h.Class("docs-breadcrumb")],
    [
      docsHeaderTabs.find((tab) => tab.isActive(path))?.label ??
        "Getting started",
      " ",
      h.span([h.AriaHidden(true)], ["\u203A"]),
      " ",
      h.span([], [path === "/" ? "Overview" : title]),
    ]
  );

const tocCaret = <Message>(h: HtmlBuilder<Message>) =>
  h.svg(
    [
      h.Class("docs-mobile-toc-caret"),
      h.Width("16"),
      h.Height("16"),
      h.ViewBox("0 0 24 24"),
      h.Fill("currentColor"),
      h.AriaHidden(true),
    ],
    [
      h.path([
        h.D(
          "m14.83 11.29-4.24-4.24a1 1 0 1 0-1.42 1.41L12.71 12l-3.54 3.54a1 1 0 0 0 0 1.41 1 1 0 0 0 .71.29 1 1 0 0 0 .71-.29l4.24-4.24a1.002 1.002 0 0 0 0-1.42Z"
        ),
      ]),
    ]
  );

export const docsMobileToc = <Message>(
  model: Pick<ReaderModel, "mobileToc" | "readingAnchorId" | "references">,
  options: {
    readonly onEscape: () => Message;
    readonly onSelect: () => Message;
    readonly onToggle: () => Message;
  },
  h: HtmlBuilder<Message>
): Html | null =>
  Option.match(model.references, {
    onNone: () => null,
    onSome: (references) => {
      const currentId = Option.getOrElse(model.readingAnchorId, () => "");

      return h.div(
        [h.Class("docs-toc-slot")],
        [
          h.nav(
            [
              h.AriaLabelledBy("docs-mobile-toc-summary"),
              h.Class("docs-toc-bar"),
            ],
            [
              h.details(
                [
                  h.Id("docs-mobile-toc"),
                  h.Class("docs-mobile-toc"),
                  h.Open(model.mobileToc.open),
                  h.OnKeyDownPreventDefault((key) =>
                    key === "Escape"
                      ? Option.some(options.onEscape())
                      : Option.none()
                  ),
                ],
                [
                  h.summary(
                    [
                      h.Id("docs-mobile-toc-summary"),
                      h.Class("docs-mobile-toc-summary"),
                      h.OnClick(options.onToggle()),
                    ],
                    [
                      h.span(
                        [h.Class("docs-mobile-toc-toggle")],
                        ["On this page", tocCaret(h)]
                      ),
                      h.span(
                        [h.Class("docs-mobile-toc-current")],
                        [currentAnchorText(model)]
                      ),
                    ]
                  ),
                  h.div(
                    [h.Class("docs-mobile-toc-dropdown")],
                    [
                      h.ul(
                        [h.Class("docs-mobile-toc-list")],
                        references.anchors.map((anchor) =>
                          h.li(
                            [h.Key(anchor.id)],
                            [
                              h.a(
                                [
                                  h.Href(`#${anchor.id}`),
                                  h.Class("docs-mobile-toc-link"),
                                  ...(anchor.id === currentId
                                    ? [h.Attribute("aria-current", "true")]
                                    : []),
                                  h.OnClick(options.onSelect()),
                                ],
                                [anchor.text]
                              ),
                            ]
                          )
                        )
                      ),
                    ]
                  ),
                ]
              ),
            ]
          ),
        ]
      );
    },
  });

export const docsToc = <Message>(
  anchors: readonly { readonly id: string; readonly text: string }[],
  h: HtmlBuilder<Message>
): Html =>
  h.nav(
    [
      h.AriaLabelledBy("docs-toc-heading"),
      h.Class(className(docsChrome.toc)),
      h.Id("docs-toc"),
    ],
    [
      h.h2(
        [h.Id("docs-toc-heading"), h.Class(className(docsChrome.tocHeading))],
        ["On this page"]
      ),
      h.ul(
        [h.Class(className(docsChrome.groupList))],
        anchors.map((anchor) =>
          h.li(
            [h.Key(anchor.id)],
            [
              h.a(
                [
                  h.Href(`#${anchor.id}`),
                  h.Class(className(docsChrome.tocLink)),
                ],
                [anchor.text]
              ),
            ]
          )
        )
      ),
    ]
  );

export const docsActions = <Message>(
  options: {
    readonly copyStatus: typeof CopyStatus.Type;
    readonly markdownUrl: string;
    readonly onCopyPage: () => Message;
  },
  h: HtmlBuilder<Message>
): Html => {
  const label = copyLabel(options.copyStatus);
  const prompt = `Read ${options.markdownUrl} and help me with questions about this page.`;

  return h.div(
    [
      h.Class(`${className(docsChrome.actions)} docs-actions`),
      h.DataAttribute("md-url", options.markdownUrl),
    ],
    [
      Button.view(
        {
          onClick: options.onCopyPage(),
          toView: ({ button }) =>
            h.button(
              [
                ...button,
                h.Class(`${className(docsChrome.action)} docs-action`),
                h.AriaLabel("Copy page as markdown"),
              ],
              [
                copyIcon(h),
                h.span([h.DataAttribute("copy-label", "")], [label]),
              ]
            ),
        },
        h
      ),
      h.a(
        [
          h.Href(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`),
          h.Class(`${className(docsChrome.action)} docs-action`),
          h.Rel("noopener"),
          h.Attribute("target", "_blank"),
        ],
        ["Open in Claude"]
      ),
      h.a(
        [
          h.Href(
            `https://chatgpt.com/?hints=search&q=${encodeURIComponent(prompt)}`
          ),
          h.Class(`${className(docsChrome.action)} docs-action`),
          h.Rel("noopener"),
          h.Attribute("target", "_blank"),
        ],
        ["Open in ChatGPT"]
      ),
      h.a(
        [
          h.Href(options.markdownUrl),
          h.Class(
            `${className(docsChrome.action, docsChrome.actionGhost)} docs-action`
          ),
          h.Title("View raw markdown"),
        ],
        ["View as markdown"]
      ),
    ].flatMap((action) => [action, " "] as const)
  );
};

export const docsFooterNote = <Message>(h: HtmlBuilder<Message>) =>
  h.p(
    [h.Class(`${className(docsChrome.footerNote)} docs-footer-note`)],
    ["© 2026 Hypertask Lab Ltd."]
  );
