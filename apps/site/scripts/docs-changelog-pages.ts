import type { ChangelogEntryValue } from "@hypertask-docs/core/changelog";
import { Array, DateTime } from "effect";

import { escapeHtmlAttribute, escapeHtmlText } from "./document-html.ts";

const formatDate = (date: string, monthOnly = false) =>
  DateTime.formatIntl(
    DateTime.makeUnsafe(`${date}T00:00:00Z`),
    new Intl.DateTimeFormat("en-US", {
      day: monthOnly ? undefined : "numeric",
      month: "long",
      timeZone: "UTC",
      year: "numeric",
    })
  );

const tagsHtml = (tags: readonly string[]) =>
  `<ul class="changelog-tags" aria-label="Areas">${tags.map((tag) => `<li>${escapeHtmlText(tag)}</li>`).join("")}</ul>`;

const tagsAttribute = (tags: readonly string[]) =>
  escapeHtmlAttribute(JSON.stringify(tags));

export const changelogEntryHtml = (
  entry: ChangelogEntryValue,
  bodyHtml: string
) => `<div class="changelog"><article class="changelog-entry">
<a class="changelog-back" href="/changelog/">← Back to all</a>
<div class="changelog-meta"><time datetime="${entry.date}">${formatDate(entry.date)}</time> ${tagsHtml(entry.tags)}</div>
<div class="changelog-body">${bodyHtml}</div>
</article></div>`;

const cardHtml = (
  entry: ChangelogEntryValue
) => `<article class="changelog-card" data-tags="${tagsAttribute(entry.tags)}">
<time datetime="${entry.date}">${formatDate(entry.date)}</time>
<h3><a href="/changelog/${escapeHtmlAttribute(entry.id)}/">${escapeHtmlText(entry.title)}</a></h3>
${tagsHtml(entry.tags)}<p>${escapeHtmlText(entry.summary)}</p>
<a class="changelog-more" href="/changelog/${escapeHtmlAttribute(entry.id)}/" aria-label="Read more: ${escapeHtmlAttribute(entry.title)}">Read more <span aria-hidden="true">→</span></a>
</article>`;

export const changelogIndexHtml = (entries: readonly ChangelogEntryValue[]) => {
  const months = Array.groupBy(entries, (entry) => entry.date.slice(0, 7));
  const areas = [...new Set(entries.flatMap((entry) => entry.tags))].toSorted();

  return `<div class="changelog">
<p class="changelog-intro">New features, improvements, and fixes in Hypertask.</p>
<div class="changelog-toolbar"><div class="changelog-filter"><label for="area-filter">Filter by area</label> <select id="area-filter"> <option value="">All areas</option>${areas.map((area) => `<option value="${escapeHtmlAttribute(area)}">${escapeHtmlText(area)}</option>`).join("")}</select></div><a class="changelog-rss" href="/changelog.xml">Subscribe to RSS <span aria-hidden="true">↗</span></a></div>
<p class="changelog-count" role="status" aria-live="polite" aria-atomic="true">${entries.length} updates</p>
<div class="changelog-months">${Object.entries(months)
    .map(
      ([
        month,
        changes,
      ]) => `<section class="changelog-month" aria-labelledby="month-${month}">
<h2 id="month-${month}">${formatDate(`${month}-01`, true)}</h2>
<div class="changelog-cards">${changes.map(cardHtml).join("")}</div></section>`
    )
    .join("")}</div></div>`;
};
