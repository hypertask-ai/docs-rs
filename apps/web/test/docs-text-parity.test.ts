// @effect-diagnostics-next-line nodeBuiltinImport:off -- The built pages are read as bytes from the build output.
import { readFileSync } from "node:fs";

import { expect, it } from "@effect/vitest";

import { parityPageText } from "../../site/scripts/docs-parity-text.ts";

const builtPage = (path: string): string =>
  readFileSync(new URL(`../dist/client${path}index.html`, import.meta.url), {
    encoding: "utf-8",
  });

const mainText = (path: string): string => {
  const html = builtPage(path);
  const start = html.indexOf("<main");
  const end = html.indexOf("</main>");

  return parityPageText(html.slice(start, end + "</main>".length));
};

it("keeps every code line apart like the live page", () => {
  expect(mainText("/getting-started/quickstart/")).toContain(
    '"Authorization": "Bearer YOUR_API_KEY" } } } } Open Settings > Developer'
  );
});

it("separates the changelog area filter label, its first option and the next", () => {
  expect(mainText("/changelog/")).toContain(
    "Filter by area All areas AI AI Chat"
  );
});

it("links a body heading that repeats the page title", () => {
  expect(mainText("/features/favorites/")).toContain(
    "Favorites Section titled “Favorites” Keep your most important boards"
  );
});

it("links a body heading inside a list item", () => {
  expect(mainText("/features/tasks/")).toContain(
    "Section titled “board picker: Start typing # to select or create boards.” My Tasks toolbar"
  );
});

it("embeds the live videos and keeps their titles out of the page text", () => {
  const page = builtPage("/getting-started/troubleshooting-login/");

  expect(page).toContain(
    'src="https://www.youtube-nocookie.com/embed/J7GYxffM7FE"'
  );
  expect(page).toContain(
    'src="https://www.youtube-nocookie.com/embed/T4JnbqyPovw"'
  );
  expect(mainText("/getting-started/troubleshooting-login/")).not.toContain(
    "Hypertask Live Demo"
  );
  expect(mainText("/getting-started/troubleshooting-login/")).not.toContain(
    "Hypertask Quickstart"
  );
});
