import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export const DEFAULT_WEB_PORT = 4317;

export function parseWebPort(args: readonly string[]): number {
  if (!args.length) return DEFAULT_WEB_PORT;
  if (args.length !== 2 || args[0] !== "--port")
    throw new Error("Use `spoolsync web [--port <port>]`.");
  const port = Number(args[1]);
  if (!Number.isInteger(port) || port < 0 || port > 65_535)
    throw new Error("The web port must be a whole number from 0 to 65535.");
  return port;
}

function isWithin(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))
  );
}

function respond(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(message);
}

async function serveFile(
  root: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    respond(response, 405, "Method not allowed");
    return;
  }

  let pathname: string;
  try {
    const rawUrl = request.url;
    if (!rawUrl?.startsWith("/")) {
      respond(response, 400, "Invalid request path");
      return;
    }
    pathname = decodeURIComponent(new URL(rawUrl, "http://127.0.0.1").pathname);
  } catch {
    respond(response, 400, "Invalid request path");
    return;
  }

  if (pathname.includes("\\") || pathname.includes("\0")) {
    respond(response, 404, "Not found");
    return;
  }

  const segments = pathname.split("/").filter(Boolean);
  if (segments.some((segment) => segment === "." || segment === "..")) {
    respond(response, 404, "Not found");
    return;
  }

  const candidate = path.resolve(root, ...(segments.length ? segments : ["index.html"]));
  if (!isWithin(root, candidate)) {
    respond(response, 404, "Not found");
    return;
  }

  try {
    const actual = await realpath(candidate);
    const info = await stat(actual);
    if (!isWithin(root, actual) || !info.isFile()) {
      respond(response, 404, "Not found");
      return;
    }

    const extension = path.extname(actual).toLowerCase();
    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Length": info.size,
      "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") response.end();
    else {
      const stream = createReadStream(actual);
      stream.once("error", () => {
        if (!response.headersSent) respond(response, 500, "Internal server error");
        else response.destroy();
      });
      response.once("close", () => {
        stream.destroy();
      });
      stream.pipe(response);
    }
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" ||
      (error as NodeJS.ErrnoException).code === "ENOTDIR"
    ) {
      respond(response, 404, "Not found");
      return;
    }
    throw error;
  }
}

export async function createWebServer(
  assetsDirectory = path.resolve(import.meta.dirname, "..", "web"),
): Promise<Server> {
  const root = await realpath(assetsDirectory);
  if (!(await stat(root)).isDirectory())
    throw new Error(`Web assets are not a directory: ${assetsDirectory}`);
  return createServer((request, response) => {
    void serveFile(root, request, response).catch((error: unknown) => {
      console.error(
        `Could not serve the web app: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!response.headersSent) respond(response, 500, "Could not serve the web app");
      else response.destroy();
    });
  });
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not determine the local web address."));
        return;
      }
      resolve(address.port);
    });
  });
}

export async function runWebServer(port = DEFAULT_WEB_PORT): Promise<void> {
  const server = await createWebServer();
  const actualPort = await listen(server, port);
  console.log(`SpoolSync web app is running at http://127.0.0.1:${actualPort}/`);
  console.log("Press Ctrl+C to stop.");

  await new Promise<void>((resolve) => {
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      for (const signal of ["SIGINT", "SIGTERM"] as const) process.off(signal, stop);
      server.close(() => {
        console.log("SpoolSync web app stopped.");
        resolve();
      });
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
}
