import type { Html, HtmlBuilder } from "foldkit/html";

import { ReaderNode } from "../client/reader-node.js";
import type { ReaderNodeValue } from "../client/reader-node.js";
import { docsHeading } from "./docs-chrome.js";

const nodeText = (node: ReaderNodeValue): string =>
  ReaderNode.$match(node, {
    CopyPrompt: () => "",
    Element: ({ children }) => children.map(nodeText).join(""),
    Text: ({ value }) => value,
  });

export const renderReaderNode = <Message>(
  node: ReaderNodeValue,
  h: HtmlBuilder<Message>,
  copyControl: (id: string, primary: boolean) => Html,
  linkHeadings = false
): Html | string =>
  ReaderNode.$match(node, {
    CopyPrompt: ({ id, primary }) => copyControl(id, primary),
    Element: ({ attributes, children, tag }) => {
      const hasHeadingLink = children.some(
        (child) =>
          ReaderNode.$is("Element")(child) &&
          child.tag === "a" &&
          child.attributes.some(
            ({ name, value }) =>
              name === "class" && value.split(/\s+/u).includes("sl-anchor-link")
          )
      );

      const element = h[tag](
        attributes.map(({ name, value }) => h.Attribute(name, value)),
        children.map((child) =>
          renderReaderNode(
            child,
            h,
            copyControl,
            linkHeadings && !hasHeadingLink
          )
        )
      );

      const id = attributes.find((attribute) => attribute.name === "id")?.value;

      return linkHeadings &&
        /^h[2-6]$/u.test(tag) &&
        id !== undefined &&
        id !== ""
        ? docsHeading(element, id, children.map(nodeText).join("").trim(), h)
        : element;
    },
    Text: ({ value }) => value,
  });
