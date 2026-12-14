import { randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Browser, type Page } from "playwright";

import { buildAppUrl, parseAppRoute, type AppRoute } from "./routes";
import { startWebApp } from "./web-control";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const SUPPORTED_UPLOAD_EXTENSIONS = new Set([".json", ".csv", ".xlsx", ".ttag", ".zip"]);
type WebAppWaitCondition = "text-present" | "text-absent" | "url-contains";

let browser: Browser | undefined;
let page: Page | undefined;
let browserPort: number | undefined;
let pageInitialization: Promise<Page> | undefined;

type WebAppSnapshot = {
  url: string;
  title: string;
  route: string;
  heading: string;
  dialogOpen: boolean;
  text: string;
  textTruncated: boolean;
  controls: Array<{
    role: string;
    name: string;
    occurrence: number;
    type?: string;
    options?: string[];
    disabled: boolean;
    checked?: boolean;
    pressed?: boolean;
    expanded?: boolean;
    current?: string;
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

async function settleUi(current: Page): Promise<void> {
  await current.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function initializePage(port: number): Promise<Page> {
  const app = await startWebApp(port);
  await closeWebBrowser();
  try {
    browser = await chromium.launch({
      headless: true,
      ...(process.env.SPOOLSYNC_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.SPOOLSYNC_CHROMIUM_EXECUTABLE }
        : {}),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not launch Chromium for web app control. Install it with "bunx playwright install chromium" or set SPOOLSYNC_CHROMIUM_EXECUTABLE to an installed Chromium-based browser. ${detail}`,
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
  await page.locator("#main-content h1").waitFor({ state: "attached" });
  await settleUi(page);
  return page;
}

export async function openWebApp(port: number): Promise<{ url: string; title: string }> {
  const current = await ensurePage(port);
  return { url: current.url(), title: await current.title() };
}

export async function inspectWebApp(port: number): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  const fullText = await current.locator("body").innerText();
  const text = fullText.slice(0, 12_000);
  const textTruncated = fullText.length > 12_000;
  const { dialogOpen, heading, controls } = await current.evaluate(() => {
    const modalDialog = document.querySelector<HTMLElement>("dialog:modal");
    const activeDialog =
      modalDialog ??
      document.querySelector<HTMLElement>('dialog[open], [role="dialog"]:not([hidden])');
    const headingEl =
      activeDialog?.querySelector("h1, h2, h3") ?? document.querySelector("#main-content h1");
    const headingText = headingEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const selector = [
      "button",
      "a",
      "input",
      "select",
      "textarea",
      "summary",
      '[role="button"]',
      '[role="link"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="tab"]',
      '[role="menuitem"]',
      '[role="switch"]',
      '[role="combobox"]',
    ].join(", ");
    const occurrences = new Map<string, number>();
    const items: WebAppSnapshot["controls"] = [];
    for (const element of document.querySelectorAll(selector)) {
      if (modalDialog && !modalDialog.contains(element)) continue;
      if (element.closest('[hidden], dialog:not([open]), [inert], [aria-hidden="true"]')) continue;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;

      const input = element as HTMLInputElement;
      const labels =
        "labels" in input ? [...(input.labels ?? [])].map((label) => label.innerText) : [];
      const visibleText = (): string => {
        const copy = element.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[aria-hidden="true"]').forEach((child) => child.remove());
        return copy.textContent ?? "";
      };
      const name =
        element.getAttribute("aria-label") ||
        labels.join(" ").trim() ||
        visibleText().trim() ||
        element.getAttribute("placeholder") ||
        "";
      const accessibleName = name.replace(/\s+/g, " ").trim();
      const type = element.getAttribute("type") ?? undefined;
      const options =
        element.tagName === "SELECT"
          ? [...(element as HTMLSelectElement).options].map((option) => option.label)
          : undefined;
      const role =
        element.getAttribute("role") ||
        (element.tagName === "BUTTON" || element.tagName === "SUMMARY"
          ? "button"
          : element.tagName === "A"
            ? "link"
            : element.tagName === "SELECT"
              ? "combobox"
              : element.tagName === "TEXTAREA"
                ? "textbox"
                : input.type === "checkbox"
                  ? "checkbox"
                  : input.type === "radio"
                    ? "radio"
                    : "textbox");
      const key = `${role}:${accessibleName}`;
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      const checked =
        role === "checkbox" || role === "radio" || role === "switch"
          ? input.type === "checkbox" || input.type === "radio"
            ? input.checked
            : element.getAttribute("aria-checked") === "true"
          : undefined;
      const pressed = element.hasAttribute("aria-pressed")
        ? element.getAttribute("aria-pressed") === "true"
        : undefined;
      const expanded = element.hasAttribute("aria-expanded")
        ? element.getAttribute("aria-expanded") === "true"
        : undefined;
      const currentAttr = element.getAttribute("aria-current") ?? undefined;
      items.push({
        role,
        name: accessibleName.slice(0, 160),
        occurrence,
        ...(type ? { type } : {}),
        ...(options ? { options } : {}),
        disabled: "disabled" in element ? Boolean((element as HTMLButtonElement).disabled) : false,
        ...(checked !== undefined ? { checked } : {}),
        ...(pressed !== undefined ? { pressed } : {}),
        ...(expanded !== undefined ? { expanded } : {}),
        ...(currentAttr ? { current: currentAttr } : {}),
      });
    }
    return { dialogOpen: activeDialog !== null, heading: headingText, controls: items };
  });
  const url = current.url();
  return {
    url,
    title: await current.title(),
    route: parseAppRoute(url),
    heading,
    dialogOpen,
    text,
    textTruncated,
    controls,
  };
}

export async function navigateWebApp(
  port: number,
  route: AppRoute,
  query?: Readonly<Record<string, string>>,
): Promise<{ url: string; title: string }> {
  const current = await ensurePage(port);
  await current.goto(buildAppUrl(port, route, query), { waitUntil: "domcontentloaded" });
  await settleUi(current);
  await current.locator("#main-content h1").waitFor({ state: "attached" });
  await settleUi(current);
  return { url: current.url(), title: await current.title() };
}

export async function waitForWebApp(
  port: number,
  condition: WebAppWaitCondition,
  value: string,
  timeoutSeconds: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  try {
    await current.waitForFunction(
      ({ condition: waitCondition, value }: { condition: WebAppWaitCondition; value: string }) => {
        if (waitCondition === "url-contains") return window.location.href.includes(value);
        const present = document.body?.innerText.includes(value) ?? false;
        return waitCondition === "text-present" ? present : !present;
      },
      { condition, value },
      { timeout: timeoutSeconds * 1000 },
    );
  } catch {
    throw new Error(`Timed out waiting for ${condition}: "${value}".`);
  }
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function clickWebApp(
  port: number,
  role: "button" | "link" | "checkbox" | "radio" | "tab" | "menuitem" | "switch",
  name: string,
  occurrence: number,
  confirmDestructive: boolean,
): Promise<WebAppSnapshot> {
  if (
    /\b(clear.*inventor|unload.*inventor|delete.*inventor|forget everything)\b/i.test(name) &&
    !confirmDestructive
  ) {
    throw new Error(
      "This control clears browser inventory or saved data. Retry with confirmDestructive=true.",
    );
  }
  const current = await ensurePage(port);
  const targets = current.getByRole(role, { name, exact: true });
  if (occurrence >= (await targets.count())) {
    throw new Error(`No ${role} named "${name}" exists at occurrence ${occurrence}.`);
  }
  const target = targets.nth(occurrence);
  if (role === "link") {
    const href = await target.getAttribute("href");
    if (href && new URL(href, current.url()).origin !== `http://127.0.0.1:${port}`) {
      throw new Error(
        "The MCP browser can only follow links that stay inside the local SpoolSync app.",
      );
    }
  }
  await target.click();
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function fillWebApp(
  port: number,
  label: string,
  value: string,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current.getByLabel(label, { exact: true }).nth(occurrence).fill(value);
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function setWebAppCheckbox(
  port: number,
  label: string,
  checked: boolean,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  const checkbox = current.getByLabel(label, { exact: true }).nth(occurrence);
  if (checked) await checkbox.check();
  else await checkbox.uncheck();
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function selectWebAppOption(
  port: number,
  label: string,
  optionLabel: string,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current
    .getByLabel(label, { exact: true })
    .nth(occurrence)
    .selectOption({ label: optionLabel });
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function uploadWebAppFiles(
  port: number,
  filePaths: string[],
): Promise<{
  files: Array<{ name: string; bytes: number }>;
  finished: boolean;
  awaitingSourceChoice: boolean;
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
  const labelPicker = current.getByLabel("Choose inventory export files", { exact: true });
  const fallbackPicker = current.locator('#main-content input[type="file"][multiple]').first();
  if (!(await labelPicker.count()) && !(await fallbackPicker.count())) {
    await current.goto(buildAppUrl(port, "load"), { waitUntil: "domcontentloaded" });
    await settleUi(current);
    await fallbackPicker.waitFor({ state: "attached" });
  }
  const picker = (await labelPicker.count()) ? labelPicker : fallbackPicker;
  const previousActivityCount = await current.locator(".activity-row").count();
  await picker.setInputFiles(files.map(({ filePath }) => filePath));
  const finished = await current
    .waitForFunction(
      ({ names, previousActivityCount }: { names: string[]; previousActivityCount: number }) => {
        const rows = [...document.querySelectorAll<HTMLElement>(".activity-row")].slice(
          previousActivityCount,
        );
        const unusedRows = new Set(rows);
        return names.every((name) => {
          const row = rows.find(
            (item) =>
              unusedRows.has(item) &&
              item.querySelector(".activity-copy strong")?.textContent === name,
          );
          if (!row) return false;
          unusedRows.delete(row);
          return (
            Boolean(row.querySelector(".success-dot, .error-dot, .source-choice")) ||
            !/Waiting to check|Checking export/.test(row.innerText)
          );
        });
      },
      { names: files.map(({ name }) => name), previousActivityCount },
      { timeout: 60_000 },
    )
    .then(() => true)
    .catch(() => false);
  const page = await inspectWebApp(port);
  const awaitingSourceChoice =
    (await current.locator(".source-choice").count()) > 0 ||
    /choose the source|select the source/i.test(page.text);
  return {
    files: files.map(({ name, bytes }) => ({ name, bytes })),
    finished: finished && !awaitingSourceChoice,
    awaitingSourceChoice,
    page,
  };
}

export async function downloadWebAppFile(
  port: number,
  buttonName: string,
  occurrence: number,
): Promise<{
  filename: string;
  path: string;
  page: Awaited<ReturnType<typeof inspectWebApp>>;
}> {
  const current = await ensurePage(port);
  const button = current.getByRole("button", { name: buttonName, exact: true }).nth(occurrence);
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

export async function pressKeyWebApp(port: number, key: string): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current.keyboard.press(key);
  await settleUi(current);
  return await inspectWebApp(port);
}

export async function loadSampleWebApp(port: number): Promise<WebAppSnapshot> {
  const current = await ensurePage(port);
  await current.goto(buildAppUrl(port, "load", { sample: "1" }), { waitUntil: "domcontentloaded" });
  await current.locator("#main-content h1").waitFor({ state: "attached" });
  await current
    .waitForFunction(
      () => {
        for (const key of Object.keys(window.sessionStorage)) {
          if (key.startsWith("spoolsync:load:")) return true;
        }
        return false;
      },
      undefined,
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  await settleUi(current);
  return await inspectWebApp(port);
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
