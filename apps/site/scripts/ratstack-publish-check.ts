import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  Array,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
} from "effect";
import type { PlatformError } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import * as Layer from "effect/Layer";
import { DomUtils, ElementType, parseDocument } from "htmlparser2";

import {
  docsPublishHost,
  docsPublishZoneName,
  docsSitemapPath,
} from "../../web/src/docs-addresses.ts";
import { normalizeSiteBasePath } from "../../web/src/site-base-path.ts";

const docsOrigin = "https://docs.hypertask.ai";

const builtSiteDirectory = "apps/web/dist/client";

const auditedExtensions = [".css", ".html", ".js"] as const;

const noindexHeader = "x-robots-tag";

export class RatstackPublishCheckError extends Schema.TaggedError<
  RatstackPublishCheckError,
  { readonly brand: unique symbol }
>()("RatstackPublishCheckError", { reason: Schema.String }) {
  override get message() {
    return this.reason;
  }
}

const OldSiteRecord = Schema.Struct({
  status: Schema.Finite,
  title: Schema.String,
});

const decodeOldSiteRecord = Schema.decodeUnknownEffect(
  Schema.fromJsonString(OldSiteRecord)
);

const siteBasePath = () => normalizeSiteBasePath(process.env.SITE_BASE_PATH);

export const builtHomePageFile = (basePath: string): string =>
  [builtSiteDirectory, normalizeSiteBasePath(basePath).slice(1), "index.html"]
    .filter((part) => part !== "")
    .join("/");

const titleOf = (html: string): string =>
  /<title>(?<title>[^<]*)<\/title>/u.exec(html)?.groups?.title ?? "";

const robotsMetaOf = (html: string): string =>
  DomUtils.getElementsByTagName("meta", parseDocument(html).children)
    .flatMap((meta) =>
      meta.attribs.name?.toLowerCase() === "robots"
        ? [meta.attribs.content ?? ""]
        : []
    )
    .join(",");

const addressPath = (address: string): string =>
  address.split(/[?#]/u)[0] ?? "";

const hiddenHtmlTags = new Set(["script", "style", "template", "noscript"]);

const cloudflareObfuscatedEmailAttribute = "data-cfemail";

type HtmlChildren = ReturnType<typeof parseDocument>["children"];

const textIn = (nodes: HtmlChildren): string =>
  nodes
    .map((node) => {
      if (node.type === ElementType.Text) {
        return node.data;
      }

      if (
        node.type !== ElementType.Tag ||
        hiddenHtmlTags.has(node.name) ||
        node.attribs[cloudflareObfuscatedEmailAttribute] !== undefined
      ) {
        return "";
      }

      return textIn(node.children);
    })
    .join(" ");

const wordsIn = (html: string, mainOnly = false): readonly string[] => {
  const document = parseDocument(html);

  const nodes = mainOnly
    ? DomUtils.getElementsByTagName("main", document.children).flatMap(
        (main) => main.children
      )
    : document.children;

  const text = textIn(nodes).toLowerCase();

  return [
    ...new Set(
      text
        .split(/[^a-z0-9']+/u)
        .map((word) => word.replaceAll(/^'+|'+$/gu, ""))
        .filter((word) => word.length >= 4)
    ),
  ];
};

interface HomePageWords {
  readonly missing: readonly string[];
  readonly total: number;
}

export const homePageWords = (
  oldHtml: string,
  newHtml: string,
  mainOnly = false
): HomePageWords => {
  const oldWords = wordsIn(oldHtml, mainOnly);
  const newWords = new Set(wordsIn(newHtml, mainOnly));

  return {
    missing: oldWords.filter((word) => !newWords.has(word)),
    total: oldWords.length,
  };
};

const requireHomePageWords = Effect.fn(
  "ratstackPublishCheck.requireHomePageWords"
)(function* requireHomePageWords(address: string, comparison: HomePageWords) {
  if (comparison.missing.length > 0) {
    return yield* new RatstackPublishCheckError({
      reason: `${address} is missing ${comparison.missing.length} of the ${comparison.total} distinct words on ${docsOrigin}/, and this project publishes a home page at that address only when it carries every one of them. Missing: ${comparison.missing.slice(0, 12).join(", ")}. Fix: land the slices that copy the old pages and publish again; nothing is deployed at that address until they do.`,
    });
  }

  return yield* Console.log(
    `${address} carries all ${comparison.total} distinct words on ${docsOrigin}/`
  );
});

const addressAttributes = new Set([
  "action",
  "cite",
  "data",
  "formaction",
  "href",
  "manifest",
  "poster",
  "src",
  "srcset",
]);

const isSameSiteAddress = (address: string): boolean => address.startsWith("/");

const srcsetAddresses = (value: string): readonly string[] =>
  value.split(",").flatMap((candidate) => {
    const address = candidate.trim().split(/\s+/u)[0] ?? "";

    return isSameSiteAddress(address) ? [address] : [];
  });

const urlAddresses = (text: string): readonly string[] =>
  [...text.matchAll(/url\((?<value>[^)]*)\)/gu)].flatMap((match) => {
    const address = (match.groups?.value ?? "")
      .trim()
      .replaceAll(/^["']|["']$/gu, "");

    return isSameSiteAddress(address) ? [address] : [];
  });

const attributeAddresses = (name: string, value: string): readonly string[] => {
  if (name === "srcset") {
    return srcsetAddresses(value);
  }

  return [value].filter(isSameSiteAddress);
};

const htmlAddresses = (html: string): readonly string[] => {
  const addresses: string[] = [];

  const walk = (nodes: HtmlChildren): void => {
    for (const node of nodes) {
      if (!("attribs" in node)) {
        continue;
      }

      for (const [name, value] of Object.entries(node.attribs)) {
        if (name === "style") {
          addresses.push(...urlAddresses(value));
        }

        if (addressAttributes.has(name)) {
          addresses.push(...attributeAddresses(name, value));
        }
      }

      walk(node.children);
    }
  };

  walk(parseDocument(html).children);

  return addresses;
};

const sameSiteAddresses = (file: string, text: string): readonly string[] =>
  file.endsWith(".html") ? htmlAddresses(text) : urlAddresses(text);

const escapesSiteBasePath = (basePath: string, address: string): boolean => {
  const path = addressPath(address);

  return (
    path !== "" &&
    !path.startsWith("//") &&
    path !== basePath &&
    !path.startsWith(`${basePath}/`)
  );
};

export interface BuiltFile {
  readonly file: string;
  readonly text: string;
}

export const basePathEscapeFindings = (
  basePath: string,
  files: readonly BuiltFile[]
): readonly string[] =>
  [
    ...new Set(
      files.flatMap(({ file, text }) => {
        if (basePath === "") {
          const findings = text.includes("/ratstack/")
            ? [`${file} contains /ratstack/`]
            : [];

          if (file.endsWith(".html")) {
            const document = parseDocument(text);

            for (const link of DomUtils.getElementsByTagName(
              "link",
              document.children
            )) {
              const href = link.attribs.href ?? "";

              if (
                link.attribs.rel === "canonical" &&
                URL.canParse(href) &&
                /(?:^|\.)ratstack\.sh$/u.test(new URL(href).hostname)
              ) {
                findings.push(`${file} points at canonical ${href}`);
              }
            }
          }

          return findings;
        }

        return sameSiteAddresses(file, text)
          .filter((address) => escapesSiteBasePath(basePath, address))
          .map((address) => `${file} points at ${address}`);
      })
    ),
  ].toSorted();

export const requireBasePathAddresses = Effect.fn(
  "ratstackPublishCheck.requireBasePathAddresses"
)(function* requireBasePathAddresses(
  basePath: string,
  files: readonly BuiltFile[]
) {
  const escapes = basePathEscapeFindings(basePath, files);

  if (escapes.length > 0) {
    return yield* new RatstackPublishCheckError({
      reason:
        basePath === ""
          ? `The live build contains preview paths or Rat Stack canonical URLs:\n${escapes.join("\n")}\nThese addresses would send readers away from the live docs. Fix: build with SITE_BASE_PATH empty and use docs.hypertask.ai for canonical URLs.`
          : `Base path check for ${basePath} found these files and addresses outside it:\n${escapes.join("\n")}\nFix: write each address through addSiteBasePath in apps/web/src/site-base-path.ts so the page, stylesheet or script stays under ${basePath}.`,
    });
  }

  return yield* Console.log(
    basePath === ""
      ? `Live address audit passed: ${files.length} built files have no preview paths or Rat Stack canonical URLs`
      : `Base path audit passed: ${files.length} built files keep every same-site address under ${basePath}`
  );
});

const builtFiles = Effect.fn("ratstackPublishCheck.builtFiles")(
  function* builtFiles(
    root: string,
    directory: string
  ): Effect.fn.Return<
    readonly string[],
    PlatformError.PlatformError,
    FileSystem.FileSystem
  > {
    const fs = yield* FileSystem.FileSystem;
    const entries = yield* fs.readDirectory(`${root}/${directory}`);
    const files: string[] = [];

    for (const entry of entries.toSorted()) {
      const file = `${directory}/${entry}`;
      const stat = yield* fs.stat(`${root}/${file}`);

      if (stat.type === "Directory") {
        files.push(...(yield* builtFiles(root, file)));
      } else if (
        auditedExtensions.some((extension) => file.endsWith(extension))
      ) {
        files.push(file);
      }
    }

    return files;
  }
);

const get = Effect.fn("ratstackPublishCheck.get")(function* getAddress(
  url: string
) {
  const response = yield* HttpClient.get(url).pipe(
    Effect.mapError(
      (cause) =>
        new RatstackPublishCheckError({
          reason: `Could not reach ${url}. Fix: check the address and the network, then run the check again. Cause: ${cause.message}`,
        })
    )
  );

  const body = yield* response.text.pipe(
    Effect.mapError(
      () =>
        new RatstackPublishCheckError({
          reason: `${url} answered but its body could not be read. Fix: check the address and the network, then run the check again.`,
        })
    )
  );

  return { body, headers: response.headers, status: response.status };
});

const recordOldSite = Effect.fn("ratstackPublishCheck.record")(
  function* recordOldSite(file: string) {
    const fs = yield* FileSystem.FileSystem;
    const old = yield* get(`${docsOrigin}/`);
    const record = { status: old.status, title: titleOf(old.body) };

    yield* fs.writeFileString(file, `${JSON.stringify(record)}\n`);

    yield* Console.log(
      `Recorded the old site before the deploy: ${docsOrigin}/ answers ${record.status} with title '${record.title}'`
    );

    return record;
  }
);

const contentTypeOf = (
  headers: Readonly<Record<string, string | undefined>>
): string => (headers["content-type"] ?? "").toLowerCase();

const isHtmlResponse = (
  headers: Readonly<Record<string, string | undefined>>
): boolean => contentTypeOf(headers).startsWith("text/html");

export const expectPage = (
  url: string,
  response: {
    readonly body: string;
    readonly headers: Readonly<Record<string, string | undefined>>;
    readonly status: number;
  },
  expectedRobots: "index" | "noindex" = "noindex"
) =>
  Effect.gen(function* expectPageResponse() {
    const robots = response.headers[noindexHeader] ?? "";

    if (response.status !== 200) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} answers ${response.status}, not 200. Fix: read the deploy log in this workflow run and the Worker's own response, then publish again.`,
      });
    }

    if (
      expectedRobots === "index" &&
      robots.toLowerCase().includes("noindex")
    ) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} answers with X-Robots-Tag: noindex, hiding the live docs from search. Fix: rebuild with SITE_BASE_PATH empty and publish again.`,
      });
    }

    if (expectedRobots === "noindex" && !robots.includes("noindex")) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} answers without X-Robots-Tag: noindex, so the preview could compete with the live docs site in search. Fix: set SITE_BASE_PATH when building the site, which owns both the header and the page robots meta tag.`,
      });
    }

    if (!isHtmlResponse(response.headers)) {
      return response;
    }

    const meta = robotsMetaOf(response.body);

    if (expectedRobots === "index" && meta.toLowerCase().includes("noindex")) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} answers HTML with a noindex robots meta tag, hiding the live docs from search. Fix: rebuild with SITE_BASE_PATH empty and publish again.`,
      });
    }

    if (expectedRobots === "noindex" && !meta.includes("noindex")) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} answers HTML without a robots meta tag with noindex. Fix: set SITE_BASE_PATH when building the site, which owns both the page robots meta tag and the header.`,
      });
    }

    return response;
  });

export const sitemapPageAddresses = (
  basePath: string,
  xml: string
): readonly string[] => {
  const document = parseDocument(xml, { xmlMode: true });

  return [
    ...new Set(
      DomUtils.getElementsByTagName("loc", document.children).flatMap(
        (node) => {
          const address = DomUtils.textContent(node).trim();

          if (!URL.canParse(address)) {
            return [];
          }

          const url = new URL(address);

          return url.origin === docsOrigin &&
            url.pathname.startsWith(`${basePath}/`)
            ? [url.pathname]
            : [];
        }
      )
    ),
  ].toSorted();
};

export const sitemapSampleAddresses = (
  basePath: string,
  xml: string
): readonly string[] => {
  const addresses = sitemapPageAddresses(basePath, xml);

  const sections = Array.groupBy(
    addresses,
    (address) => address.slice(basePath.length + 1).split("/")[0] ?? ""
  );

  const entries = addresses.filter(
    (address) =>
      address.startsWith(`${basePath}/changelog/`) &&
      address !== `${basePath}/changelog/`
  );

  return [
    ...new Set([
      ...Object.values(sections).flatMap((section) => section.slice(0, 1)),
      ...[
        entries.at(0),
        entries.at(Math.floor(entries.length / 2)),
        entries.at(-1),
      ].filter((address) => address !== undefined),
    ]),
  ];
};

export const requireBuiltSitemapPages = Effect.fn(
  "ratstackPublishCheck.requireBuiltSitemapPages"
)(function* requireBuiltSitemapPages(
  basePath: string,
  xml: string,
  files: readonly BuiltFile[]
) {
  const addresses = sitemapPageAddresses(basePath, xml);

  const htmlFiles = new Map(
    files.map((file) => [
      file.file.replace(`${builtSiteDirectory}/`, ""),
      file.text,
    ])
  );

  const missing = addresses.filter((address) => {
    const html = htmlFiles.get(`${address.replace(/^\//u, "")}index.html`);

    return (
      html === undefined ||
      titleOf(html) === "" ||
      titleOf(html).startsWith("404 |")
    );
  });

  if (addresses.length === 0 || missing.length > 0) {
    return yield* new RatstackPublishCheckError({
      reason: `The sitemap lists ${addresses.length} pages but ${missing.length} have no built HTML page: ${missing.join(", ")}. Missing pages would answer 404 after upload. Fix: include every sitemap page in the content manifest and reader prerender inputs before publishing.`,
    });
  }

  return yield* Console.log(
    `Every sitemap address has built HTML: ${addresses.length} pages`
  );
});

export const verifySitemapPages = Effect.fn(
  "ratstackPublishCheck.verifySitemapPages"
)(function* verifySitemapPages(basePath: string, xml: string) {
  const addresses = sitemapSampleAddresses(basePath, xml);

  if (addresses.length < 3) {
    return yield* new RatstackPublishCheckError({
      reason: `The sitemap supplies only ${addresses.length} sample pages. Assets cannot prove that documentation pages work. Fix: publish a sitemap with the documentation pages under ${basePath}.`,
    });
  }

  for (const address of addresses) {
    const url = `${docsOrigin}${address}`;
    const response = yield* get(url);

    yield* expectPage(url, response, basePath === "" ? "index" : "noindex");

    if (basePath === "") {
      const title = titleOf(response.body);

      const canonical = DomUtils.getElementsByTagName(
        "link",
        parseDocument(response.body).children
      ).find((link) => link.attribs.rel === "canonical")?.attribs.href;

      if (
        !isHtmlResponse(response.headers) ||
        title === "" ||
        title.startsWith("404 |") ||
        canonical !== url ||
        wordsIn(response.body, true).length === 0
      ) {
        return yield* new RatstackPublishCheckError({
          reason: `${url} does not serve a documentation page with its own canonical URL. A 200 response alone could be a soft 404. Fix: include this sitemap page in the reader assets with its title, content and canonical URL.`,
        });
      }

      yield* Console.log(`${url} answers 200 HTML without noindex`);

      continue;
    }

    const live = yield* get(`${docsOrigin}${address.slice(basePath.length)}`);
    const title = titleOf(response.body);

    if (
      !isHtmlResponse(response.headers) ||
      live.status !== 200 ||
      title === "" ||
      title !== titleOf(live.body)
    ) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} does not serve the live page title '${titleOf(live.body)}' as HTML (preview title '${title}', live status ${live.status}). Fix: rebuild this sitemap page from its live source and include it in the Worker assets.`,
      });
    }

    const previewDocument = parseDocument(response.body);
    const liveDocument = parseDocument(live.body);

    const canonical = DomUtils.getElementsByTagName(
      "link",
      previewDocument.children
    ).find((link) => link.attribs.rel === "canonical")?.attribs.href;

    const liveCanonical = DomUtils.getElementsByTagName(
      "link",
      liveDocument.children
    ).find((link) => link.attribs.rel === "canonical")?.attribs.href;

    const comparison = homePageWords(live.body, response.body, true);

    if (
      canonical !== `${docsOrigin}${address.slice(basePath.length)}` ||
      canonical !== liveCanonical ||
      comparison.total === 0 ||
      comparison.missing.length > 0
    ) {
      return yield* new RatstackPublishCheckError({
        reason: `${url} differs from the live page: canonical '${canonical ?? "missing"}', ${comparison.missing.length} missing content words (${comparison.missing.slice(0, 12).join(", ")}). Fix: preserve the live canonical and page content in the reader output.`,
      });
    }

    yield* Console.log(
      `${url} answers 200 HTML with the live title '${title}', canonical and content words`
    );
  }

  return addresses.length;
});

const auditBuiltSite = Effect.gen(function* auditBuiltSite() {
  const basePath = siteBasePath();

  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.resolve(import.meta.dirname, "../../..");
  const files = yield* builtFiles(root, builtSiteDirectory);
  const built: BuiltFile[] = [];

  for (const file of files) {
    built.push({ file, text: yield* fs.readFileString(`${root}/${file}`) });
  }

  yield* requireBasePathAddresses(basePath, built);
  yield* requireBuiltSitemapPages(
    basePath,
    yield* fs.readFileString(`${root}/${builtSiteDirectory}${docsSitemapPath}`),
    built
  );

  return files.length;
});

const builtHomePage = Effect.fn("ratstackPublishCheck.builtHomePage")(
  function* builtHomePage(basePath: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* fs.readFileString(
      path.resolve(import.meta.dirname, "../../..", builtHomePageFile(basePath))
    );
  }
);

const verifyDeployedSite = Effect.fn("ratstackPublishCheck.verify")(
  function* verifyDeployedSite(file: string) {
    const basePath = siteBasePath();

    const home = `${docsOrigin}${basePath}/`;
    const homeResponse = yield* get(home);

    const builtHome = yield* builtHomePage(basePath);

    const expectedTitle = titleOf(builtHome);

    yield* expectPage(
      home,
      homeResponse,
      basePath === "" ? "index" : "noindex"
    );

    const homeTitle = titleOf(homeResponse.body);

    if (expectedTitle === "" || homeTitle !== expectedTitle) {
      return yield* new RatstackPublishCheckError({
        reason: `${home} has title '${homeTitle}', but the built page it should serve has title '${expectedTitle}'. Fix: publish again and read the deploy log for the asset upload.`,
      });
    }

    yield* Console.log(`${home} answers 200 with title '${homeTitle}'`);

    if (basePath !== "") {
      const fs = yield* FileSystem.FileSystem;
      const old = yield* get(`${docsOrigin}/`);
      const recorded = yield* decodeOldSiteRecord(
        yield* fs.readFileString(file)
      );
      const oldTitle = titleOf(old.body);

      if (old.status !== recorded.status || oldTitle !== recorded.title) {
        return yield* new RatstackPublishCheckError({
          reason: `${docsOrigin}/ changed during this publish: it answered ${recorded.status} with title '${recorded.title}' before the deploy and ${old.status} with title '${oldTitle}' after it. Fix: the old site must stay untouched; check the route pattern on the new Worker and roll back anything that reached the old project.`,
        });
      }

      yield* Console.log(
        `The old site still answers ${old.status} with title '${oldTitle}'`
      );

      yield* requireHomePageWords(
        home,
        homePageWords(old.body, homeResponse.body)
      );
    } else {
      const path = yield* Path.Path;
      const root = path.resolve(import.meta.dirname, "../../..");
      const files = yield* builtFiles(root, builtSiteDirectory);

      for (const asset of files) {
        if (asset.endsWith(".html")) {
          continue;
        }

        const url = `${docsOrigin}${asset.slice(builtSiteDirectory.length)}`;
        const response = yield* get(url);

        yield* expectPage(url, response, "index");
      }
    }

    const sitemapUrl = `${docsOrigin}${basePath}${docsSitemapPath}`;
    const sitemap = yield* get(sitemapUrl);

    yield* expectPage(
      sitemapUrl,
      sitemap,
      basePath === "" ? "index" : "noindex"
    );

    const count = yield* verifySitemapPages(basePath, sitemap.body);

    yield* Console.log(
      basePath === ""
        ? `Smoke check passed: live docs, built assets and ${count} sitemap pages answer 200 without noindex`
        : `Smoke check passed: the old site is unchanged and ${1 + count} addresses under ${basePath} answer 200 with noindex`
    );

    return count;
  }
);

const dnsCnameRecordType = 5;

const dnsJsonAddress = (host: string): string =>
  `https://cloudflare-dns.com/dns-query?name=${host}&type=${dnsCnameRecordType}`;

const DnsAnswerRecord = Schema.Struct({
  data: Schema.String,
  type: Schema.Finite,
});

const DnsAnswer = Schema.Struct({
  Answer: Schema.optionalKey(Schema.Array(DnsAnswerRecord)),
});

const decodeDnsAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(DnsAnswer)
);

export const cnameInDnsAnswer = (body: string): string | undefined => {
  const decoded = decodeDnsAnswer(body);

  return Option.isSome(decoded)
    ? decoded.value.Answer?.find((record) => record.type === dnsCnameRecordType)
        ?.data
    : undefined;
};

export interface PublishRouteHost {
  readonly host: string;
  readonly zoneName: string;
}

const publishRouteHost: PublishRouteHost = {
  host: docsPublishHost,
  zoneName: docsPublishZoneName,
};

export const publishRouteBypassReason = (
  target: PublishRouteHost,
  cname?: string
): string | undefined =>
  cname === undefined
    ? undefined
    : `${target.host} answers a DNS-only CNAME to ${cname}, so a request for ${target.host} never enters the ${target.zoneName} zone and the Worker route on it cannot match. The route deploys and the address still answers from the old Pages project. Fix: in the ${target.zoneName} zone, set the ${target.host} record to proxied, so Cloudflare processes the request and the route matches. No change in this repository makes that address answer before the record is proxied.`;

const requireRouteCanMatch = Effect.fn(
  "ratstackPublishCheck.requireRouteCanMatch"
)(function* requireRouteCanMatch() {
  const answer = yield* get(dnsJsonAddress(publishRouteHost.host));

  const reason = publishRouteBypassReason(
    publishRouteHost,
    cnameInDnsAnswer(answer.body)
  );

  if (reason !== undefined) {
    return yield* new RatstackPublishCheckError({ reason });
  }

  return yield* Console.log(
    `${publishRouteHost.host} answers no DNS-only CNAME, so the ${publishRouteHost.zoneName} zone serves it and the Worker route on it can match`
  );
});

const gateBuiltHome = Effect.fn("ratstackPublishCheck.gate")(
  function* gateBuiltHome() {
    yield* requireRouteCanMatch();

    const basePath = siteBasePath();

    const builtHome = yield* builtHomePage(basePath);

    const old = yield* get(`${docsOrigin}/`);

    return yield* requireHomePageWords(
      `${basePath}/ in the built site`,
      homePageWords(old.body, builtHome)
    );
  }
);

const program = Effect.gen(function* ratstackPublishCheck() {
  const [mode = "", file = ""] = process.argv.slice(2);

  if (mode === "audit") {
    return yield* auditBuiltSite;
  }

  if (mode === "gate") {
    return yield* gateBuiltHome();
  }

  if (mode === "record") {
    return yield* recordOldSite(file);
  }

  if (mode === "verify") {
    return yield* verifyDeployedSite(file);
  }

  return yield* new RatstackPublishCheckError({
    reason: `Unknown mode '${mode}'. Fix: pass audit, gate, record <file> or verify <file>.`,
  });
}).pipe(
  Effect.provide(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer))
);

if (import.meta.main) {
  NodeRuntime.runMain(program);
}
