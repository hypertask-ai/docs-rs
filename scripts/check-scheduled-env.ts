// @effect-diagnostics nodeBuiltinImport:off -- This Node CLI reads the workflow files directly from disk.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { scheduledEnvProblems } from "../packages/core/src/docs-refs-machine.ts";
import type { WorkflowSource } from "../packages/core/src/docs-refs-machine.ts";

const directory = path.resolve(import.meta.dirname, "../.github/workflows");

const workflows: readonly WorkflowSource[] = readdirSync(directory)
  .toSorted((left, right) => left.localeCompare(right, "en"))
  .flatMap((name) =>
    /\.ya?ml$/u.test(name)
      ? [{ content: readFileSync(path.join(directory, name), "utf-8"), name }]
      : []
  );

const problems = scheduledEnvProblems(workflows);

for (const problem of problems) {
  process.stderr.write(`${problem}\n`);
}

if (problems.length > 0) {
  process.exit(1);
}

process.stdout.write(
  "scheduled-jobs environment is used only by the scheduled workflow\n"
);
