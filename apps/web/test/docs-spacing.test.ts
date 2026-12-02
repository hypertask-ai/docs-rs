// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built site from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

const widths = [390, 1440] as const;

const pages = [
  { file: "index.html", name: "home" },
  { file: "features/agents/index.html", name: "agents" },
  { file: "api/rest-api/index.html", name: "rest" },
] as const;

let browser: Browser;

const prepared = new Map<string, string>();

const readStylesheet = (href: string) =>
  readFile(new URL(`../dist/client${href}`, import.meta.url).pathname, "utf-8");

const stylesheetHrefs = async (html: string) => {
  const page = await browser.newPage();

  const hrefs: readonly string[] = await page.evaluate(
    (source) =>
      Array.from(
        new DOMParser()
          .parseFromString(source, "text/html")
          .querySelectorAll('link[rel="stylesheet"]'),
        (link) => link.getAttribute("href") ?? ""
      ),
    html
  );

  await page.close();

  return hrefs;
};

const prepare = async (file: string) => {
  const html = await readFile(
    new URL(`../dist/client/${file}`, import.meta.url).pathname,
    "utf-8"
  );

  const hrefs = await stylesheetHrefs(html);

  const stylesheets = await Promise.all(
    hrefs.flatMap((href) => (href === "" ? [] : [readStylesheet(href)]))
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

      const base = parsed.createElement("base");
      base.href = "https://docs-built.test/";
      parsed.head.prepend(base);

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

  const entries = await Promise.all(
    pages.map(async ({ file, name }) => [name, await prepare(file)] as const)
  );

  for (const [name, document] of entries) {
    prepared.set(name, document);
  }
}, 120_000);

afterAll(() => browser.close());

const open = async (name: string, width: number) => {
  const page = await browser.newPage({ viewport: { height: 900, width } });

  onTestFinished(() => page.close());

  await page.route("**/*", (route) => route.abort());

  await page.setContent(prepared.get(name) ?? "");

  return page;
};

const cases = widths.flatMap((width) =>
  pages.map(({ name }) => [name, width] as const)
);

const summaryMetrics = (element: Element) => {
  const style = getComputedStyle(element);

  return {
    fontSize: style.fontSize,
    height: element.getBoundingClientRect().height,
    lineHeight: style.lineHeight,
    paddingTop: style.paddingTop,
  };
};

const linkMetrics = (element: Element) => {
  const style = getComputedStyle(element);

  return {
    height: element.getBoundingClientRect().height,
    lineHeight: style.lineHeight,
    paddingTop: style.paddingTop,
    y: element.getBoundingClientRect().y,
  };
};

const caretMetrics = (element: Element) => {
  const box = element.getBoundingClientRect();

  return { height: box.height, width: box.width };
};

const styleValue = (element: Element, property: string) =>
  getComputedStyle(element).getPropertyValue(property);

const boxMetrics = (element: Element) => {
  const box = element.getBoundingClientRect();

  return {
    bottom: box.bottom,
    height: box.height,
    top: box.top,
  };
};

it.each(cases)(
  "the built %s keeps the live sidebar rows at %ipx",
  async (name, width) => {
    const page = await open(name, width);

    const summary = await page
      .locator("#docs-sidebar summary")
      .first()
      .evaluate(summaryMetrics);

    const caret = await page
      .locator("#docs-sidebar summary svg")
      .first()
      .evaluate(caretMetrics);

    const link = await page
      .locator("#docs-sidebar ul a")
      .first()
      .evaluate(linkMetrics);

    const sidebarY = await page
      .locator("#docs-sidebar")
      .evaluate((element) => element.getBoundingClientRect().y);

    expect(summary.paddingTop).toBe("22px");
    expect(summary.fontSize).toBe("13px");
    expect(summary.lineHeight).toBe("18.2px");
    expect(summary.height).toBeCloseTo(48, 2);
    expect(caret).toEqual({ height: 20, width: 20 });
    expect(link.paddingTop).toBe("6px");
    expect(link.lineHeight).toBe("19.6px");
    expect(link.height).toBeCloseTo(31.59375, 2);
    expect(link.y - sidebarY).toBeCloseTo(60, 2);
  }
);

it.each(cases)(
  "the built %s keeps the live page end spacing at %ipx",
  async (name, width) => {
    const page = await open(name, width);

    const footer = page.locator(".docs-footer-note");
    const kbd = page.locator(".docs-kbd");
    const label = page.locator(".docs-search-label");
    const pane = page.locator(".docs-pane");
    const pagination = page.locator("nav.docs-pagination");

    expect(await pagination.evaluate(styleValue, "margin-top")).toBe("96px");

    expect(await pane.evaluate(styleValue, "padding-bottom")).toBe("96px");

    expect(await footer.evaluate(styleValue, "margin-top")).toBe("27px");

    expect(await footer.evaluate(styleValue, "margin-bottom")).toBe("0px");

    expect(await label.evaluate(styleValue, "font-size")).toBe("14px");

    expect(await label.evaluate(styleValue, "line-height")).toBe("24.5px");

    expect(await kbd.evaluate(styleValue, "padding")).toBe("0px 6px");

    const kbdBox = await kbd.evaluate(boxMetrics);

    expect(await kbd.evaluate(styleValue, "display")).toBe(
      width === 390 ? "none" : "flex"
    );

    expect(kbdBox.height).toBeCloseTo(width === 390 ? 0 : 15, 2);
  }
);

it.each(widths)(
  "the built home keeps the live ask help gap and card grid at %ipx",
  async (width) => {
    const page = await open("home", width);

    const ask = await page.locator(".ask-help").evaluate(boxMetrics);

    const cards = await page
      .locator(".interface-cards")
      .evaluate(styleValue, "margin-top");

    const paragraph = await page.locator(".ask-help").evaluate((element) => {
      const box = element
        .closest("p")
        ?.nextElementSibling?.getBoundingClientRect();

      return { top: box?.top ?? null };
    });

    expect(cards).toBe("16px");
    expect((paragraph.top ?? 0) - ask.bottom).toBeCloseTo(24, 2);
  }
);

it("the built nested list that starts a list item keeps the live zero top margin", async () => {
  const page = await open("rest", 1440);

  const margins = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll(".docs-main li > ul, .docs-main li > ol"),
      (list) => ({
        marginTop: getComputedStyle(list).marginTop,
        startsTheItem: list === list.parentElement?.firstElementChild,
      })
    )
  );

  const leading = margins.filter(({ startsTheItem }) => startsTheItem);

  expect(leading.length).toBeGreaterThan(0);
  expect(leading.filter(({ marginTop }) => marginTop !== "0px")).toEqual([]);
});
