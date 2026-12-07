import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { createWebServer, DEFAULT_WEB_PORT, parseWebPort } from "./web";

const directories: string[] = [];
const servers: Awaited<ReturnType<typeof createWebServer>>[] = [];

test("web uses a stable loopback port by default and validates explicit overrides", () => {
  expect(DEFAULT_WEB_PORT).toBe(4317);
  expect(parseWebPort([])).toBe(4317);
  expect(parseWebPort(["--port", "0"])).toBe(0);
  expect(parseWebPort(["--port", "65535"])).toBe(65535);
  expect(() => parseWebPort(["--port", "-1"])).toThrow("whole number from 0 to 65535");
  expect(() => parseWebPort(["--port", "abc"])).toThrow("whole number from 0 to 65535");
  expect(() => parseWebPort(["--other"])).toThrow("spoolsync web [--port <port>]");
});

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function setupWeb(files: Record<string, string>) {
  const directory = await mkdtemp(path.join(tmpdir(), "spoolsync-web-"));
  directories.push(directory);
  await Promise.all(
    Object.entries(files).map(async ([name, content]) => {
      const filename = path.join(directory, name);
      await mkdir(path.dirname(filename), { recursive: true });
      await writeFile(filename, content);
    }),
  );
  const server = await createWebServer(directory);
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Server did not bind to a TCP port.");
  return { port: address.port };
}

function request(port: number, pathname: string, method = "GET") {
  return new Promise<{
    status: number;
    headers: import("node:http").IncomingHttpHeaders;
    body: string;
  }>((resolve, reject) => {
    const request = httpRequest(
      { hostname: "127.0.0.1", port, path: pathname, method },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    request.on("error", reject);
    request.end();
  });
}

test("serves the app shell and static files with useful content types", async () => {
  const { port } = await setupWeb({
    "index.html": "<main>SpoolSync</main>",
    "assets/app.js": "export {};",
  });

  const page = await request(port, "/");
  const script = await request(port, "/assets/app.js");
  const head = await request(port, "/assets/app.js", "HEAD");

  expect(page).toMatchObject({ status: 200, body: "<main>SpoolSync</main>" });
  expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(script).toMatchObject({ status: 200, body: "export {};" });
  expect(script.headers["content-type"]).toBe("text/javascript; charset=utf-8");
  expect(head).toMatchObject({ status: 200, body: "" });
  expect(head.headers["content-length"]).toBe(String("export {};".length));
});

test("rejects traversal and returns 404 for unknown assets", async () => {
  const { port } = await setupWeb({ "index.html": "<main>SpoolSync</main>" });

  const traversal = await request(port, "/%2e%2e/%2e%2e/outside.txt");
  const missing = await request(port, "/assets/missing.js");

  expect(traversal.status).toBe(404);
  expect(missing).toMatchObject({ status: 404, body: "Not found" });
});

test("allows only GET and HEAD", async () => {
  const { port } = await setupWeb({ "index.html": "<main>SpoolSync</main>" });
  const response = await request(port, "/", "POST");

  expect(response).toMatchObject({ status: 405, body: "Method not allowed" });
  expect(response.headers.allow).toBe("GET, HEAD");
});
