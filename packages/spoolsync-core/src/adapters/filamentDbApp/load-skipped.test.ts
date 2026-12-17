import { expect, test } from "bun:test";

import { loadFilamentDbAppCsv } from "./csv";
import { loadFilamentDbAppFile } from "./load";

test("a legacy single-roll filament does not hide spools skipped for lacking an id", () => {
  const loaded = loadFilamentDbAppFile(
    JSON.stringify({
      collections: {
        filaments: [
          { _id: "old", name: "Old", vendor: "Acme", type: "PLA", totalWeight: 900, spools: [] },
          {
            _id: "new",
            name: "New",
            vendor: "Acme",
            type: "PETG",
            spools: [{ _id: "s1", totalWeight: 800 }, { totalWeight: 700 }],
          },
        ],
      },
    }),
  );
  expect(loaded.spools.map((spool) => spool.sourceId)).toEqual(["legacy:old", "s1"]);
  expect(loaded.warnings.some((warning) => warning.includes("1 spool has no id"))).toBe(true);
});

test("the spool CSV rounds a derived remaining weight like the JSON load", () => {
  const loaded = loadFilamentDbAppCsv(
    "spoolId,filament,totalWeight,spoolWeight\ns1,Red,1690.5,1305.8\n",
  );
  expect(loaded.spools[0]?.remainingWeight).toBe(384.7);
});
