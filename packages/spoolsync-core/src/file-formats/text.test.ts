import { expect, test } from "bun:test";

import { decodeText } from "./text";

test("decodeText reads UTF-8, UTF-16 with a byte order mark, and Windows-1252", () => {
  expect(decodeText(new TextEncoder().encode("Café \u{1F9F5}"))).toBe("Café \u{1F9F5}");
  expect(decodeText(new TextEncoder().encode("﻿a"))).toBe("a");
  const utf16 = new Uint8Array([0xff, 0xfe, ...[..."Café"].flatMap((c) => [c.charCodeAt(0), 0])]);
  expect(decodeText(utf16)).toBe("﻿Café".slice(1));
  expect(decodeText(new Uint8Array([0xfe, 0xff, 0x00, 0x41]))).toBe("﻿A".slice(1));
  expect(decodeText(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe("Café");
});
