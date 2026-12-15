import path from "node:path";

import { createServer, type ViteDevServer } from "vite";

import { repositoryRoot } from "./docs";

type ManagedApp = { server: ViteDevServer; port: number };
let managedApp: ManagedApp | undefined;
let lifecycleQueue: Promise<void> = Promise.resolve();
let closingSession = false;

function enqueueLifecycle<T>(task: () => Promise<T>): Promise<T> {
  const next = lifecycleQueue.then(task, task);
  lifecycleQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function probe(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return false;
    return (await response.text()).includes("SpoolSync");
  } catch {
    return false;
  }
}

export async function startWebApp(port: number): Promise<{
  url: string;
  started: boolean;
  managed: boolean;
}> {
  return enqueueLifecycle(async () => {
    if (closingSession) {
      throw new Error("Cannot start the web app while the MCP server is shutting down.");
    }
    if (managedApp && managedApp.port === port) {
      return { url: `http://127.0.0.1:${port}/`, started: false, managed: true };
    }
    if (await probe(port))
      return { url: `http://127.0.0.1:${port}/`, started: false, managed: false };
    if (managedApp) {
      throw new Error(
        `This MCP server already manages the web app on port ${managedApp.port}. Stop it before starting port ${port}.`,
      );
    }

    const server = await createServer({
      configFile: path.join(repositoryRoot, "apps/web/vite.config.ts"),
      logLevel: "silent",
      server: { host: "127.0.0.1", port, strictPort: true },
    });
    try {
      await server.listen();
    } catch (error) {
      await server.close().catch(() => undefined);
      throw error;
    }
    managedApp = { server, port };
    return { url: `http://127.0.0.1:${port}/`, started: true, managed: true };
  });
}

export async function webAppStatus(port: number): Promise<{
  running: boolean;
  managed: boolean;
  url: string;
}> {
  const running = await probe(port);
  return {
    running,
    managed: Boolean(managedApp && managedApp.port === port),
    url: `http://127.0.0.1:${port}/`,
  };
}

export async function stopWebApp(): Promise<{ stopped: boolean; port?: number }> {
  return enqueueLifecycle(async () => {
    if (!managedApp) return { stopped: false };
    const current = managedApp;
    managedApp = undefined;
    await current.server.close();
    return { stopped: true, port: current.port };
  });
}

export async function cleanupWebApp(): Promise<void> {
  closingSession = true;
  await enqueueLifecycle(async () => {
    const current = managedApp;
    managedApp = undefined;
    if (!current) return;
    await current.server.close();
  });
}
