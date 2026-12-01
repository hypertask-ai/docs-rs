import { Option, Schema } from "effect";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import { renderMarkdownHtml } from "./markdown-html.ts";
import { parseContentMarkdown } from "./svx-ast.ts";

const inlineCodePattern =
  /(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`)/gu;

const asideTypes = new Set(["caution", "danger", "note", "tip"]);

export const docsComponentNames: ReadonlySet<string> = new Set([
  "AgentOnly",
  "AgentPointer",
  "Aside",
  "Card",
  "CardGrid",
  "CopyPrompt",
  "Diagram",
  "HumanOnly",
  "LinkCard",
  "Sources",
  "Steps",
  "TabItem",
  "Tabs",
]);

const knownTag = (name: string) => docsComponentNames.has(name);

const maskInlineCode = (line: string) =>
  line.replaceAll(/`+[^`]*`+/gu, (match) => " ".repeat(match.length));

const lineProblems = (line: string, number: number): readonly string[] => {
  const problems: string[] = [];

  for (const match of line.matchAll(/<Aside\b[^>]*\btype="(?<type>[^"]*)"/gu)) {
    if (!asideTypes.has(match.groups?.type ?? "")) {
      problems.push(
        `${number}: <Aside type="${match.groups?.type}"> is not valid; use note, tip, caution or danger`
      );
    }
  }

  for (const match of line.matchAll(/<(?<name>[A-Z]\w*)[\s/>]/gu)) {
    const name = match.groups?.name ?? "";

    if (!knownTag(name)) {
      problems.push(
        `${number}: <${name}> has no reader component; register it or remove it`
      );
    }
  }

  return problems;
};

const placeholderProblems = (line: string, number: number): readonly string[] =>
  [...line.matchAll(/(?<![\\=])\{(?<body>[^{}]*)\}/gu)].flatMap((match) => {
    const body = (match.groups?.body ?? "").trim();

    if (body === "" || body.startsWith("/*")) {
      return [];
    }

    const head = /^[A-Za-z_$][\w$]*/u.exec(body)?.[0];

    const looksLikeCode =
      head !== undefined &&
      !knownTag(head) &&
      /^[A-Za-z_$][\w$ .-]*$/u.test(body);

    return looksLikeCode
      ? [
          `${number}: {${body}} reads as code; write \\{${body}\\} or put it in backticks`,
        ]
      : [];
  });

export const checkDocsContent = (source: string): readonly string[] => {
  const lines = source.split("\n");
  const problems: string[] = [];
  let inFence = false;
  let inFrontmatter = lines[0]?.trim() === "---";

  for (const [index, raw] of lines.entries()) {
    const number = index + 1;

    if (inFrontmatter) {
      if (index > 0 && raw.trim() === "---") {
        inFrontmatter = false;
      }

      continue;
    }

    if (/^\s*(?:```|~~~)/u.test(raw)) {
      inFence = !inFence;

      continue;
    }

    if (inFence) {
      continue;
    }

    if (/^(?:import|export)\s/u.test(raw)) {
      problems.push(
        `${number}: ${raw.split(" ")[0]} belongs to MDX; the reader has no module scope`
      );

      continue;
    }

    const line = maskInlineCode(raw);

    problems.push(
      ...lineProblems(line, number),
      ...placeholderProblems(line, number)
    );
  }

  return problems;
};

const DocsFrontmatter = Schema.Struct({
  description: Schema.optional(Schema.NullOr(Schema.String)),
  title: Schema.optional(Schema.String),
});

const decodeFrontmatter = (source: string): typeof DocsFrontmatter.Type => {
  if (source.trim() === "") {
    return {};
  }

  return Option.getOrElse(
    Schema.decodeUnknownOption(DocsFrontmatter)(parseYaml(source)),
    () => ({})
  );
};

const stripModuleScope = (body: string) =>
  body
    .replaceAll(
      /^[ \t]*import\s+(?:[\s\S]*?\s+from\s+)?["'][^"'\r\n]+["'][^\n]*(?:\n|$)/gmu,
      ""
    )
    .replaceAll(/^export\s[^\n]*(?:\n|$)/gmu, "");

const mapProse = (
  body: string,
  convert: (text: string) => string,
  protectInlineCode = true
) => {
  const chunks: string[] = [];
  let prose = "";
  let fence: string | undefined;

  const flush = () => {
    if (!protectInlineCode) {
      chunks.push(convert(prose));
      prose = "";

      return;
    }

    let cursor = 0;

    for (const code of prose.matchAll(inlineCodePattern)) {
      chunks.push(convert(prose.slice(cursor, code.index)), code[0]);
      cursor = code.index + code[0].length;
    }

    chunks.push(convert(prose.slice(cursor)));
    prose = "";
  };

  for (const line of body.matchAll(/[^\n]*\n|[^\n]+$/gu)) {
    const [value] = line;
    const marker = /^ {0,3}(?<marker>`{3,}|~{3,})/u.exec(value)?.groups?.marker;

    if (fence === undefined && marker !== undefined) {
      flush();
      fence = marker;
    } else if (
      fence !== undefined &&
      marker !== undefined &&
      marker.startsWith(fence.charAt(0)) &&
      marker.length >= fence.length &&
      value.trim() === marker
    ) {
      chunks.push(value);
      fence = undefined;

      continue;
    }

    if (fence === undefined) {
      prose += value;
    } else {
      chunks.push(value);
    }
  }

  flush();

  return chunks.join("");
};

const linkButtons = (body: string) =>
  body.replaceAll(
    /<LinkButton\b[^>]*\bhref="(?<href>[^"]*)"[^>]*>(?<label>[\s\S]*?)<\/LinkButton>/gu,
    (_match, href: string, label: string) => `[${label.trim()}](${href})`
  );

const badges = (body: string) =>
  body.replaceAll(
    /<Badge\b[^>]*\btext="(?<text>[^"]*)"[^>]*\/>/gu,
    (_match, text: string) => text
  );

const htmlAttributes = (body: string) =>
  body.replaceAll(/\bclassName=/gu, "class=");

const openingTagLine = /^<[A-Z]\w*$/u;

const attributeLine = /^[\w-]+="[^"]*"$/u;

const singleLineComponents = (body: string) => {
  const lines = body.split("\n");
  const joined: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const opening = openingTagLine.exec(line.trim());

    if (opening === null) {
      joined.push(line);

      continue;
    }

    let end = index + 1;
    const attributes: string[] = [];
    let attribute = (lines[end] ?? "").trim();

    while (end < lines.length && attributeLine.test(attribute)) {
      attributes.push(attribute);
      end += 1;
      attribute = (lines[end] ?? "").trim();
    }

    if (
      attributes.length === 0 ||
      end >= lines.length ||
      (lines[end] ?? "").trim() !== "/>"
    ) {
      joined.push(line);

      continue;
    }

    joined.push(`${opening[0]} ${attributes.join(" ")} />`);
    index = end;
  }

  return joined.join("\n");
};

const mdxComments = (body: string) =>
  body.replaceAll(/\{\/\*[\s\S]*?\*\/\}/gu, "");

const componentMarkdown = (body: string) =>
  body
    .replaceAll(
      /(?<opening><(?<name>Card|li|dt|dd)\b[^>]*>\n)(?<children>[\s\S]*?)(?<closing><\/\k<name>>)/gu,
      (
        _match,
        opening: string,
        _name: string,
        children: string,
        closing: string
      ) => {
        const lines = children.split("\n");

        const indents = lines
          .filter((line) => line.trim() !== "")
          .map((line) => /^ */u.exec(line)?.[0].length ?? 0);

        const indent = indents.length === 0 ? 0 : Math.min(...indents);

        return `${opening}${lines.map((line) => line.slice(indent)).join("\n")}${closing}`;
      }
    )
    .replaceAll(/\{(?:" "|' ')\}/gu, " ")
    .replaceAll(
      /(?<tag><\/?(?:Aside|Tabs|TabItem|Steps|CardGrid|Card|LinkCard|aside|ul|ol|li|dl|dt|dd)\b[^>]*>)/gu,
      "\n\n$<tag>\n\n"
    );

const nativePhrasing = (body: string) => {
  const inline = [...body.matchAll(inlineCodePattern)];

  return body.replaceAll(
    /(?<opening><(?<name>li|dt|dd)\b[^>]*>)(?<children>[\s\S]*?)(?<closing><\/\k<name>>)/gu,
    (
      _match,
      opening: string,
      _name: string,
      children: string,
      closing: string,
      offset: number
    ) => {
      if (
        inline.some(
          (span) => offset >= span.index && offset < span.index + span[0].length
        )
      ) {
        return _match;
      }

      const root = parseContentMarkdown(children.trim());

      if (
        root.children.length !== 1 ||
        root.children[0]?.type !== "paragraph" ||
        /<[A-Z]/u.test(children)
      ) {
        return `${opening}${children}${closing}`;
      }

      const rendered = renderMarkdownHtml(children.trim(), {
        rawHtmlParagraphs: false,
        smartypants: false,
        sourcePath: "native MDX phrasing",
      })
        .replace(/^<p>/u, "")
        .replace(/<\/p>$/u, "");

      return `${opening}${rendered}${closing}`;
    }
  );
};

const tidy = (body: string) =>
  body.replaceAll(/[ \t]+(?=\n)/gu, "").replaceAll(/\n{3,}/gu, "\n\n");

const frontmatterPattern =
  /^---[ \t]*\r?\n(?<frontmatter>[\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u;

export interface ConvertedDocsPage {
  readonly body: string;
  readonly frontmatter: string;
  readonly problems: readonly string[];
  readonly routePath: string;
}

export const routePathOf = (file: string): string => {
  const relative = file.replace(/^.*?src\/content\/docs\//u, "");
  const withoutExtension = relative.replace(/\.mdx?$/u, "");

  if (withoutExtension === "index") {
    return "/";
  }

  return `/${withoutExtension.replace(/\/index$/u, "")}`;
};

export const convertDocsPage = (
  source: string,
  routePath = "/"
): ConvertedDocsPage => {
  const match = frontmatterPattern.exec(source);
  const frontmatterSource = match?.groups?.frontmatter ?? "";
  let rawBody = match === null ? source : source.slice(match[0].length);

  for (
    let duplicate = frontmatterPattern.exec(rawBody.trimStart());
    duplicate !== null &&
    /^(?:title|description):/mu.test(duplicate.groups?.frontmatter ?? "");
    duplicate = frontmatterPattern.exec(rawBody.trimStart())
  ) {
    rawBody = rawBody.trimStart().slice(duplicate[0].length);
  }

  const parsed = decodeFrontmatter(frontmatterSource);
  const title = parsed.title ?? routePath;

  const frontmatter =
    parsed.description === undefined || parsed.description === null
      ? stringifyYaml({ title })
      : stringifyYaml({ description: parsed.description, title });

  const proseBody = mapProse(rawBody, (prose) =>
    tidy(
      componentMarkdown(
        singleLineComponents(
          mdxComments(
            htmlAttributes(badges(linkButtons(stripModuleScope(prose))))
          )
        )
      )
    )
  ).trim();

  const body = mapProse(proseBody, nativePhrasing, false);

  return {
    body,
    frontmatter,
    problems: checkDocsContent(`---\n${frontmatter}---\n\n${body}`),
    routePath,
  };
};

export const renderConvertedPage = (page: ConvertedDocsPage) =>
  `---\n${page.frontmatter}---\n\n${page.body}\n`;
