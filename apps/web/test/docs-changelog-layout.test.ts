// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built entry page from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

const entry = "changelog/2026-08-04-agent-mentions-notify-people-3cb83f";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

let browser: Browser;

let prepared = "";

const documentFor = async (html: string) => {
  const hrefs = [...html.matchAll(stylesheetLink)].map(
    (match) => match.groups?.href ?? ""
  );

  const stylesheets = await Promise.all(
    hrefs.flatMap((href) =>
      href === ""
        ? []
        : [
            readFile(
              new URL(`../dist/client${href}`, import.meta.url).pathname,
              "utf-8"
            ),
          ]
    )
  );

  const page = await browser.newPage();

  const document = await page.evaluate(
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

  return document;
};

beforeAll(async () => {
  browser = await chromium.launch(
    existsSync("/usr/bin/google-chrome")
      ? { executablePath: "/usr/bin/google-chrome", headless: true }
      : { headless: true }
  );

  prepared = await documentFor(
    await readFile(
      new URL(`../dist/client/${entry}/index.html`, import.meta.url).pathname,
      "utf-8"
    )
  );
}, 120_000);

afterAll(() => browser.close());

it("the built changelog entry drops the sidebar and contents list and keeps the live tags and header accent", async () => {
  const page = await browser.newPage({
    viewport: { height: 900, width: 1440 },
  });

  onTestFinished(() => page.close());

  await page.route("**/*", (route) => route.abort());

  await page.setContent(prepared);

  const measured = await page.evaluate(() => {
    const tags = document.querySelector(".changelog-tags");
    const tab = document.querySelector(".docs-section-tabs a");
    const back = document.querySelector(".changelog-back");

    return {
      backColor: back === null ? null : getComputedStyle(back).color,
      backText: back === null ? null : (back.textContent ?? "").trim(),
      entryWidth:
        document.querySelector(".changelog-entry")?.getBoundingClientRect()
          .width ?? null,
      hasSidebar: document.querySelector("#docs-sidebar") !== null,
      hasToc: document.querySelector("#docs-toc") !== null,
      mainWidth:
        document.querySelector(".docs-main")?.getBoundingClientRect().width ??
        null,
      tabColor: tab === null ? null : getComputedStyle(tab).color,
      tagItems:
        tags === null
          ? null
          : Array.from(tags.children, (child) =>
              (child.textContent ?? "").trim()
            ),
      tagLabel: tags === null ? null : tags.getAttribute("aria-label"),
      tagTag: tags === null ? null : tags.tagName,
    };
  });

  expect(measured.hasSidebar).toBe(false);
  expect(measured.hasToc).toBe(false);
  expect(measured.tagTag).toBe("UL");
  expect(measured.tagLabel).toBe("Areas");
  expect(measured.tagItems).toEqual(["Tasks", "Agents", "Inbox"]);
  expect(measured.backText).toBe("← Back to all");
  expect(measured.backColor).toBe("rgb(244, 244, 247)");
  expect(measured.tabColor).toBe("rgb(217, 119, 87)");
  expect(measured.mainWidth).toBe(1024);
  expect(measured.entryWidth).toBe(768);
});
