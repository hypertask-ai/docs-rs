import { expect, it } from "@effect/vitest";

import { parityPageText } from "../scripts/docs-parity-text.ts";

const page = (body: string) => `<main>
<p>Install the CLI</p>
${body}
</main>`;

it("leaves an inline script out of the page text", () => {
  const text = parityPageText(
    page(
      `<script>document.addEventListener("click",async r=>{const e=r.target.closest("[data-copy-md]")});</script>
<p>Then sign in with your browser.</p>`
    )
  );

  expect(text).not.toContain("addEventListener");
  expect(text).not.toContain("data-copy-md");
  expect(text).toContain("Install the CLI");
  expect(text).toContain("Then sign in with your browser.");
});

it("leaves style, template and noscript content out of the page text", () => {
  const text = parityPageText(
    page(
      `<style>.docs-main { color: red }</style>
<template><p>Hidden words</p></template>
<noscript><p>Scripts are off</p></noscript>
<p>Visible words.</p>`
    )
  );

  expect(text).toBe("Install the CLI Visible words.");
});

it("reports a visible word that one side lost", () => {
  const complete = parityPageText(page("<p>Boards, tasks and comments.</p>"));
  const missing = parityPageText(page("<p>Boards and comments.</p>"));

  expect(complete).toBe("Install the CLI Boards, tasks and comments.");
  expect(missing).toBe("Install the CLI Boards and comments.");
  expect(complete).not.toBe(missing);
});
