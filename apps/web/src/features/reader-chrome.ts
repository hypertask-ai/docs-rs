import type { HtmlBuilder } from "foldkit/html";

import { newsRouter } from "./site-route.js";

export const readerNewsCallout = <Message>(
  title: string,
  h: HtmlBuilder<Message>
) =>
  h.aside(
    [h.Class("news-callout"), h.AriaLabel("New on /news")],
    [h.span([], ["New on /news:"]), " ", h.a([h.Href(newsRouter())], [title])]
  );
