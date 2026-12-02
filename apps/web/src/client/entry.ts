import { Runtime } from "foldkit";

import { installOverlay } from "#devtools-overlay";

import { view } from "../features/reader-subviews-client.js";
import { bindChangelogFilter } from "./changelog-filter.js";
import { bindDocsContents } from "./docs-toc.js";
import { DocumentQueries } from "./docs/queries.js";
import { bindHelpChat } from "./help-chat.js";
import { browserInit } from "./reader/browser-init.js";
import { Message } from "./reader/message.js";
import { Model, ReaderFlags } from "./reader/model.js";
import { subscriptions } from "./reader/subscriptions.js";
import { bindThemePicker } from "./reader/theme.js";
import { update } from "./reader/update.js";

import "../../../site/src/rat.css";
import "./reader.css";
import "../docs.css";

const application = Runtime.makeApplication({
  Flags: ReaderFlags,
  Model,
  container: document.querySelector("#root"),
  devTools: import.meta.env.DEV ? { Message } : false,
  init: browserInit,
  resources: DocumentQueries.layer,
  subscriptions,
  update,
  view,
});

installOverlay();

bindHelpChat();

bindDocsContents();

bindChangelogFilter();

bindThemePicker();

Runtime.hydrate(application);
