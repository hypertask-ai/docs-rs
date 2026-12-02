import { Option, Schema } from "effect";

const CardTags = Schema.fromJsonString(Schema.Array(Schema.String));

const cardTags = (card: HTMLElement): readonly string[] =>
  Option.getOrElse(
    Schema.decodeUnknownOption(CardTags)(card.dataset.tags ?? ""),
    () => []
  );

export const changelogCardVisible = (
  tags: readonly string[],
  area: string
): boolean => area === "" || tags.includes(area);

export const changelogCountLabel = (count: number, area: string): string =>
  `${count} ${count === 1 ? "update" : "updates"}${area === "" ? "" : ` in ${area}`}`;

export const bindChangelogFilter = (): void => {
  const select = document.querySelector<HTMLSelectElement>("#area-filter");
  const count = document.querySelector(".changelog-count");

  if (select === null || count === null) {
    return;
  }

  select.addEventListener("change", () => {
    const area = select.value;
    let shown = 0;

    for (const card of document.querySelectorAll<HTMLElement>(
      ".changelog-card"
    )) {
      card.hidden = !changelogCardVisible(cardTags(card), area);

      if (!card.hidden) {
        shown += 1;
      }
    }

    for (const month of document.querySelectorAll<HTMLElement>(
      ".changelog-month"
    )) {
      month.hidden =
        month.querySelector(".changelog-card:not([hidden])") === null;
    }

    count.textContent = changelogCountLabel(shown, area);
  });
};
