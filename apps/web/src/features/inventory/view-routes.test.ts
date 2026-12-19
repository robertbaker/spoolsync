import { expect, test } from "bun:test";

import { EMPTY_VIEW, encodeViewParam } from "./saved-views";
import {
  inventoryHash,
  inventoryShareUrl,
  sharedViewFromHash,
  supportedInsight,
} from "./view-routes";

const settings = {
  ...EMPTY_VIEW,
  search: "blue",
  lowOnly: true,
  insight: "missing-vendor",
};

test("a share link opens the inventory route with the encoded view", () => {
  const link = inventoryShareUrl("https://app.example.test/?x=1#/load", settings);
  expect(link).toBe(`https://app.example.test/#/inventory?view=${encodeViewParam(settings)}`);
  const shared = sharedViewFromHash(new URL(link).hash);
  expect(shared).toEqual({ kind: "view", settings, hash: "#/inventory" });
});

test("the view parameter is removed while other parameters stay", () => {
  expect(sharedViewFromHash("#/share?view=%%%")).toEqual({ kind: "none" });
  expect(sharedViewFromHash("#/inventory?issue=missing-weight")).toEqual({
    kind: "none",
  });
  expect(sharedViewFromHash("#/inventory?issue=missing-weight&view=%%%")).toEqual({
    kind: "damaged",
    hash: "#/inventory?issue=missing-weight",
  });
});

test("only health checks carry over as the screen's narrowing filter", () => {
  expect(supportedInsight(settings)).toBe("missing-vendor");
  expect(supportedInsight({ ...settings, insight: "duplicates" })).toBeUndefined();
  expect(inventoryHash(undefined)).toBe("#/inventory");
  expect(inventoryHash("missing-weight")).toBe("#/inventory?issue=missing-weight");
});
