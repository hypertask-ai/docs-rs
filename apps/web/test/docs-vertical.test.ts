import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import { chromium } from "playwright";

const stylesheetLink =
  /<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(?<href>[^"]+)"[^>]*>/gu;

const VerticalFixture = Schema.Array(
  Schema.Struct({
    headings: Schema.Array(
      Schema.Struct({ text: Schema.String, y: Schema.Number })
    ),
    path: Schema.String,
    width: Schema.Number,
  })
);

it.layer(NodeServices.layer)((test) => {
  for (const width of [390, 1440]) {
    for (const path of ["features/agents", "getting-started/quickstart"]) {
      test.effect(
        `the built ${path} keeps live block dimensions and heading positions at ${width}px`,
        () =>
          Effect.gen(function* builtDocsVertical() {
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

            const assetRoot = new URL(
              "../dist/client/assets/",
              import.meta.url
            );

            const assetNames = yield* fs.readDirectory(assetRoot.pathname);

            const fontFiles = new Map(
              yield* Effect.forEach(
                assetNames.filter((name) => name.endsWith(".woff2")),
                (name) =>
                  fs
                    .readFile(new URL(name, assetRoot).pathname)
                    .pipe(
                      Effect.map((bytes) => [name, Buffer.from(bytes)] as const)
                    )
              )
            );

            yield* Effect.tryPromise(() =>
              page.route("**/*", (route) => {
                const name =
                  new URL(route.request().url()).pathname.split("/").at(-1) ??
                  "";

                const font = fontFiles.get(name);

                return font === undefined
                  ? route.abort()
                  : route.fulfill({ body: font, contentType: "font/woff2" });
              })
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

                  const base = parsed.createElement("base");
                  base.href = "https://docs-built.test/";
                  parsed.head.prepend(base);

                  const style = parsed.createElement("style");
                  style.textContent = css;
                  parsed.head.append(style);

                  return `<!doctype html>${parsed.documentElement.outerHTML}`;
                },
                { css: stylesheets.join("\n"), source: html }
              )
            );

            yield* Effect.tryPromise(() => page.setContent(prepared));

            yield* Effect.tryPromise(() =>
              page.evaluate(() => document.fonts.ready)
            );

            const baseline = yield* Schema.decodeUnknownEffect(
              Schema.fromJsonString(VerticalFixture)
            )(
              yield* fs.readFileString(
                new URL("fixtures/docs-main/vertical.json", import.meta.url)
                  .pathname
              )
            );

            const expected = baseline.find(
              (entry) => entry.path === path && entry.width === width
            );

            const positions = yield* Effect.tryPromise(() =>
              page.locator(".docs-main :is(h2, h3)").evaluateAll((elements) => {
                const origin = elements[0]?.getBoundingClientRect().y ?? 0;

                return elements.map((element) => ({
                  text: element.textContent,
                  y: element.getBoundingClientRect().y - origin,
                }));
              })
            );

            expect(expected).toBeDefined();
            expect(positions).toHaveLength(expected?.headings.length ?? 0);

            for (const [index, heading] of positions.entries()) {
              const target = expected?.headings[index];

              expect(heading.text).toBe(target?.text);
              expect(
                Math.abs(heading.y - (target?.y ?? Infinity)),
                heading.text ?? "heading"
              ).toBeLessThanOrEqual(2);
            }

            const blockGeometry = yield* Effect.tryPromise(() =>
              page
                .locator(".docs-main pre")
                .first()
                .evaluate((element) => {
                  const style = getComputedStyle(element);

                  return {
                    border: style.borderWidth,
                    margin: style.margin,
                    padding: style.padding,
                  };
                })
            );

            expect(blockGeometry).toEqual({
              border: path === "features/agents" ? "0px 1px 1px" : "2px",
              margin: path === "features/agents" ? "0px" : "16px 0px 0px",
              padding: "12px 16px",
            });

            const callout = yield* Effect.tryPromise(() =>
              page
                .locator(".docs-aside:not(.docs-aside--note) .docs-aside-title")
                .first()
                .evaluate((element) => {
                  const style = getComputedStyle(element);

                  const icon = element
                    .querySelector("svg")
                    ?.getBoundingClientRect();

                  return {
                    height: element.getBoundingClientRect().height,
                    icon: icon?.width,
                    weight: style.fontWeight,
                  };
                })
            );

            expect(callout.weight).toBe("600");
            expect(callout.height).toBeCloseTo(23.984375, 2);
            expect(callout.icon).toBeCloseTo(23.984375, 2);

            if (path === "getting-started/quickstart") {
              const table = yield* Effect.tryPromise(() =>
                page
                  .locator(".docs-main table")
                  .first()
                  .evaluate((element) => {
                    const style = getComputedStyle(element);

                    return {
                      collapse: style.borderCollapse,
                      height: element.getBoundingClientRect().height,
                      margin: style.margin,
                    };
                  })
              );

              expect(table).toEqual({
                collapse: "separate",
                height: width === 390 ? 267 : 215,
                margin: "0px",
              });
            }
          }).pipe(Effect.scoped)
      );
    }
  }
});
