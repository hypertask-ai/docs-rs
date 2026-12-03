// @effect-diagnostics nodeBuiltinImport:off -- These tests join the built home page to the checkout the way the publish step does.
import path from "node:path";

import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import * as Arbitrary from "effect/Arbitrary";
import { HttpClient, HttpClientResponse } from "effect/http";

import {
  basePathEscapeFindings,
  builtHomePageFile,
  cnameInDnsAnswer,
  expectPage,
  homePageWords,
  publishRouteBypassReason,
  RatstackPublishCheckError,
  requireBasePathAddresses,
  requireBuiltSitemapPages,
  sitemapSampleAddresses,
  verifySitemapPages,
} from "../scripts/ratstack-publish-check.ts";

const basePath = "/ratstack";

const repositoryRoot = path.resolve(import.meta.dirname, "../../..");

const builtClient = path.resolve(repositoryRoot, "apps/web/dist/client");

it("reads the built home page from inside the built client folder", () => {
  const file = path.resolve(repositoryRoot, builtHomePageFile(basePath));

  expect(file).toBe(`${builtClient}/ratstack/index.html`);
  expect(file.startsWith(`${builtClient}/`)).toBe(true);
});

it("keeps the built home page under the checkout root", () => {
  expect(builtHomePageFile(basePath).startsWith("/")).toBe(false);
  expect(builtHomePageFile("")).toBe("apps/web/dist/client/index.html");
});

it.effect(
  "names every built file and address that sits outside the base path",
  () =>
    Effect.gen(function* refusedBuild() {
      const error = yield* Effect.flip(
        requireBasePathAddresses(basePath, [
          {
            file: "ratstack/index.html",
            text: '<a href="/getting-started/">Getting started</a>',
          },
          {
            file: "ratstack/assets/entry.css",
            text: ".hero { background-image: url(/screenshots/board-view.png) }",
          },
        ])
      );

      expect(error).toBeInstanceOf(RatstackPublishCheckError);
      expect(error.message).toContain(
        "ratstack/index.html points at /getting-started/"
      );
      expect(error.message).toContain(
        "ratstack/assets/entry.css points at /screenshots/board-view.png"
      );
      expect(error.message).toContain(basePath);
      expect(error.message).toContain("addSiteBasePath");
    })
);

it.effect(
  "passes a build whose addresses and stylesheet sources stay under the base path",
  () =>
    Effect.gen(function* acceptedBuild() {
      const addresses = yield* requireBasePathAddresses(basePath, [
        {
          file: "ratstack/index.html",
          text: '<link rel="icon" href="/ratstack/favicon.svg"><script src="https://cdn.usefathom.com/script.js" defer></script><a href="/ratstack/lore/">lore</a><a href="#contents">contents</a><a href="https://app.hypertask.ai">app</a><img srcset="/ratstack/og/home.png 1x, /ratstack/og/home-2x.png 2x" style="background-image: url(\'/ratstack/screenshots/board-view.png\')">',
        },
        {
          file: "ratstack/assets/entry.css",
          text: 'main[data-path="/lore/lauren-tan-skills"] ul { list-style: disc }',
        },
      ]);

      expect(addresses).toBeUndefined();
    })
);

it("reads an address only where the build writes an address", () => {
  expect(
    basePathEscapeFindings(basePath, [
      {
        file: "ratstack/getting-started/introduction/index.html",
        text: '<main data-path="/getting-started/introduction"><p>url(/screenshots/inbox.png) is not an address</p></main>',
      },
      {
        file: "ratstack/assets/entry.css",
        text: 'main[data-path="/lore/lauren-tan-skills"] ul { list-style: "🥔 " }',
      },
    ])
  ).toStrictEqual([]);
});

it("checks every candidate in one srcset and every element that loads an address", () => {
  expect(
    basePathEscapeFindings(basePath, [
      {
        file: "ratstack/index.html",
        text: '<img srcset="/ratstack/og/home.png 1x, /og/home-2x.png 2x"><script type="module" src="/assets/entry.js"></script>',
      },
    ])
  ).toStrictEqual([
    "ratstack/index.html points at /assets/entry.js",
    "ratstack/index.html points at /og/home-2x.png",
  ]);
});

it("names a repeated address once per file", () => {
  expect(
    basePathEscapeFindings(basePath, [
      {
        file: "ratstack/index.html",
        text: '<a href="/log">log</a><a href="/log">log</a>',
      },
    ])
  ).toStrictEqual(["ratstack/index.html points at /log"]);
});

it.effect("rejects preview paths and template canonicals in a live build", () =>
  Effect.gen(function* refusedLiveBuild() {
    const error = yield* Effect.flip(
      requireBasePathAddresses("", [
        {
          file: "index.html",
          text: '<link rel="canonical" href="https://ratstack.sh/"><a href="/ratstack/getting-started/">Start</a>',
        },
        {
          file: "assets/entry.js",
          text: 'fetch("/ratstack/rpc")',
        },
        {
          file: "assets/entry.css",
          text: "main { background: url(/ratstack/screenshots/board.png) }",
        },
      ])
    );

    expect(error.message).toContain("index.html contains /ratstack/");
    expect(error.message).toContain("canonical https://ratstack.sh/");
    expect(error.message).toContain("assets/entry.js contains /ratstack/");
    expect(error.message).toContain("assets/entry.css contains /ratstack/");
  })
);

it.effect(
  "accepts root addresses and ordinary external links in a live build",
  () =>
    requireBasePathAddresses("", [
      {
        file: "index.html",
        text: '<link rel="canonical" href="https://docs.hypertask.ai/"><a href="/getting-started/">Start</a><a href="https://ratstack.sh/">Rat Stack</a><script src="/assets/entry.js"></script>',
      },
      {
        file: "assets/entry.css",
        text: "main { background: url(/screenshots/board.png) }",
      },
    ])
);

it("reads the CNAME that keeps the publish hostname out of its zone", () => {
  expect(
    cnameInDnsAnswer(
      '{"Status":0,"Question":[{"name":"docs.hypertask.ai","type":5}],"Answer":[{"name":"docs.hypertask.ai","type":5,"TTL":300,"data":"hypertask-docs.pages.dev."}]}'
    )
  ).toBe("hypertask-docs.pages.dev.");

  expect(
    cnameInDnsAnswer(
      '{"Status":0,"Authority":[{"name":"hypertask.ai","type":6,"TTL":1800,"data":"magnolia.ns.cloudflare.com. dns.cloudflare.com. 2420474418 10000 2400 604800 1800"}]}'
    )
  ).toBeUndefined();
});

it("refuses to publish where the Worker route cannot reach the zone", () => {
  const refused = publishRouteBypassReason(
    { host: "docs.hypertask.ai", zoneName: "hypertask.ai" },
    "hypertask-docs.pages.dev."
  );

  expect(refused).toContain("DNS-only CNAME to hypertask-docs.pages.dev.");
  expect(refused).toContain("docs.hypertask.ai");
  expect(refused).toContain("proxied");
});

it("publishes where the zone serves the hostname", () => {
  expect(
    publishRouteBypassReason({
      host: "docs.hypertask.ai",
      zoneName: "hypertask.ai",
    })
  ).toBeUndefined();
});

it.effect("accepts a sitemap that carries noindex in its header", () =>
  Effect.gen(function* acceptedSitemap() {
    const url = "https://docs.hypertask.ai/ratstack/sitemap-index.xml";

    const response = yield* expectPage(url, {
      body: '<?xml version="1.0" encoding="UTF-8"?><sitemapindex><sitemap><loc>https://docs.hypertask.ai/ratstack/sitemap-0.xml</loc></sitemap></sitemapindex>',
      headers: {
        "content-type": "application/xml",
        "x-robots-tag": "noindex, nofollow",
      },
      status: 200,
    });

    expect(response.status).toBe(200);
  })
);

it.effect("refuses an HTML page that carries no robots meta tag", () =>
  Effect.gen(function* refusedHtml() {
    const url = "https://docs.hypertask.ai/ratstack/getting-started/";

    const error = yield* Effect.flip(
      expectPage(url, {
        body: "<html><head><title>Getting started</title></head></html>",
        headers: {
          "content-type": "text/html; charset=utf-8",
          "x-robots-tag": "noindex, nofollow",
        },
        status: 200,
      })
    );

    expect(error).toBeInstanceOf(RatstackPublishCheckError);
    expect(error.message).toContain("robots meta tag");
    expect(error.message).toContain(url);
  })
);

it.effect("refuses a page whose header carries no noindex", () =>
  Effect.gen(function* refusedHeader() {
    const url = "https://docs.hypertask.ai/ratstack/getting-started/";

    const error = yield* Effect.flip(
      expectPage(url, {
        body: '<html><head><meta name="robots" content="noindex"></head></html>',
        headers: { "content-type": "text/html; charset=utf-8" },
        status: 200,
      })
    );

    expect(error).toBeInstanceOf(RatstackPublishCheckError);
    expect(error.message).toContain("X-Robots-Tag");
  })
);

it.effect("accepts live HTML and assets without noindex", () =>
  Effect.gen(function* indexableLiveResponses() {
    for (const contentType of ["text/html", "text/css", "text/javascript"]) {
      const response = yield* expectPage(
        "https://docs.hypertask.ai/",
        {
          body: "<title>Hypertask Docs</title>",
          headers: { "content-type": contentType },
          status: 200,
        },
        "index"
      );

      expect(response.status).toBe(200);
    }
  })
);

it.effect("rejects noindex in either the live header or robots meta tag", () =>
  Effect.gen(function* refusedLiveNoindex() {
    for (const source of ["header", "meta"]) {
      const error = yield* Effect.flip(
        expectPage(
          "https://docs.hypertask.ai/",
          {
            body:
              source === "meta"
                ? "<meta content='NOINDEX, nofollow' name='robots'>"
                : "<title>Hypertask Docs</title>",
            headers: {
              "content-type": "text/html",
              "x-robots-tag": source === "header" ? "NOINDEX, nofollow" : "",
            },
            status: 200,
          },
          "index"
        )
      );

      expect(error.message).toContain(
        source === "header" ? "X-Robots-Tag" : "robots meta tag"
      );
    }
  })
);

const pageSitemap = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://docs.hypertask.ai/ratstack/cli/commands/</loc></url>
<url><loc>https://docs.hypertask.ai/ratstack/features/agents/</loc></url>
<url><loc>https://docs.hypertask.ai/ratstack/changelog/example/</loc></url>
</urlset>`;

it("samples documentation and changelog pages rather than head assets", () => {
  const sample = sitemapSampleAddresses(basePath, pageSitemap);

  expect(sample).toContain("/ratstack/cli/commands/");
  expect(sample).toContain("/ratstack/features/agents/");
  expect(sample).toContain("/ratstack/changelog/example/");
  expect(sample.some((address) => /\.(?:xml|png|css)$/u.test(address))).toBe(
    false
  );
});

it.effect("refuses a sitemap whose nested pages were never prerendered", () =>
  Effect.gen(function* missingBuiltPages() {
    const error = yield* Effect.flip(
      requireBuiltSitemapPages(basePath, pageSitemap, [
        {
          file: "apps/web/dist/client/ratstack/index.html",
          text: "<title>Hypertask documentation | Hypertask Docs</title>",
        },
      ])
    );

    expect(error.message).toContain("/ratstack/cli/commands/");
    expect(error.message).toContain("/ratstack/features/agents/");
    expect(error.message).toContain("/ratstack/changelog/example/");
  })
);

it.effect("accepts nested built pages at the exact sitemap addresses", () =>
  requireBuiltSitemapPages(basePath, pageSitemap, [
    {
      file: "apps/web/dist/client/ratstack/cli/commands/index.html",
      text: "<title>CLI Commands | Hypertask Docs</title>",
    },
    {
      file: "apps/web/dist/client/ratstack/features/agents/index.html",
      text: "<title>AI Agents | Hypertask Docs</title>",
    },
    {
      file: "apps/web/dist/client/ratstack/changelog/example/index.html",
      text: "<title>Example | Hypertask Docs</title>",
    },
  ])
);

it.effect(
  "fails the deployed smoke check when the home and assets work but sitemap pages answer 404",
  () =>
    Effect.gen(function* missingDeployedPages() {
      const calls: string[] = [];

      const client = HttpClient.make((request) => {
        calls.push(request.url);

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("<title>404 | Hypertask Docs</title>", {
              headers: {
                "content-type": "text/html",
                "x-robots-tag": "noindex",
              },
              status: 404,
            })
          )
        );
      });

      const error = yield* Effect.flip(
        verifySitemapPages(basePath, pageSitemap).pipe(
          Effect.provideService(HttpClient.HttpClient, client)
        )
      );

      expect(error.message).toContain("answers 404, not 200");
      expect(calls[0]).toBe(
        "https://docs.hypertask.ai/ratstack/changelog/example/"
      );
    })
);

it.effect(
  "rejects a soft 404 even when the page answers 200 HTML with noindex",
  () =>
    Effect.gen(function* wrongDeployedPage() {
      const client = HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              `<title>${request.url.includes("/ratstack/") ? "404" : "Example"} | Hypertask Docs</title><meta name="robots" content="noindex">`,
              {
                headers: {
                  "content-type": "text/html",
                  "x-robots-tag": "noindex",
                },
              }
            )
          )
        )
      );

      const error = yield* Effect.flip(
        verifySitemapPages(basePath, pageSitemap).pipe(
          Effect.provideService(HttpClient.HttpClient, client)
        )
      );

      expect(error.message).toContain("does not serve the live page title");
    })
);

it.effect("requests preview and live HTML for each sampled sitemap page", () =>
  Effect.gen(function* servedSitemapPages() {
    const calls: string[] = [];

    const client = HttpClient.make((request) => {
      calls.push(request.url);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            `<title>Example | Hypertask Docs</title><meta name="robots" content="noindex"><link rel="canonical" href="${request.url.replace("/ratstack", "")}"><main>Documentation content</main>`,
            {
              headers: {
                "content-type": "text/html",
                "x-robots-tag": "noindex",
              },
            }
          )
        )
      );
    });

    const count = yield* verifySitemapPages(basePath, pageSitemap).pipe(
      Effect.provideService(HttpClient.HttpClient, client)
    );

    expect(count).toBe(3);
    expect(calls).toContain("https://docs.hypertask.ai/ratstack/cli/commands/");
    expect(calls).toContain("https://docs.hypertask.ai/cli/commands/");
    expect(calls).toContain(
      "https://docs.hypertask.ai/ratstack/features/agents/"
    );
    expect(calls).toContain("https://docs.hypertask.ai/features/agents/");
  })
);

it.effect("verifies live sitemap pages without fetching the old site", () =>
  Effect.gen(function* servedLiveSitemapPages() {
    const calls: string[] = [];
    const xml = pageSitemap.replaceAll("/ratstack", "");

    const client = HttpClient.make((request) => {
      calls.push(request.url);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            `<title>Example | Hypertask Docs</title><link rel="canonical" href="${request.url}"><main>Documentation content</main>`,
            { headers: { "content-type": "text/html" } }
          )
        )
      );
    });

    yield* requireBuiltSitemapPages("", xml, [
      {
        file: "apps/web/dist/client/cli/commands/index.html",
        text: "<title>CLI Commands | Hypertask Docs</title>",
      },
      {
        file: "apps/web/dist/client/features/agents/index.html",
        text: "<title>AI Agents | Hypertask Docs</title>",
      },
      {
        file: "apps/web/dist/client/changelog/example/index.html",
        text: "<title>Example | Hypertask Docs</title>",
      },
    ]);

    const count = yield* verifySitemapPages("", xml).pipe(
      Effect.provideService(HttpClient.HttpClient, client)
    );

    expect(count).toBe(3);
    expect(calls.toSorted()).toEqual([
      "https://docs.hypertask.ai/changelog/example/",
      "https://docs.hypertask.ai/cli/commands/",
      "https://docs.hypertask.ai/features/agents/",
    ]);
  })
);

it.effect("rejects a soft 404 in the live sitemap", () =>
  Effect.gen(function* missingLiveSitemapPage() {
    const client = HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            `<title>404 | Hypertask Docs</title><link rel="canonical" href="${request.url}"><main>Page not found</main>`,
            { headers: { "content-type": "text/html" } }
          )
        )
      )
    );

    const error = yield* Effect.flip(
      verifySitemapPages("", pageSitemap.replaceAll("/ratstack", "")).pipe(
        Effect.provideService(HttpClient.HttpClient, client)
      )
    );

    expect(error.message).toContain("soft 404");
  })
);

it("reads a Cloudflare-protected email as no page content", () => {
  const live = `<main><p>The account <a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="cbaaa2e6adaeaeafa9aaa8a08ba8b9a4a7aaa9e5a4b9ac">[email&#160;protected]</a> is live and properly configured in production.</p></main>`;
  const preview = `<main><p>The account <a href="mailto:ai-feedback@crolab.org">ai-feedback@crolab.org</a> is live and properly configured in production.</p></main>`;

  expect(homePageWords(live, preview, true).missing).toEqual([]);
});

it.prop(
  "compares quoted code words independently of syntax-highlighting spans",
  {
    quote: Arbitrary.schema(Schema.Literals(["'", "''", '"'])),
    word: Arbitrary.schema(
      Schema.Literals([
        "Deciding",
        "started",
        "https",
        "Failed",
        "urgent",
        "normal",
        "Standard",
        "Updated",
        "High",
        "Stopping",
        "tick",
        "Content",
        "Type",
        "application",
      ])
    ),
  },
  ({ quote, word }) => {
    const live = `<main><pre><code><span>${quote}</span><span>${word}</span><span>${quote}</span></code></pre></main>`;
    const preview = `<main><pre><code>${quote}${word}${quote}</code></pre></main>`;

    expect(homePageWords(live, preview, true)).toEqual({
      missing: [],
      total: 1,
    });
    expect(homePageWords(preview, live, true)).toEqual({
      missing: [],
      total: 1,
    });
    expect(homePageWords(live, "<main></main>", true).missing).toEqual([
      word.toLowerCase(),
    ]);
  }
);

it("preserves internal apostrophes and ignores quoted short words", () => {
  const live =
    "<main><code>don't</code> <code>agent's</code> <code>go</code></main>";

  const preview = "<main><code>'don't' 'agent's' 'go' ''''</code></main>";

  expect(homePageWords(live, preview, true)).toEqual({
    missing: [],
    total: 2,
  });
  expect(homePageWords(preview, live, true)).toEqual({
    missing: [],
    total: 2,
  });
  expect(
    homePageWords(live, "<main><code>dont agents</code></main>", true).missing
  ).toEqual(["don't", "agent's"]);
});
