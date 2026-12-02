// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built site from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

let browser: Browser;

let built = "";

beforeAll(async () => {
  browser = await chromium.launch(
    existsSync("/usr/bin/google-chrome")
      ? { executablePath: "/usr/bin/google-chrome", headless: true }
      : { headless: true }
  );

  const html = await readFile(
    new URL("../dist/client/cli/commands/index.html", import.meta.url).pathname,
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

  const page = await browser.newPage();

  built = await page.evaluate(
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

  await page.close();
}, 120_000);

afterAll(() => browser.close());

it("the built cli commands page renders heading code at the heading size", async () => {
  const page = await browser.newPage({
    viewport: { height: 900, width: 1440 },
  });

  onTestFinished(() => page.close());

  await page.route("**/*", (route) => route.abort());

  await page.setContent(built);

  const heading = page.locator("h2#hypertask");

  expect(await heading.count()).toBe(1);

  const sizes = await heading.evaluate((element) => {
    const code = element.querySelector("code");

    return {
      code: code === null ? null : getComputedStyle(code).fontSize,
      heading: getComputedStyle(element).fontSize,
      label: code?.textContent,
    };
  });

  expect(sizes.label).toBe("hypertask");
  expect(sizes.heading).toBe("30px");
  expect(sizes.code).toBe(sizes.heading);
});
