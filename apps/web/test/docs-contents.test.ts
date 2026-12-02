import { expect, it } from "@effect/vitest";
import { Option } from "effect";

import { docsReadingLine } from "../src/features/docs-contents.js";
import {
  currentHeadingId,
  keptHeadingId,
} from "../src/features/docs-reading-position.js";
import type { DocsHeadingPosition } from "../src/features/docs-reading-position.js";

const positions: readonly DocsHeadingPosition[] = [
  { id: "_top", top: 168 },
  { id: "setup-options", top: 205 },
  { id: "core-concepts", top: 640 },
];

it("DocsReadingLine: the desktop line is the header bottom plus the old 32px gap and 53px band", () => {
  expect(docsReadingLine(120)).toBe(205);
  expect(docsReadingLine(0)).toBe(85);
});

it("DocsReadingLine: the current contents row is the last heading at or above the line", () => {
  const line = docsReadingLine(120);

  expect(currentHeadingId(positions, line)).toEqual(
    Option.some("setup-options")
  );

  expect(currentHeadingId(positions, 0)).toEqual(Option.none());

  expect(currentHeadingId(positions, 10_000)).toEqual(
    Option.some("core-concepts")
  );

  expect(currentHeadingId([], line)).toEqual(Option.none());

  expect(currentHeadingId([{ id: "_top", top: 400 }], line)).toEqual(
    Option.none()
  );
});

const homeAtTop: readonly DocsHeadingPosition[] = [
  { id: "_top", top: 246 },
  { id: "choose-your-interface", top: 670 },
  { id: "install-the-cli", top: 918 },
];

const homeAtBottom: readonly DocsHeadingPosition[] = [
  { id: "_top", top: -305 },
  { id: "choose-your-interface", top: 119 },
  { id: "install-the-cli", top: 367 },
];

it("DocsReadingLine: the current row stays put when no heading reaches the line", () => {
  const line = docsReadingLine(120);

  expect(keptHeadingId(Option.none(), homeAtTop, line)).toEqual(Option.none());

  expect(keptHeadingId(Option.none(), homeAtBottom, line)).toEqual(
    Option.some("choose-your-interface")
  );

  expect(
    keptHeadingId(Option.some("choose-your-interface"), homeAtTop, line)
  ).toEqual(Option.some("choose-your-interface"));
});

it("DocsReadingLine: one heading above the line wins over the headings below it, in document order", () => {
  const line = docsReadingLine(120);

  expect(
    currentHeadingId(
      [
        { id: "_top", top: 100 },
        { id: "setup-options", top: 600 },
        { id: "core-concepts", top: 900 },
      ],
      line
    )
  ).toEqual(Option.some("_top"));

  expect(
    currentHeadingId(
      [
        { id: "_top", top: -400 },
        { id: "setup-options", top: 100 },
        { id: "core-concepts", top: 900 },
      ],
      line
    )
  ).toEqual(Option.some("setup-options"));
});
