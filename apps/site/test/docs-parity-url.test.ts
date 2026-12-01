import { expect, it } from "@effect/vitest";

import { docsParityUrl } from "../../../scripts/docs-parity-url.ts";

it.each([
  [
    "https://docs.hypertask.ai/ratstack",
    "/cli/commands/",
    "https://docs.hypertask.ai/ratstack/cli/commands/",
  ],
  [
    "https://docs.hypertask.ai/ratstack/",
    "/cli/commands/",
    "https://docs.hypertask.ai/ratstack/cli/commands/",
  ],
  [
    "https://docs.hypertask.ai/preview/ratstack///",
    "/cli/commands/",
    "https://docs.hypertask.ai/preview/ratstack/cli/commands/",
  ],
  [
    "https://docs.hypertask.ai/ratstack",
    "/",
    "https://docs.hypertask.ai/ratstack/",
  ],
  [
    "https://docs.hypertask.ai",
    "/cli/commands/",
    "https://docs.hypertask.ai/cli/commands/",
  ],
  [
    "https://docs.hypertask.ai/",
    "/cli/commands/",
    "https://docs.hypertask.ai/cli/commands/",
  ],
])("resolves %s and %s to %s", (base, pagePath, expected) => {
  expect(docsParityUrl(base, pagePath)).toBe(expected);
});
