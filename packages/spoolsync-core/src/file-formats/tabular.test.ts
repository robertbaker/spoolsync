import { expect, test } from "bun:test";

import { parseTable } from "./tabular";

test("a sep= line ends with CRLF, LF, or a lone CR", () => {
  for (const newline of ["\r\n", "\n", "\r"])
    expect(parseTable(`sep=;${newline}a;b${newline}1;2`).rows).toEqual([{ a: "1", b: "2" }]);
});
