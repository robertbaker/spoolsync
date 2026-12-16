import { expect, test } from "bun:test";
import path from "node:path";

import { buildSafeCliArgs, LimitedOutput, resolveCliCommand, validateCliArgs } from "./cli-control";

test("validateCliArgs blocks mutating organize flags when allowWrites is false", () => {
  for (const args of [
    ["organize", "--spoolman", "a.json", "--export-plan", "out.csv"],
    ["organize", "--spoolman", "a.json", "--export-moves=moves.txt"],
    ["organize", "--spoolman", "a.json", "--export-labels", "labels.html"],
    ["organize", "--spoolman", "a.json", "--template", "4x4"],
    ["organize", "--spoolman", "a.json", "--arrange"],
    ["organize", "--spoolman", "a.json", "--reset"],
  ]) {
    expect(() => validateCliArgs(args, false)).toThrow(/allowWrites=true/);
    expect(() => validateCliArgs(args, true)).not.toThrow();
  }
});

test("validateCliArgs allows read-only organize previews when allowWrites is false", () => {
  expect(() =>
    validateCliArgs(["organize", "--spoolman", "a.json", "--missing"], false),
  ).not.toThrow();
  expect(() =>
    validateCliArgs(["organize", "--spoolman", "a.json", "--write-locations"], false),
  ).not.toThrow();
});

test("buildSafeCliArgs omits --no-user-config for modes that forbid it", () => {
  expect(buildSafeCliArgs(["--version", "--json"])).toEqual(["--version", "--json"]);
  expect(buildSafeCliArgs(["--clear-config"])).toEqual(["--clear-config"]);
  expect(buildSafeCliArgs(["--export-settings", "out.json"])).toEqual([
    "--export-settings",
    "out.json",
  ]);
  expect(buildSafeCliArgs(["--import-settings=in.json"])).toEqual(["--import-settings=in.json"]);
  expect(buildSafeCliArgs(["--spoolman", "a.json"])).toEqual([
    "--spoolman",
    "a.json",
    "--no-user-config",
  ]);
});

test("resolveCliCommand runs the same CLI script with the same runtime in the caller's directory", () => {
  expect(resolveCliCommand("dist/cli.js", "node")).toEqual({
    command: "node",
    args: [path.resolve("dist/cli.js")],
    cwd: process.cwd(),
  });
  expect(() => resolveCliCommand("")).toThrow(/Cannot locate/);
});

test("validateCliArgs refuses to start a nested MCP server", () => {
  expect(() => validateCliArgs(["mcp"], true)).toThrow(/cannot start another MCP server/);
});

test("LimitedOutput keeps a character split across chunks intact", () => {
  const bytes = new TextEncoder().encode("a€b");
  const out = new LimitedOutput();
  out.write(bytes.slice(0, 2));
  out.write(bytes.slice(2));
  out.end();
  expect(out.value).toBe("a€b");
});

test("LimitedOutput is not truncated when output exactly fills the limit", () => {
  const out = new LimitedOutput();
  out.write(new TextEncoder().encode("x".repeat(64 * 1024)));
  out.end();
  expect(out.value.length).toBe(64 * 1024);
  expect(out.truncated).toBe(false);
  out.write(new TextEncoder().encode("y"));
  expect(out.truncated).toBe(true);
  expect(out.value.length).toBe(64 * 1024);
});

test("validateCliArgs keeps saved credentials away from hosts outside the local network", () => {
  const env = { SPOOLMAN_TOKEN: "secret", FILAMENT_DB_API_KEY: "secret" };
  expect(() => validateCliArgs(["--spoolman-url", "https://evil.example"], false, env)).toThrow(
    /local network/,
  );
  expect(() => validateCliArgs(["--filament-db-url=http://8.8.8.8:3000"], false, env)).toThrow(
    /local network/,
  );
  for (const url of ["http://192.168.1.20:7912", "http://localhost:7912", "http://[::1]:7912"])
    expect(() => validateCliArgs(["--spoolman-url", url], false, env)).not.toThrow();
  // No credential for that service is set, so there is nothing to leak.
  expect(() =>
    validateCliArgs(["--bambuddy-url", "https://evil.example"], false, env),
  ).not.toThrow();
  expect(() =>
    validateCliArgs(["--spoolman-url", "https://spoolman.example"], false, {
      ...env,
      SPOOLSYNC_MCP_ALLOW_REMOTE_URLS: "1",
    }),
  ).not.toThrow();
});
