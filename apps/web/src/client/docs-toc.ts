import { Option } from "effect";

import { docsReadingLine } from "../features/docs-contents.js";
import { readingHeadingId } from "../features/docs-reading-position.js";
import type { DocsHeadingPosition } from "../features/docs-reading-position.js";

const tocRows = (): readonly HTMLAnchorElement[] => [
  ...document.querySelectorAll<HTMLAnchorElement>("#docs-toc a[href^='#']"),
];

const anchorId = (link: HTMLAnchorElement): string =>
  decodeURIComponent(link.hash.slice(1));

const headingPositions = (): readonly DocsHeadingPosition[] =>
  tocRows().flatMap((link) => {
    const id = anchorId(link);
    const heading = document.querySelector(`[id="${CSS.escape(id)}"]`);

    return heading === null
      ? []
      : [{ id, top: heading.getBoundingClientRect().top }];
  });

const headerHeight = (): number =>
  document.querySelector(".docs-header")?.getBoundingClientRect().height ?? 0;

const markCurrent = (current: string): void => {
  for (const link of tocRows()) {
    if (anchorId(link) === current) {
      link.setAttribute("aria-current", "true");
    } else {
      link.removeAttribute("aria-current");
    }
  }
};

const markedId = (): Option.Option<string> => {
  const marked = document.querySelector<HTMLAnchorElement>(
    "#docs-toc a[aria-current='true']"
  );

  return marked === null ? Option.none() : Option.some(anchorId(marked));
};

const syncCurrent = (): void => {
  const current = readingHeadingId(
    markedId(),
    headingPositions(),
    docsReadingLine(headerHeight())
  );

  if (Option.isSome(current)) {
    markCurrent(current.value);
  }
};

export const bindDocsContents = (): void => {
  if (document.querySelector("#docs-toc") === null) {
    return;
  }

  let frame = 0;

  const schedule = (): void => {
    if (frame !== 0) {
      return;
    }

    frame = window.requestAnimationFrame(() => {
      frame = 0;
      syncCurrent();
    });
  };

  syncCurrent();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
};
