import { expect, test } from "bun:test";

import { SERVICES } from "@spoolsync/core/core/services";

import { socialCardHtml } from "./template";

test("the social card names every supported service", () => {
  const html = socialCardHtml({ interWoff2: "", spaceGroteskWoff2: "" });
  for (const service of Object.values(SERVICES)) expect(html).toContain(service.name);
});
