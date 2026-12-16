import { Schema } from "effect";

export class DocsMcpWriteError extends Schema.TaggedError<
  DocsMcpWriteError,
  { readonly brand: unique symbol }
>()("DocsMcpWriteError", {
  cause: Schema.Defect(),
  message: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["configuration", "decode", "request", "response"]),
}) {}
