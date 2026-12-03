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

it("keeps a space between blocks that touch each other", () => {
  expect(parityPageText("<div>Note</div><div>The</div>")).toBe("Note The");
  expect(
    parityPageText(
      "<aside><div>number</div><div>hypertask</div></aside><div>15</div>"
    )
  ).toBe("number hypertask 15");
  expect(parityPageText("<td>15</td><td>#</td>")).toBe("15 #");
  expect(
    parityPageText(
      '<select id="area-filter"><option>All areas</option><option>AI</option><option>AI Chat</option></select>'
    )
  ).toBe("All areas AI AI Chat");
});

it("adds no space around inline elements", () => {
  expect(parityPageText("<p>a<code>b</code>c</p>")).toBe("abc");
  expect(parityPageText("<p><span>Note</span><strong>The</strong></p>")).toBe(
    "NoteThe"
  );
});

it("keeps the screen reader text of a heading anchor in the page text", () => {
  const text = parityPageText(
    '<div class="sl-heading-wrapper level-h2"><h2 id="search">Search</h2><a class="sl-anchor-link" href="#search"><span class="sr-only" data-pagefind-ignore>Section titled “Search”</span></a></div>'
  );

  expect(text).toBe("Search Section titled “Search”");
});

it("reports a visible word that one side lost", () => {
  const complete = parityPageText(page("<p>Boards, tasks and comments.</p>"));
  const missing = parityPageText(page("<p>Boards and comments.</p>"));

  expect(complete).toBe("Install the CLI Boards, tasks and comments.");
  expect(missing).toBe("Install the CLI Boards and comments.");
  expect(complete).not.toBe(missing);
});
