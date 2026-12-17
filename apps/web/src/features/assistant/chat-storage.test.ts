import { expect, test } from "bun:test";

import { parseStoredChat, trimTranscript } from "./chat-storage";

test("a stored chat keeps valid entries and messages and declines pending approvals", () => {
  const { entries, transcript } = parseStoredChat(
    JSON.stringify({
      entries: [
        { id: "1", kind: "user", text: "hi" },
        { id: "2", kind: "confirm", callId: "c", text: "ok?", effect: "write", status: "pending" },
      ],
      transcript: [{ role: "user", content: "hi" }],
    }),
  );
  expect(entries.map((entry) => entry.kind)).toEqual(["user", "confirm"]);
  expect(entries[1]).toMatchObject({ status: "declined" });
  expect(transcript).toEqual([{ role: "user", content: "hi" }]);
});

test("a stored chat of the wrong shape is ignored", () => {
  expect(parseStoredChat("not json")).toEqual({ entries: [], transcript: [] });
  expect(parseStoredChat("[1]")).toEqual({ entries: [], transcript: [] });
  expect(parseStoredChat('{"entries":"x","transcript":5}')).toEqual({
    entries: [],
    transcript: [],
  });
  const { entries, transcript } = parseStoredChat(
    JSON.stringify({
      entries: [
        null,
        { id: 1, kind: "user", text: "x" },
        { id: "a", kind: "assistant", text: "x" },
        { id: "b", kind: "table", table: { title: "t", columns: [1], rows: [] } },
        { id: "c", kind: "visual", visual: { kind: "bars", title: "t", bars: [{}] } },
        { id: "d", kind: "mystery" },
        { id: "e", kind: "error", text: "boom" },
      ],
      transcript: [{ role: "system", content: "x" }, { role: "user" }, "x"],
    }),
  );
  expect(entries).toEqual([{ id: "e", kind: "error", text: "boom" }]);
  expect(transcript).toEqual([]);
});

test("saved assistant markup is redrawn from the text, never restored as stored", () => {
  const { entries } = parseStoredChat(
    JSON.stringify({
      entries: [
        {
          id: "a",
          kind: "assistant",
          text: "**PLA** <script>alert(1)</script>",
          html: "<img src=x onerror=alert(1)>",
        },
      ],
      transcript: [],
    }),
  );
  const html = (entries[0] as { html: string }).html;
  expect(html).not.toContain("onerror");
  expect(html).not.toContain("<script>");
  expect(html).toContain("<strong>PLA</strong>");
});

test("a trimmed transcript never starts on a tool result or an unanswered tool call", () => {
  const user = (content: string) => ({ role: "user" as const, content });
  const tool = { role: "tool" as const, content: "r", toolCallId: "c" };
  const reply = { role: "assistant" as const, content: "ok" };
  expect(trimTranscript([user("a"), reply, tool, reply, user("b"), reply], 4)).toEqual([
    user("b"),
    reply,
  ]);
  expect(trimTranscript([tool, reply], 5)).toEqual([]);
  expect(trimTranscript([user("a"), reply], 5)).toEqual([user("a"), reply]);
});
