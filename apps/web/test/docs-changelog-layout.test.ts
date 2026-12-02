// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built entry page from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

import {
  changelogCardVisible,
  changelogCountLabel,
} from "../src/client/changelog-filter.js";

interface Box {
  readonly bottom: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

interface IndexCount {
  readonly cardCount: number;
  readonly countLive: string | null;
  readonly countRole: string | null;
  readonly countText: string;
  readonly filterDisplay: string | null;
  readonly labelText: string;
  readonly options: readonly string[];
  readonly taggedCards: number;
}

const zeroBox: Box = { bottom: 0, height: 0, left: 0, right: 0, top: 0 };

const boxOf = async (page: Page, selector: string): Promise<Box> => {
  const found = await page.evaluate((css) => {
    const element = document.querySelector(css);

    if (element === null) {
      return null;
    }

    const { bottom, height, left, right, top } =
      element.getBoundingClientRect();

    return { bottom, height, left, right, top };
  }, selector);

  return found ?? zeroBox;
};

const entry = "changelog/2026-08-04-agent-mentions-notify-people-3cb83f";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

let browser: Browser;

let prepared = "";

let preparedIndex = "";

const indexPage = async (): Promise<Page> => {
  const page = await browser.newPage({
    viewport: { height: 900, width: 1440 },
  });

  onTestFinished(() => page.close());

  await page.route("**/*", (route) => route.abort());

  await page.setContent(preparedIndex);

  return page;
};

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

  preparedIndex = await documentFor(
    await readFile(
      new URL("../dist/client/changelog/index.html", import.meta.url).pathname,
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

it("the built changelog entry keeps the page actions inside the column and the live 96px band above the footer", async () => {
  const page = await browser.newPage({
    viewport: { height: 900, width: 1440 },
  });

  onTestFinished(() => page.close());

  await page.route("**/*", (route) => route.abort());

  await page.setContent(prepared);

  const measured = await page.evaluate(() => {
    const actions = document.querySelector(".docs-actions");
    const main = document.querySelector(".docs-main");
    const pane = document.querySelector(".docs-pane");
    const footer = document.querySelector(".docs-footer-note");

    const footerGap =
      pane === null || footer === null
        ? null
        : footer.getBoundingClientRect().top -
          pane.getBoundingClientRect().bottom -
          Number(getComputedStyle(footer).marginTop.replace("px", ""));

    const contentToFooter =
      main === null || footer === null
        ? null
        : footer.getBoundingClientRect().top -
          main.getBoundingClientRect().bottom;

    return {
      actionsRight:
        actions === null ? null : actions.getBoundingClientRect().right,
      contentToFooter,
      footerGap,
      mainRight: main === null ? null : main.getBoundingClientRect().right,
      panePaddingBottom:
        pane === null ? null : getComputedStyle(pane).paddingBottom,
    };
  });

  expect(measured.mainRight).toBe(1232);
  expect(measured.actionsRight).toBe(measured.mainRight);
  expect(measured.panePaddingBottom).toBe("96px");
  expect(measured.footerGap).toBeCloseTo(96, 2);
  expect(measured.contentToFooter).toBeCloseTo(219, 2);
});

const indexCount = async () => {
  const page = await indexPage();

  const shown = await page.evaluate((): IndexCount => {
    const select = document.querySelector<HTMLSelectElement>("#area-filter");
    const filter = document.querySelector(".changelog-filter");
    const count = document.querySelector(".changelog-count");
    const label = document.querySelector(".changelog-filter label");

    return {
      cardCount: document.querySelectorAll(".changelog-card").length,
      countLive: count?.getAttribute("aria-live") ?? null,
      countRole: count?.getAttribute("role") ?? null,
      countText: (count?.textContent ?? "").trim(),
      filterDisplay: filter === null ? null : getComputedStyle(filter).display,
      labelText: (label?.textContent ?? "").trim(),
      options:
        select === null
          ? []
          : [...select.options].map((option) =>
              (option.textContent ?? "").trim()
            ),
      taggedCards: document.querySelectorAll(".changelog-card[data-tags]")
        .length,
    };
  });

  return shown;
};

it("the built changelog index shows the visible area filter and its count line", async () => {
  const shown = await indexCount();

  expect(shown.filterDisplay).toBe("grid");
  expect(shown.labelText).toBe("Filter by area");
  expect(shown.options.at(0)).toBe("All areas");
  expect(shown.options).toContain("AI Chat");
  expect(shown.taggedCards).toBe(shown.cardCount);
  expect(shown.countText).toBe(`${shown.cardCount} updates`);
  expect(shown.countRole).toBe("status");
  expect(shown.countLive).toBe("polite");
});

it("the built changelog index puts the RSS link on the same row as the filter", async () => {
  const page = await indexPage();

  const [rss, select] = await Promise.all([
    boxOf(page, ".changelog-rss"),
    boxOf(page, "#area-filter"),
  ]);

  expect(select.height).toBeGreaterThanOrEqual(44);
  expect(select.height).toBeLessThan(60);
  expect(rss.height).toBeGreaterThanOrEqual(44);
  expect(rss.height).toBeLessThanOrEqual(50);
  expect(rss.bottom).toBeCloseTo(select.bottom, 2);
  expect(Math.max(select.top, rss.top)).toBeLessThan(
    Math.min(select.bottom, rss.bottom)
  );
  expect(rss.left).toBeGreaterThan(select.right);
  expect(rss.right).toBe(1232);
});

it("the built changelog index aligns the kicker with the main column", async () => {
  const page = await indexPage();

  const [kicker, main] = await Promise.all([
    boxOf(page, ".docs-kicker"),
    boxOf(page, ".docs-main"),
  ]);

  expect(main.left).toBe(208);
  expect(kicker.left).toBe(main.left);
});

it("the changelog filter counts the cards it keeps and names the chosen area", () => {
  expect(changelogCardVisible(["Tasks", "Agents"], "")).toBe(true);
  expect(changelogCardVisible(["Tasks", "Agents"], "Agents")).toBe(true);
  expect(changelogCardVisible(["Tasks", "Agents"], "Billing")).toBe(false);
  expect(changelogCountLabel(638, "")).toBe("638 updates");
  expect(changelogCountLabel(1, "AI Chat")).toBe("1 update in AI Chat");
});
