// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built site from disk and drives a real Chromium page, so Node built-ins, Promises and Playwright are the right tools at that boundary.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, expect, it, onTestFinished } from "vitest";

const fontSans =
  '"IBM Plex Sans", sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"';

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

const widths = [390, 1440] as const;

const paths = ["features/agents", "getting-started/quickstart"] as const;

const prepared = new Map<string, string>();

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch(
    existsSync("/usr/bin/google-chrome")
      ? { executablePath: "/usr/bin/google-chrome", headless: true }
      : { headless: true }
  );

  const page = await browser.newPage();

  const rendered = await Promise.all(
    paths.map(async (path) => {
      const html = await readFile(
        new URL(`../dist/client/${path}/index.html`, import.meta.url).pathname,
        "utf-8"
      );

      const stylesheets = await Promise.all(
        [...html.matchAll(stylesheetLink)].map((match) =>
          readFile(
            new URL(
              `../dist/client${match.groups?.href ?? ""}`,
              import.meta.url
            ).pathname,
            "utf-8"
          )
        )
      );

      const document = await page.evaluate(
        ({ css, source }) => {
          const parsed = new DOMParser().parseFromString(source, "text/html");

          for (const script of parsed.querySelectorAll("script")) {
            script.remove();
          }

          for (const link of parsed.querySelectorAll(
            'link[rel="stylesheet"]'
          )) {
            link.remove();
          }

          const style = parsed.createElement("style");
          style.textContent = css;
          parsed.head.append(style);

          return parsed.documentElement.outerHTML;
        },
        { css: stylesheets.join("\n"), source: html }
      );

      return [path, document] as const;
    })
  );

  for (const [path, document] of rendered) {
    prepared.set(path, document);
  }

  await page.close();
}, 120_000);

afterAll(() => browser.close());

const cases = widths.flatMap((width) =>
  paths.map((path) => [path, width] as const)
);

it.each(cases)(
  "the built %s keeps the live typography, content edges and action wrapping at %ipx",
  async (path, width) => {
    const page = await browser.newPage({ viewport: { height: 900, width } });

    onTestFinished(() => page.close());

    await page.route("**/*", (route) => route.abort());

    await page.setContent(prepared.get(path) ?? "");

    const typography = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => {
          const style = getComputedStyle(element);

          return {
            family: style.fontFamily,
            lineHeight: style.lineHeight,
            size: style.fontSize,
            spacing: style.letterSpacing,
          };
        });

    expect(await typography(".docs-main p"), ".docs-main p").toEqual({
      family: fontSans,
      lineHeight: "26px",
      size: "16px",
      spacing: "normal",
    });

    expect(await typography(".docs-main li"), ".docs-main li").toEqual({
      family: fontSans,
      lineHeight: "26px",
      size: "16px",
      spacing: "normal",
    });

    expect(await typography("#docs-sidebar a"), "#docs-sidebar a").toEqual({
      family: fontSans,
      lineHeight: "19.6px",
      size: "14px",
      spacing: "normal",
    });

    expect(await typography("#docs-toc a"), "#docs-toc a").toEqual({
      family: fontSans,
      lineHeight: "16.25px",
      size: "13px",
      spacing: "normal",
    });

    const paragraph = await page
      .locator(".docs-main > p")
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);

        return { bottom: style.marginBottom, top: style.marginTop };
      });

    expect(paragraph).toEqual({
      bottom: "0px",
      top: path === "features/agents" ? "0px" : "16px",
    });

    const spacing = await page
      .locator(".docs-main ol")
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);

        return {
          bottom: style.marginBottom,
          padding: style.paddingInlineStart,
          top: style.marginTop,
        };
      });

    expect(spacing).toEqual({
      bottom: "0px",
      padding: path === "features/agents" ? "40px" : "0px",
      top: "16px",
    });

    const geometry = await page.locator(".docs-main").evaluate((element) => {
      const rect = element.getBoundingClientRect();

      return { width: rect.width, x: rect.x };
    });

    expect(geometry).toEqual(
      width === 390 ? { width: 358, x: 16 } : { width: 720, x: 344 }
    );

    const headings = await page.locator(".docs-main h1").evaluate((element) => {
      const style = getComputedStyle(element);

      return {
        family: style.fontFamily,
        lineHeight: style.lineHeight,
        size: style.fontSize,
        spacing: style.letterSpacing,
      };
    });

    expect(headings).toEqual({
      family: "Newsreader, serif",
      lineHeight: width === 390 ? "44px" : "54px",
      size: width === 390 ? "40px" : "48px",
      spacing: "-0.96px",
    });

    const code = await page
      .locator(".docs-main pre code")
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);

        return {
          family: style.fontFamily,
          lineHeight: style.lineHeight,
          size: style.fontSize,
        };
      });

    expect(code).toEqual({
      family: '"IBM Plex Mono", monospace',
      lineHeight: "22.75px",
      size: "13px",
    });

    const fonts = await page.evaluate(() =>
      Array.from(document.fonts, (font) => font.family)
    );

    expect(fonts).not.toContain("IBM Plex Sans");
    expect(fonts).not.toContain("Newsreader");

    const actions = await page
      .locator("[data-md-url] > :is(button, a)")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();

          return { right: rect.right, x: rect.x, y: rect.y };
        })
      );

    expect(actions).toHaveLength(4);
    expect(actions[0]?.y).toBe(actions[1]?.y);
    expect(actions[1]?.y).toBe(actions[2]?.y);
    expect(actions[3]?.right).toBeCloseTo(width === 390 ? 374 : 1064, 0);

    if (width === 390) {
      expect(actions[3]?.y).toBeGreaterThan(actions[0]?.y ?? 0);
    } else {
      expect(actions[3]?.y).toBe(actions[0]?.y);
    }
  }
);
