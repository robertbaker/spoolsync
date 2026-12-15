import { expect, test } from "bun:test";

import { NATIVE_CROSS_ID, SOURCE_IDS } from "../../core/model";
import { linkedSummary } from "./spool-detail";

test("names every linked service except the spool's own, in registry order", () => {
  expect(linkedSummary({ source: "spoolman", crossIds: { spoolmanId: 4 } })).toBe("—");
  expect(
    linkedSummary({
      source: "spoolman",
      crossIds: {
        spoolmanId: 4,
        tigertagUid: "0A1B2C3D4E5F6A7B8C",
        threeDfpId: "abcdefghijk",
        spoolstockShortId: "LONGSHORTID",
        printstudioId: "ps-1234567890",
      },
    }),
  ).toBe("Spoolstock LONGSHORTID, TigerTag 0A1B2C3D4E5F6A, 3DFP abcdefgh, PrintStudio ps-12345");
});

test("shows every other service in the registry", () => {
  const crossIds = Object.fromEntries(
    SOURCE_IDS.map((source) => {
      const field = NATIVE_CROSS_ID[source];
      return [field, field === "spoolmanId" || field === "bambuddyId" ? 7 : "id"];
    }),
  );
  const parts = linkedSummary({ source: "spoolman", crossIds }).split(", ");
  expect(parts).toHaveLength(SOURCE_IDS.length - 1);
  expect(parts).toContain("PrintStudio id");
  expect(parts).toContain("Bambuddy #7");
});
