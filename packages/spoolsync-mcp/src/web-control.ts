import { spawn, type ChildProcess } from "node:child_process";

import { repositoryRoot } from "./docs";

type ManagedApp = { child: ChildProcess; port: number };
let managedApp: ManagedApp | undefined;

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
  if (managedApp && managedApp.port === port && managedApp.child.exitCode === null) {
    return { url: `http://127.0.0.1:${port}/`, started: false, managed: true };
  }
  if (await probe(port))
    return { url: `http://127.0.0.1:${port}/`, started: false, managed: false };

  const child = spawn(
    "bun",
    ["run", "dev:web", "--", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: repositoryRoot,
      env: process.env,
      stdio: "ignore",
      windowsHide: true,
    },
  );
  managedApp = { child, port };
  child.once("exit", () => {
    if (managedApp?.child === child) managedApp = undefined;
  });

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      managedApp = undefined;
      throw new Error(`Web app server exited with code ${child.exitCode}.`);
    }
    if (await probe(port))
      return { url: `http://127.0.0.1:${port}/`, started: true, managed: true };
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill();
  managedApp = undefined;
  throw new Error("Web app server did not become ready within 15 seconds.");
}

export async function webAppStatus(port: number): Promise<{
  running: boolean;
  managed: boolean;
  url: string;
}> {
  const running = await probe(port);
  return {
    running,
    managed: Boolean(managedApp && managedApp.port === port && managedApp.child.exitCode === null),
    url: `http://127.0.0.1:${port}/`,
  };
}

export function stopWebApp(): { stopped: boolean; port?: number } {
  if (!managedApp || managedApp.child.exitCode !== null) {
    managedApp = undefined;
    return { stopped: false };
  }
  const port = managedApp.port;
  managedApp.child.kill();
  managedApp = undefined;
  return { stopped: true, port };
}

export function cleanupWebApp(): void {
  if (managedApp?.child.exitCode === null) managedApp.child.kill();
  managedApp = undefined;
}
