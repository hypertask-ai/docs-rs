import {
  docsPublishHost,
  docsPublishZoneName,
} from "../../web/src/docs-addresses.js";
import { normalizeSiteBasePath } from "../../web/src/site-base-path.js";

export const docsHost = docsPublishHost;

export const docsZoneName = docsPublishZoneName;

export interface DocsRatstackRoute {
  readonly basePath: string;
  readonly pattern: string;
  readonly zoneName: string;
}

export const docsRatstackRoute = (siteBasePath: string): DocsRatstackRoute => {
  const basePath = normalizeSiteBasePath(siteBasePath);

  if (basePath === "") {
    return {
      basePath: "",
      pattern: `${docsHost}/*`,
      zoneName: docsZoneName,
    };
  }

  return {
    basePath,
    pattern: `${docsHost}${basePath}*`,
    zoneName: docsZoneName,
  };
};
