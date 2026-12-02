import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { chromium } from "playwright";

const fontSans =
  '"IBM Plex Sans", sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"';

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

it.layer(NodeServices.layer)((test) => {
  for (const width of [390, 1440]) {
    for (const path of ["features/agents", "getting-started/quickstart"]) {
      test.effect(
        `the built ${path} keeps the live typography, content edges and action wrapping at ${width}px`,
        () =>
          Effect.gen(function* builtDocsLook() {
            const fs = yield* FileSystem.FileSystem;

            const html = yield* fs.readFileString(
              new URL(`../dist/client/${path}/index.html`, import.meta.url)
                .pathname
            );

            const stylesheets = yield* Effect.forEach(
              [...html.matchAll(stylesheetLink)],
              (match) =>
                fs.readFileString(
                  new URL(
                    `../dist/client${match.groups?.href ?? ""}`,
                    import.meta.url
                  ).pathname
                )
            );

            const hasChrome = yield* fs.exists("/usr/bin/google-chrome");

            const browser = yield* Effect.acquireRelease(
              Effect.tryPromise(() =>
                chromium.launch(
                  hasChrome
                    ? {
                        executablePath: "/usr/bin/google-chrome",
                        headless: true,
                      }
                    : { headless: true }
                )
              ),
              (openBrowser) => Effect.promise(() => openBrowser.close())
            );

            const page = yield* Effect.tryPromise(() =>
              browser.newPage({ viewport: { height: 900, width } })
            );

            yield* Effect.tryPromise(() =>
              page.route("**/*", (route) => route.abort())
            );

            const prepared = yield* Effect.tryPromise(() =>
              page.evaluate(
                ({ css, source }) => {
                  const parsed = new DOMParser().parseFromString(
                    source,
                    "text/html"
                  );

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
              )
            );

            yield* Effect.tryPromise(() => page.setContent(prepared));

            for (const [selector, size, lineHeight] of [
              [".docs-main p", "16px", "26px"],
              [".docs-main li", "16px", "26px"],
              ["#docs-sidebar a", "14px", "19.6px"],
              ["#docs-toc a", "13px", "16.25px"],
            ] as const) {
              const typography = yield* Effect.tryPromise(() =>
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
                  })
              );

              expect(typography, selector).toEqual({
                family: fontSans,
                lineHeight,
                size,
                spacing: "normal",
              });
            }

            const paragraph = yield* Effect.tryPromise(() =>
              page
                .locator(".docs-main > p")
                .first()
                .evaluate((element) => {
                  const style = getComputedStyle(element);

                  return { bottom: style.marginBottom, top: style.marginTop };
                })
            );

            expect(paragraph).toEqual({
              bottom: "0px",
              top: path === "features/agents" ? "0px" : "16px",
            });

            const spacing = yield* Effect.tryPromise(() =>
              page
                .locator(".docs-main ol")
                .first()
                .evaluate((element) => {
                  const style = getComputedStyle(element);

                  return {
                    bottom: style.marginBottom,
                    padding: style.paddingInlineStart,
                    top: style.marginTop,
                  };
                })
            );

            expect(spacing).toEqual({
              bottom: "0px",
              padding: path === "features/agents" ? "40px" : "0px",
              top: "16px",
            });

            const geometry = yield* Effect.tryPromise(() =>
              page.locator(".docs-main").evaluate((element) => {
                const rect = element.getBoundingClientRect();

                return { width: rect.width, x: rect.x };
              })
            );

            expect(geometry).toEqual(
              width === 390 ? { width: 358, x: 16 } : { width: 720, x: 344 }
            );

            const headings = yield* Effect.tryPromise(() =>
              page.locator(".docs-main h1").evaluate((element) => {
                const style = getComputedStyle(element);

                return {
                  family: style.fontFamily,
                  lineHeight: style.lineHeight,
                  size: style.fontSize,
                  spacing: style.letterSpacing,
                };
              })
            );

            expect(headings).toEqual({
              family: "Newsreader, serif",
              lineHeight: width === 390 ? "44px" : "54px",
              size: width === 390 ? "40px" : "48px",
              spacing: "-0.96px",
            });

            const code = yield* Effect.tryPromise(() =>
              page
                .locator(".docs-main pre code")
                .first()
                .evaluate((element) => {
                  const style = getComputedStyle(element);

                  return {
                    family: style.fontFamily,
                    lineHeight: style.lineHeight,
                    size: style.fontSize,
                  };
                })
            );

            expect(code).toEqual({
              family: '"IBM Plex Mono", monospace',
              lineHeight: "22.75px",
              size: "13px",
            });

            const fonts = yield* Effect.tryPromise(() =>
              page.evaluate(() =>
                Array.from(document.fonts, (font) => font.family)
              )
            );

            expect(fonts).not.toContain("IBM Plex Sans");
            expect(fonts).not.toContain("Newsreader");

            const actions = yield* Effect.tryPromise(() =>
              page
                .locator("[data-md-url] > :is(button, a)")
                .evaluateAll((elements) =>
                  elements.map((element) => {
                    const rect = element.getBoundingClientRect();

                    return { right: rect.right, x: rect.x, y: rect.y };
                  })
                )
            );

            expect(actions).toHaveLength(4);
            expect(actions[0]?.y).toBe(actions[1]?.y);
            expect(actions[1]?.y).toBe(actions[2]?.y);
            expect(actions[3]?.right).toBeCloseTo(
              width === 390 ? 374 : 1064,
              0
            );

            if (width === 390) {
              expect(actions[3]?.y).toBeGreaterThan(actions[0]?.y ?? 0);
            } else {
              expect(actions[3]?.y).toBe(actions[0]?.y);
            }
          }).pipe(Effect.scoped)
      );
    }
  }
});
