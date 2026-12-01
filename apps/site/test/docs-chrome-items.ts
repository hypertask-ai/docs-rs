import { DomUtils, parseDocument } from "htmlparser2";

export const docsChromeItems = (html: string) => {
  const document = parseDocument(html);

  const sidebar = DomUtils.getElementsByTagName("nav", document.children).find(
    (element) => element.attribs["aria-label"] === "Main"
  );

  return {
    headingLinks: DomUtils.getElementsByTagName("a", document.children)
      .filter((element) =>
        (element.attribs.class ?? "").split(/\s+/u).includes("sl-anchor-link")
      )
      .map((element) => ({
        href: element.attribs.href,
        label: DomUtils.textContent(element).trim(),
        svgCount: DomUtils.getElementsByTagName("svg", element.children).length,
      })),
    scripts: DomUtils.getElementsByTagName("script", document.children).map(
      (element) => element.attribs
    ),
    sidebar: DomUtils.getElementsByTagName(
      "details",
      sidebar?.children ?? []
    ).map((element) => ({
      items: DomUtils.getElementsByTagName("a", element.children).map(
        (link) => ({
          href: link.attribs.href,
          label: DomUtils.textContent(link).trim(),
        })
      ),
      label: DomUtils.textContent(
        DomUtils.getElementsByTagName("summary", element.children)
      ).trim(),
    })),
  };
};
