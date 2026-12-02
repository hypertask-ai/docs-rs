import { ElementType, parseDocument } from "htmlparser2";

const skippedNodes = new Set(["noscript", "script", "style", "template"]);

type DomNode = ReturnType<typeof parseDocument>["children"][number];

const collectText = (node: DomNode, parts: string[]): void => {
  if (node.type === ElementType.Text) {
    parts.push(node.data);

    return;
  }

  if ("name" in node && skippedNodes.has(node.name)) {
    return;
  }

  if ("children" in node) {
    for (const child of node.children) {
      collectText(child, parts);
    }
  }
};

export const parityPageText = (html: string): string => {
  const parts: string[] = [];

  for (const node of parseDocument(html).children) {
    collectText(node, parts);
  }

  return parts.join("").replaceAll(/\s+/gu, " ").trim();
};
