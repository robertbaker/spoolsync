import { randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Browser, type Page } from "playwright";

import { startWebApp } from "./web-control";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const SUPPORTED_UPLOAD_EXTENSIONS = new Set([".json", ".csv", ".xlsx", ".ttag", ".zip"]);

let browser: Browser | undefined;
let page: Page | undefined;
let browserPort: number | undefined;
let pageInitialization: Promise<Page> | undefined;

type WebAppSnapshot = {
  url: string;
  title: string;
  text: string;
  controls: Array<{
    tag: string;
    name: string;
    type?: string;
    options?: string[];
    disabled: boolean;
  }>;
};

async function ensurePage(port: number): Promise<Page> {
  if (browser && page && browserPort === port && !page.isClosed()) return page;
  if (pageInitialization) {
    const pendingPage = await pageInitialization;
    if (browser && browserPort === port && !pendingPage.isClosed()) return pendingPage;
  }
  const pending = initializePage(port);
  pageInitialization = pending;
  try {
    return await pending;
  } finally {
    if (pageInitialization === pending) pageInitialization = undefined;
  }
}

async function initializePage(port: number): Promise<Page> {
  const app = await startWebApp(port);
  await closeWebBrowser();
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not launch Chromium for web app control. Install it with "bunx playwright install chromium". ${detail}`,
    );
  }
  browserPort = port;
  browser.once("disconnected", () => {
    browser = undefined;
    page = undefined;
    browserPort = undefined;
  });
  const context = await browser.newContext({ acceptDownloads: true });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(app.url, { waitUntil: "domcontentloaded" });
  return page;
}

export async function openWebApp(port: number): Promise<{ url: string; title: string }> {
  const current = await ensurePage(port);
  return { url: current.url(), title: await current.title() };
}

export async function inspectWebApp(port: number): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  const text = (await current.locator("body").innerText()).slice(0, 12_000);
  const controls = await current
    .locator("button, a, input, select, textarea")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const input = element as HTMLInputElement;
        const labels =
          "labels" in input ? [...(input.labels ?? [])].map((label) => label.innerText) : [];
        const name =
          element.getAttribute("aria-label") ||
          labels.join(" ").trim() ||
          (element as HTMLElement).innerText?.trim() ||
          element.getAttribute("placeholder") ||
          "";
        const type = element.getAttribute("type") ?? undefined;
        const options =
          element.tagName === "SELECT"
            ? [...(element as HTMLSelectElement).options].map((option) => option.label)
            : undefined;
        return {
          tag: element.tagName.toLowerCase(),
          name: name.slice(0, 160),
          ...(type ? { type } : {}),
          ...(options ? { options } : {}),
          disabled:
            "disabled" in element ? Boolean((element as HTMLButtonElement).disabled) : false,
        };
      }),
    );
  return { url: current.url(), title: await current.title(), text, controls };
}

export async function navigateWebApp(
  port: number,
  route: "load" | "review" | "apply" | "tools" | "settings",
): Promise<{ url: string; title: string }> {
  const current = await ensurePage(port);
  await current.goto(`http://127.0.0.1:${port}/#/${route}`, { waitUntil: "domcontentloaded" });
  await current.locator("main").waitFor();
  return { url: current.url(), title: await current.title() };
}

export async function clickWebApp(
  port: number,
  role: "button" | "link" | "checkbox" | "radio" | "tab" | "menuitem",
  name: string,
  confirmDestructive: boolean,
): Promise<WebAppSnapshot> {
  if (
    /\b(clear.*inventor|unload.*inventor|delete.*inventor)\b/i.test(name) &&
    !confirmDestructive
  ) {
    throw new Error(
      "This control clears browser inventory data. Retry with confirmDestructive=true.",
    );
  }
  const current = await ensurePage(port);
  const target = current.getByRole(role, { name, exact: true });
  if (role === "link") {
    const href = await target.getAttribute("href");
    if (href && new URL(href, current.url()).origin !== `http://127.0.0.1:${port}`) {
      throw new Error(
        "The MCP browser can only follow links that stay inside the local SpoolSync app.",
      );
    }
  }
  await target.click();
  return await inspectWebApp(port);
}

export async function fillWebApp(
  port: number,
  label: string,
  value: string,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current.getByLabel(label, { exact: true }).fill(value);
  return await inspectWebApp(port);
}

export async function setWebAppCheckbox(
  port: number,
  label: string,
  checked: boolean,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  const checkbox = current.getByLabel(label, { exact: true });
  if (checked) await checkbox.check();
  else await checkbox.uncheck();
  return await inspectWebApp(port);
}

export async function selectWebAppOption(
  port: number,
  label: string,
  optionLabel: string,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current.getByLabel(label, { exact: true }).selectOption({ label: optionLabel });
  return await inspectWebApp(port);
}

export async function uploadWebAppFiles(
  port: number,
  filePaths: string[],
): Promise<{
  files: Array<{ name: string; bytes: number }>;
  page: Awaited<ReturnType<typeof inspectWebApp>>;
}> {
  if (filePaths.length < 1 || filePaths.length > 12) {
    throw new Error("Choose between one and twelve inventory files.");
  }
  const files = await Promise.all(
    filePaths.map(async (filePath) => {
      const extension = path.extname(filePath).toLowerCase();
      if (!SUPPORTED_UPLOAD_EXTENSIONS.has(extension)) {
        throw new Error(`Unsupported inventory file extension: ${extension || "(none)"}`);
      }
      const info = await stat(filePath);
      if (!info.isFile()) throw new Error(`Not a file: ${filePath}`);
      if (info.size > MAX_UPLOAD_BYTES)
        throw new Error(`Inventory files must be 20 MB or smaller: ${filePath}`);
      return { filePath, name: path.basename(filePath), bytes: info.size };
    }),
  );
  const current = await ensurePage(port);
  await current
    .getByLabel("Choose inventory export files", { exact: true })
    .setInputFiles(files.map(({ filePath }) => filePath));
  await current.waitForTimeout(100);
  return {
    files: files.map(({ name, bytes }) => ({ name, bytes })),
    page: await inspectWebApp(port),
  };
}

export async function downloadWebAppFile(
  port: number,
  buttonName: string,
): Promise<{
  filename: string;
  path: string;
  page: Awaited<ReturnType<typeof inspectWebApp>>;
}> {
  const current = await ensurePage(port);
  const button = current.getByRole("button", { name: buttonName, exact: true });
  const [download] = await Promise.all([
    current.waitForEvent("download", { timeout: 30_000 }),
    button.click(),
  ]);
  const filename = path.basename(download.suggestedFilename());
  const directory = path.join(tmpdir(), "spoolsync-mcp-downloads");
  await mkdir(directory, { recursive: true });
  const savedPath = path.join(directory, `${randomUUID()}-${filename}`);
  await download.saveAs(savedPath);
  return { filename, path: savedPath, page: await inspectWebApp(port) };
}

export async function screenshotWebApp(port: number): Promise<Buffer> {
  const current = await ensurePage(port);
  return await current.screenshot({ fullPage: true });
}

export async function closeWebBrowser(): Promise<{ closed: boolean }> {
  const current = browser;
  browser = undefined;
  page = undefined;
  browserPort = undefined;
  if (!current) return { closed: false };
  await current.close();
  return { closed: true };
}
