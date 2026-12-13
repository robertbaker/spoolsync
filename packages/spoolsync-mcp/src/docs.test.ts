import { describe, expect, test } from "bun:test";

import { DOCUMENTS, readDocument, searchDocuments } from "./docs";

describe("mcp docs", () => {
  test("reads every allowlisted document including webAppParity", async () => {
    for (const id of Object.keys(DOCUMENTS)) {
      const doc = await readDocument(id);
      expect(doc.title.length).toBeGreaterThan(0);
      expect(doc.text.length).toBeGreaterThan(0);
    }
    const parity = await readDocument("webAppParity");
    expect(parity.text).toContain("apps/web");
  });

  test("rejects unknown document ids", async () => {
    await expect(readDocument("nonexistent")).rejects.toThrow("Unknown SpoolSync document");
  });

  test("searches across allowlisted documents", async () => {
    const result = await searchDocuments("Svelte", 5);
    expect(result).toContain("Svelte");
  });
});
