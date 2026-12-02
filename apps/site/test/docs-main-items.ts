import { DomUtils, parseDocument } from "htmlparser2";

const text = (node: Parameters<typeof DomUtils.textContent>[0]) =>
  DomUtils.textContent(node).replaceAll(/\s+/gu, " ").trim();

export const docsMainItems = (html: string) => {
  const document = parseDocument(html);
  const main = DomUtils.getElementsByTagName("main", document.children).at(0);
  const children = main?.children ?? [];

  for (const script of DomUtils.getElementsByTagName("script", children)) {
    DomUtils.removeElement(script);
  }

  return {
    actions: DomUtils.getElementsByTagName("button", children)
      .filter(
        (button) => button.attribs["aria-label"] === "Copy page as markdown"
      )
      .map((button) => text(button)),
    links: DomUtils.getElementsByTagName("a", children).map((link) => ({
      href: link.attribs.href,
      rel: link.attribs.rel,
      text: text(link),
    })),
    markdownUrls: DomUtils.findAll(
      (element) => element.attribs["data-md-url"] !== undefined,
      children
    ).map((element) => element.attribs["data-md-url"]),
    text: text(children),
  };
};
