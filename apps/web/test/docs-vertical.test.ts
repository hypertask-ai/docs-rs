// @effect-diagnostics nodeBuiltinImport:off asyncFunction:off -- This test reads the built site from disk and serves it to a real Chromium page, so Node built-ins and Playwright are the right tools at that boundary.
import { existsSync, readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";

import { Schema } from "effect";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

const VerticalFixture = Schema.Array(
  Schema.Struct({
    headings: Schema.Array(
      Schema.Struct({ text: Schema.String, y: Schema.Finite })
    ),
    path: Schema.String,
    width: Schema.Finite,
  })
);

const widths = [390, 1440] as const;

const paths = ["features/agents", "getting-started/quickstart"] as const;

const baseline = Schema.decodeSync(Schema.fromJsonString(VerticalFixture))(
  readFileSync(
    new URL("fixtures/docs-main/vertical.json", import.meta.url),
    "utf-8"
  )
);

const prepared = new Map<string, string>();

let browser: Browser;

let page: Page;

beforeAll(async () => {
  browser = await chromium.launch(
    existsSync("/usr/bin/google-chrome")
      ? { executablePath: "/usr/bin/google-chrome", headless: true }
      : { headless: true }
  );

  const fixturePage = await browser.newPage();

  const assetRoot = new URL("../dist/client/assets/", import.meta.url);

  const assetNames = await readdir(assetRoot.pathname);

  const fontFiles = new Map(
    await Promise.all(
      assetNames
        .filter((name) => name.endsWith(".woff2"))
        .map(async (name) => {
          const bytes = await readFile(new URL(name, assetRoot).pathname);

          return [name, bytes] as const;
        })
    )
  );

  await Promise.all(
    paths.map(async (path) => {
      const html = await readFile(
        new URL(`../dist/client/${path}/index.html`, import.meta.url).pathname,
        "utf-8"
      );

      const stylesheets = await Promise.all(
        [...html.matchAll(stylesheetLink)].map(async (match) => {
          const css = await readFile(
            new URL(
              `../dist/client${match.groups?.href ?? ""}`,
              import.meta.url
            ).pathname,
            "utf-8"
          );

          return css;
        })
      );

      const document = await fixturePage.evaluate(
        ({ css, markup }) => {
          const parsed = new DOMParser().parseFromString(markup, "text/html");

          for (const script of parsed.querySelectorAll("script")) {
            script.remove();
          }

          for (const link of parsed.querySelectorAll(
            'link[rel="stylesheet"]'
          )) {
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
        { css: stylesheets.join("\n"), markup: html }
      );

      prepared.set(path, document);
    })
  );

  await fixturePage.close();

  page = await browser.newPage();

  await page.route("**/*", (route) => {
    const name =
      new URL(route.request().url()).pathname.split("/").at(-1) ?? "";

    const font = fontFiles.get(name);

    return font === undefined
      ? route.abort()
      : route.fulfill({ body: font, contentType: "font/woff2" });
  });
}, 30_000);

afterAll(async () => {
  await page.close();
  await browser.close();
});

it.each(widths.flatMap((width) => paths.map((path) => [path, width] as const)))(
  "the built %s keeps live block dimensions and heading positions at %ipx",
  async (path, width) => {
    await page.setViewportSize({ height: 900, width });

    await page.setContent(prepared.get(path) ?? "");

    await page.evaluate(() => document.fonts.ready);

    const expected = baseline.find(
      (entry) => entry.path === path && entry.width === width
    );

    expect(expected, `${path} at ${width}px`).toBeDefined();

    const positions = await page
      .locator(".docs-main :is(h2, h3)")
      .evaluateAll((elements) => {
        const origin = elements[0]?.getBoundingClientRect().y ?? 0;

        return elements.map((element) => ({
          text: element.textContent,
          y: element.getBoundingClientRect().y - origin,
        }));
      });

    expect(positions, `${path} at ${width}px`).toHaveLength(
      expected?.headings.length ?? 0
    );

    for (const [index, heading] of positions.entries()) {
      const target = expected?.headings[index];

      expect(heading.text, `${path} at ${width}px`).toBe(target?.text);
      expect(
        Math.abs(heading.y - (target?.y ?? Number.POSITIVE_INFINITY)),
        heading.text ?? "heading"
      ).toBeLessThanOrEqual(2);
    }

    const blockGeometry = await page
      .locator(".docs-main pre")
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);

        return {
          border: style.borderWidth,
          margin: style.margin,
          padding: style.padding,
        };
      });

    expect(blockGeometry, `${path} at ${width}px`).toEqual({
      border: path === "features/agents" ? "0px 1px 1px" : "2px",
      margin: path === "features/agents" ? "0px" : "16px 0px 0px",
      padding: "12px 16px",
    });

    const callout = await page
      .locator(".docs-aside:not(.docs-aside--note) .docs-aside-title")
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element);

        const icon = element.querySelector("svg")?.getBoundingClientRect();

        return {
          height: element.getBoundingClientRect().height,
          icon: icon?.width,
          weight: style.fontWeight,
        };
      });

    expect(callout.weight, `${path} at ${width}px`).toBe("600");
    expect(callout.height, `${path} at ${width}px`).toBeCloseTo(23.984375, 2);
    expect(callout.icon, `${path} at ${width}px`).toBeCloseTo(23.984375, 2);

    if (path === "getting-started/quickstart") {
      const table = await page
        .locator(".docs-main table")
        .first()
        .evaluate((element) => {
          const style = getComputedStyle(element);

          return {
            collapse: style.borderCollapse,
            height: element.getBoundingClientRect().height,
            margin: style.margin,
          };
        });

      expect(table, `${path} at ${width}px`).toEqual({
        collapse: "separate",
        height: width === 390 ? 267 : 215,
        margin: "0px",
      });
    }
  }
);
