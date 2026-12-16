import { checkAgentToken } from "../packages/core/src/docs-refs-machine.ts";

const problem = checkAgentToken(
  process.env.HYPERTASK_MCP_TOKEN,
  process.env.EXPECTED_AGENT_ID
);

if (problem.length > 0) {
  process.stderr.write(`agent login check failed: ${problem}\n`);
  process.exit(1);
}

process.stdout.write("agent login check passed\n");
