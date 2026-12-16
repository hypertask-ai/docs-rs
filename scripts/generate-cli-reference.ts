// @effect-diagnostics nodeBuiltinImport:off -- This Node CLI downloads the released CLI, reads its help output, and writes the generated page.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  catalogPaths,
  parseCliCatalog,
  renderCliReference,
  walkHelp,
} from "../packages/core/src/docs-refs-machine.ts";

const OUT = path.join(
  import.meta.dirname,
  "..",
  "apps",
  "site",
  "content",
  "docs",
  "cli",
  "commands.mdx"
);

const LOGIN_NOTE = path.join(
  import.meta.dirname,
  "reference-notes",
  "login.md"
);

const main = (): void => {
  let temp: string | undefined;

  try {
    let bin = process.env.HYPERTASK_CLI_BIN;

    if (bin === undefined || bin.length === 0) {
      temp = mkdtempSync(path.join(tmpdir(), "docs-cli-"));
      execFileSync(
        "gh",
        [
          "release",
          "download",
          "-R",
          "hypertask-ai/cli",
          "-p",
          "hypertask-linux-x86_64",
          "-D",
          temp,
        ],
        { stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 }
      );
      bin = path.join(temp, "hypertask-linux-x86_64");
      chmodSync(bin, 0o700);
    }

    const home = temp ?? mkdtempSync(path.join(tmpdir(), "docs-cli-"));
    temp = home;

    const env = {
      HOME: home,
      NO_COLOR: "1",
      PATH: process.env.PATH,
      XDG_CONFIG_HOME: home,
    };

    const run = (args: readonly string[]): string =>
      execFileSync(path.resolve(bin), args, {
        encoding: "utf-8",
        env,
        maxBuffer: 8 * 1024 * 1024,
        timeout: 15_000,
      });

    const version = run(["--version"]).trim();
    const catalog = parseCliCatalog(run(["capabilities", "--json"]));
    const paths = catalogPaths(catalog);

    if (paths.length === 0) {
      throw new Error("CLI catalog lists no commands");
    }

    const entries = walkHelp((helpPath) => run([...helpPath, "--help"]), paths);
    const loginNote = readFileSync(LOGIN_NOTE, "utf-8");

    writeFileSync(OUT, renderCliReference(entries, version, loginNote));
    process.stdout.write(
      `wrote ${OUT}: ${entries.length - 1} commands (${version})\n`
    );
  } finally {
    if (temp !== undefined) {
      rmSync(temp, { force: true, recursive: true });
    }
  }
};

try {
  main();
} catch {
  process.stderr.write(
    "<3>CLI reference generation failed; check release download and CLI help\n"
  );
  process.exitCode = 1;
}
