import { expect, test } from "bun:test";

import { isLoopbackHost, shouldRegisterServiceWorker } from "./pwa-register";

test("loopback hosts are recognized in every spelling", () => {
  for (const host of [
    "localhost",
    "app.localhost",
    "127.0.0.1",
    "127.1.2.3",
    "[::1]",
    "::1",
    "LOCALHOST",
  ])
    expect(isLoopbackHost(host)).toBe(true);
  for (const host of ["app.spoolsync.com", "192.168.1.10", "127.example.com"])
    expect(isLoopbackHost(host)).toBe(false);
});

test("only production builds on a secure public host register the worker", () => {
  const base = {
    production: true,
    hostname: "app.spoolsync.com",
    protocol: "https:",
    supported: true,
  };
  expect(shouldRegisterServiceWorker(base)).toBe(true);
  expect(shouldRegisterServiceWorker({ ...base, production: false })).toBe(false);
  expect(shouldRegisterServiceWorker({ ...base, supported: false })).toBe(false);
  expect(shouldRegisterServiceWorker({ ...base, protocol: "http:" })).toBe(false);
  // The CLI serves the same build on loopback.
  expect(shouldRegisterServiceWorker({ ...base, hostname: "127.0.0.1", protocol: "http:" })).toBe(
    false,
  );
  expect(shouldRegisterServiceWorker({ ...base, hostname: "localhost" })).toBe(false);
});
