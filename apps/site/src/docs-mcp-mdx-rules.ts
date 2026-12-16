const asideTypes = new Set(["caution", "danger", "note", "tip"]);

const importExportPattern = /^(?:import|export)\s+(?<rest>.*)$/gmu;

const identifierPattern = /[A-Za-z_$][\w$]*/gu;

const importLinePattern = /^(?:import|export)\s/u;

const inlineCodePattern = /`+[^`]*`+/gu;

const asidePattern = /<Aside\b[^>]*\btype="(?<type>[^"]*)"/gu;

const componentPattern = /<(?<name>[A-Z]\w*)[\s/>]/gu;

const placeholderPattern = /(?<![\\=])\{(?<body>[^{}]*)\}/gu;

const placeholderValuePattern = /^[A-Za-z_$][\w$ .-]*$/u;

const headPattern = /^[A-Za-z_$][\w$]*/u;

const shortcodePattern = /\{\{[<%]/u;

const emptyLinkPattern = /\]\(\s*\)/u;

const frontmatterKeyPattern = /^(?<key>[A-Za-z0-9_-]+):(?:\s|$)/u;

const frontmatterPattern = /^---\r?\n/u;

const frontmatterProblem = (line: number) =>
  `${line}: frontmatter is not valid YAML (bad indentation of a mapping entry); quote values that contain a colon`;

const frontmatterLineProblems = (
  lines: readonly string[],
  closingIndex: number
): readonly string[] => {
  const problems: string[] = [];

  for (let index = 1; index < closingIndex; index += 1) {
    const raw = lines[index] ?? "";
    const lineNumber = index + 1;
    const trimmed = raw.trim();

    if (trimmed === "" || trimmed.startsWith("#") || /^\s/u.test(raw)) {
      continue;
    }

    const colonIndex = raw.indexOf(":");

    if (colonIndex === -1) {
      problems.push(frontmatterProblem(lineNumber));
      continue;
    }

    const value = raw.slice(colonIndex + 1).trim();
    const quoted = value.startsWith('"') || value.startsWith("'");

    if (!quoted && /:\s/u.test(value)) {
      problems.push(frontmatterProblem(lineNumber));
    }
  }

  return problems;
};

export const checkMdxFrontmatter = (text: string): readonly string[] => {
  if (!frontmatterPattern.test(text)) {
    return [];
  }

  const lines = text.split(/\r?\n/u);

  const closingIndex = lines.findIndex(
    (line, index) => index > 0 && line.trim() === "---"
  );

  if (closingIndex === -1) {
    return [
      "1: frontmatter is not valid YAML (missing closing ---); quote values that contain a colon",
    ];
  }

  return frontmatterLineProblems(lines, closingIndex);
};

const lineProblems = (
  line: string,
  lineNumber: number,
  known: ReadonlySet<string>
): readonly string[] => {
  const problems: string[] = [];

  for (const match of line.matchAll(asidePattern)) {
    const type = match.groups?.type ?? "";

    if (!asideTypes.has(type)) {
      problems.push(
        `${lineNumber}: <Aside type="${type}"> is not valid; use note, tip, caution or danger`
      );
    }
  }

  for (const match of line.matchAll(componentPattern)) {
    const name = match.groups?.name ?? "";

    if (!known.has(name)) {
      problems.push(`${lineNumber}: <${name}> is used but never imported`);
    }
  }

  if (shortcodePattern.test(line)) {
    problems.push(
      `${lineNumber}: MDX cannot be parsed (unsupported shortcode)`
    );
  }

  if (emptyLinkPattern.test(line)) {
    problems.push(`${lineNumber}: MDX cannot be parsed (empty link target)`);
  }

  for (const match of line.matchAll(placeholderPattern)) {
    const body = (match.groups?.body ?? "").trim();

    if (body === "" || body.startsWith("/*")) {
      continue;
    }

    const head = headPattern.exec(body)?.[0];

    const placeholder =
      placeholderValuePattern.test(body) &&
      !(head !== undefined && known.has(head));

    if (placeholder) {
      problems.push(
        `${lineNumber}: {${body}} is read as code; write \\{${body}\\} or put it in backticks`
      );
    }
  }

  return problems;
};

export const checkMdx = (text: string): readonly string[] => {
  const problems: string[] = [...checkMdxFrontmatter(text)];
  const lines = text.split(/\r?\n/u);
  const known = new Set<string>();

  for (const match of text.matchAll(importExportPattern)) {
    for (const name of (match.groups?.rest ?? "").match(identifierPattern) ??
      []) {
      known.add(name);
    }
  }

  let inFence = false;
  let inFrontmatter = lines[0]?.trim() === "---";

  for (const [index, raw] of lines.entries()) {
    const lineNumber = index + 1;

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

    if (inFence || importLinePattern.test(raw)) {
      continue;
    }

    const line = raw.replaceAll(inlineCodePattern, (match) =>
      " ".repeat(match.length)
    );

    problems.push(...lineProblems(line, lineNumber, known));
  }

  return problems;
};

const frontmatterKeys = (text: string): readonly string[] => {
  const lines = text.split(/\r?\n/u);

  if (lines[0]?.trim() !== "---") {
    return [];
  }

  const closingIndex = lines.findIndex(
    (line, index) => index > 0 && line.trim() === "---"
  );

  if (closingIndex === -1) {
    return [];
  }

  const keys: string[] = [];

  for (let index = 1; index < closingIndex; index += 1) {
    const match = frontmatterKeyPattern.exec(lines[index] ?? "");
    const key = match?.groups?.key;

    if (key !== undefined) {
      keys.push(key);
    }
  }

  return keys;
};

export const validateMdxPage = (text: string): readonly string[] => {
  const requiredProblems: string[] = [];

  if (frontmatterPattern.test(text)) {
    const keys = frontmatterKeys(text);

    if (!keys.includes("title")) {
      requiredProblems.push(
        "1: frontmatter is missing title; add title and description"
      );
    }

    if (!keys.includes("description")) {
      requiredProblems.push(
        "1: frontmatter is missing description; add title and description"
      );
    }
  } else {
    requiredProblems.push(
      "1: frontmatter is required; start the page with --- and include title and description"
    );
  }

  return [...requiredProblems, ...checkMdx(text)];
};
