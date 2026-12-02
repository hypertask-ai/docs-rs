// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built site from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

const tabLook = (element: Element) => {
  const style = getComputedStyle(element);

  return { boxShadow: style.boxShadow, fontWeight: style.fontWeight };
};

let browser: Browser;

let introduction = "";

beforeAll(async () => {
  browser = await chromium.launch(
    existsSync("/usr/bin/google-chrome")
      ? { executablePath: "/usr/bin/google-chrome", headless: true }
      : { headless: true }
  );

  const fixture = await browser.newPage();

  const html = await readFile(
    new URL(
      "../dist/client/getting-started/introduction/index.html",
      import.meta.url
    ).pathname,
    "utf-8"
  );

  const stylesheets = await Promise.all(
    [...html.matchAll(stylesheetLink)].map((match) =>
      readFile(
        new URL(`../dist/client${match.groups?.href ?? ""}`, import.meta.url)
          .pathname,
        "utf-8"
      )
    )
  );

  introduction = await fixture.evaluate(
    ({ css, source }) => {
      const parsed = new DOMParser().parseFromString(source, "text/html");

      for (const script of parsed.querySelectorAll("script")) {
        script.remove();
      }

      for (const link of parsed.querySelectorAll('link[rel="stylesheet"]')) {
        link.remove();
      }

      const style = parsed.createElement("style");
      style.textContent = css;
      parsed.head.append(style);

      return `<!doctype html>${parsed.documentElement.outerHTML}`;
    },
    { css: stylesheets.join("\n"), source: html }
  );

  await fixture.close();
}, 120_000);

afterAll(() => browser.close());

it("the built introduction tabs keep the live selected and unselected tab look", async () => {
  const tab = await browser.newPage();

  onTestFinished(() => tab.close());

  await tab.route("**/*", (route) => route.abort());

  await tab.setContent(introduction);

  const selected = await tab
    .locator('.docs-tabs [role="tab"][aria-selected="true"]')
    .first()
    .evaluate(tabLook);

  const unselected = await tab
    .locator('.docs-tabs [role="tab"][aria-selected="false"]')
    .first()
    .evaluate(tabLook);

  expect(selected.boxShadow).toContain("rgb(217, 119, 87)");
  expect(selected.fontWeight).toBe("600");
  expect(unselected.fontWeight).toBe("400");
  expect(unselected.boxShadow).toContain("rgb(52, 56, 66)");
});
