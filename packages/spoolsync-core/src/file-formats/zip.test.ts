import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";

import { listZipEntries, readZipEntry, writeZip } from "./zip";

/** A one-entry archive claiming its stored bytes are deflated data of `declaredSize` bytes. */
function deflatedArchive(content: Uint8Array, declaredSize: number): Uint8Array {
  const zip = writeZip([{ name: "sheet", data: new Uint8Array(deflateRawSync(content)) }]).slice();
  const view = new DataView(zip.buffer);
  const central = view.getUint32(zip.length - 6, true);
  view.setUint16(8, 8, true);
  view.setUint16(central + 10, 8, true);
  view.setUint32(central + 24, declaredSize, true);
  return zip;
}

describe("ZIP reader hardening", () => {
  test("stops a zip bomb that understates its size", async () => {
    const zip = deflatedArchive(new Uint8Array(80 * 1024 * 1024), 100);
    await expect(readZipEntry(zip, listZipEntries(zip)[0]!)).rejects.toThrow(
      "A file inside this spreadsheet is too large to read.",
    );
  });

  test("refuses an entry that declares more than the limit without inflating it", async () => {
    const zip = deflatedArchive(new Uint8Array(1), 64 * 1024 * 1024 + 1);
    await expect(readZipEntry(zip, listZipEntries(zip)[0]!)).rejects.toThrow(
      "A file inside this spreadsheet is too large to read.",
    );
  });

  test("treats a traversal-looking name as a name and nothing else", async () => {
    const zip = writeZip([{ name: "../../etc/passwd", data: new TextEncoder().encode("x") }]);
    const [entry] = listZipEntries(zip);
    expect(entry!.name).toBe("../../etc/passwd");
    expect(new TextDecoder().decode(await readZipEntry(zip, entry!))).toBe("x");
  });
});
