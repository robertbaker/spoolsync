import { describe, expect, test } from "bun:test";

import type { PlannedChange } from "@spoolsync/core/core/compare";
import type { LoadResult } from "@spoolsync/core/core/model";

import { extraDownloadActions, sourceActionNote } from "./apply-source-actions";

const loaded = (source: LoadResult["source"], origin: LoadResult["origin"]): LoadResult => ({
  source,
  origin,
  spools: [],
  warnings: [],
  loadedAt: "2026-12-13T00:00:00Z",
});

const updateChange = { kind: "update" } as unknown as PlannedChange;
const createChange = { kind: "create" } as unknown as PlannedChange;

describe("extraDownloadActions", () => {
  test("returns API fallback download button for API-loaded Spoolman", () => {
    const actions = extraDownloadActions(
      "spoolman",
      loaded("spoolman", "api"),
      [updateChange],
      false,
    );
    expect(actions).toEqual([{ label: "Download Spoolman JSON", disabled: false }]);
  });

  test("disables Bambuddy CSV fallback when only updates are included", () => {
    const actions = extraDownloadActions(
      "bambuddy",
      loaded("bambuddy", "api"),
      [updateChange],
      false,
    );
    expect(actions).toEqual([{ label: "Download Bambuddy CSV", disabled: true }]);

    const withCreate = extraDownloadActions(
      "bambuddy",
      loaded("bambuddy", "api"),
      [createChange],
      false,
    );
    expect(withCreate).toEqual([{ label: "Download Bambuddy CSV", disabled: false }]);
  });

  test("returns alternate format download for threeDfp, filameter, filadex, and filamentdb", () => {
    expect(
      extraDownloadActions("threeDfp", loaded("threeDfp", "file"), [updateChange], false),
    ).toEqual([{ label: "Download CSV", alternateIndex: 0, disabled: false }]);
    expect(
      extraDownloadActions("filamentdb", loaded("filamentdb", "api"), [updateChange], false),
    ).toEqual([
      { label: "Download ZIP", disabled: false },
      { label: "Download JSON", alternateIndex: 0, disabled: false },
    ]);
  });
});

describe("sourceActionNote", () => {
  test("returns guidance notes for file and API targets", () => {
    expect(sourceActionNote("spoolman", loaded("spoolman", "file"))).toContain(
      "Spoolman's API format",
    );
    expect(sourceActionNote("spoolman", loaded("spoolman", "api"))).toBe("");
    expect(sourceActionNote("bambuddy", loaded("bambuddy", "api"))).toContain("AMS auto-sync");
    expect(sourceActionNote("filamentdb", loaded("filamentdb", "file"))).toContain(
      "/api/spools/import",
    );
  });
});
