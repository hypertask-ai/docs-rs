import { ElementType, parseDocument } from "htmlparser2";

const skippedNodes = new Set(["noscript", "script", "style", "template"]);

const blockNodes = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "br",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "option",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
]);

type DomNode = ReturnType<typeof parseDocument>["children"][number];

const collectText = (node: DomNode, parts: string[]): void => {
  if (node.type === ElementType.Text) {
    parts.push(node.data);

    return;
  }

  if ("name" in node && skippedNodes.has(node.name)) {
    return;
  }

  const block = "name" in node && blockNodes.has(node.name);

  if (block) {
    parts.push(" ");
  }

  if ("children" in node) {
    for (const child of node.children) {
      collectText(child, parts);
    }
  }

  if (block) {
    parts.push(" ");
  }
};

export const parityPageText = (html: string): string => {
  const parts: string[] = [];

  for (const node of parseDocument(html).children) {
    collectText(node, parts);
  }

  return parts.join("").replaceAll(/\s+/gu, " ").trim();
};
