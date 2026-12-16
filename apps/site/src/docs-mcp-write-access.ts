import { Context, Effect, Layer } from "effect";

import type { DocsMcpWritePolicy } from "./docs-mcp-writer.js";

export class DocsMcpWriteAccess extends Context.Service<
  DocsMcpWriteAccess,
  DocsMcpWritePolicy
>()("@hypertask-docs/site/DocsMcpWriteAccess") {
  static readonly allowAll = Layer.succeed(
    DocsMcpWriteAccess,
    DocsMcpWriteAccess.of({
      authorize: () => Effect.succeed(true),
    })
  );

  static readonly denyAll = Layer.succeed(
    DocsMcpWriteAccess,
    DocsMcpWriteAccess.of({
      authorize: () => Effect.succeed(false),
    })
  );
}
