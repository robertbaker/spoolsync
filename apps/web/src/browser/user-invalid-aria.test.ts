import { describe, expect, it } from "bun:test";

import { syncUserInvalidAria } from "./user-invalid-aria";

describe("syncUserInvalidAria", () => {
  it("starts at aria-invalid=false and updates to true on invalid/blur when :user-invalid matches", () => {
    const input = document.createElement("input");
    input.required = true;
    let userInvalid = false;
    input.matches = ((selector: string) =>
      selector === ":user-invalid" && userInvalid) as typeof input.matches;

    const cleanup = syncUserInvalidAria(input);
    expect(input.getAttribute("aria-invalid")).toBe("false");

    userInvalid = true;
    input.dispatchEvent(new Event("invalid"));
    expect(input.getAttribute("aria-invalid")).toBe("true");

    userInvalid = false;
    input.dispatchEvent(new Event("input"));
    expect(input.getAttribute("aria-invalid")).toBe("false");

    cleanup();
  });
});
