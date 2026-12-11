import type { LoadResult } from "@spoolsync/core/core/model";
import { loadInventoryFile } from "@spoolsync/core/workflow";

import type { ChartFormat } from "./insights-charts";

/** Plain grams and a dollar sign, so test expectations do not depend on display settings. */
export const testFormat: ChartFormat = {
  unit: "g",
  weight: (grams) => `${Math.round(grams)} g`,
  weightValue: (grams) => String(Math.round(grams)),
  money: (amount) => `$${amount.toFixed(2)}`,
};

interface TestFilament {
  id: string;
  type?: string;
  brand?: string;
  colorName?: string;
  weightTotal?: number;
  weightRemaining?: number;
  price?: number;
}

/** A synthetic Spoolio file inventory. */
export async function spoolioInventory(
  filaments: TestFilament[],
  loadedAt = "2026-01-02T10:00:00.000Z",
): Promise<LoadResult> {
  const result = await loadInventoryFile(
    "spoolio",
    JSON.stringify({
      version: 1,
      filaments: filaments.map((item) => ({ diameter: 1.75, ...item })),
    }),
  );
  return { ...result, loadedAt, origin: "file" };
}
