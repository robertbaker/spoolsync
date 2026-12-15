import { randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Browser, type Locator, type Page } from "playwright";

import { APP_ORIGIN, buildAppUrl, parseAppRoute, type AppRoute } from "./routes";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const SUPPORTED_UPLOAD_EXTENSIONS = new Set([".json", ".csv", ".xlsx", ".ttag", ".zip"]);
export const TARGET_ROLES = [
  "button",
  "link",
  "checkbox",
  "radio",
  "tab",
  "menuitem",
  "switch",
  "option",
  "combobox",
  "row",
  "cell",
  "listitem",
] as const;
export type TargetRole = (typeof TARGET_ROLES)[number];
export type DiagnosticEntry = { kind: string; text: string; at: string };
const DIAGNOSTIC_LIMIT = 200;
const diagnostics: DiagnosticEntry[] = [];
type WebAppWaitCondition = "text-present" | "text-absent" | "url-contains";

let browser: Browser | undefined;
let page: Page | undefined;
let pageInitialization: Promise<Page> | undefined;

type WebAppSnapshot = {
  url: string;
  title: string;
  route: string;
  heading: string;
  dialogOpen: boolean;
  headings: string[];
  tables: Array<{
    caption: string;
    headers: string[];
    rows: string[][];
    totalRows: number;
  }>;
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

async function ensurePage(): Promise<Page> {
  if (browser && page && !page.isClosed()) return page;
  if (pageInitialization) {
    const pendingPage = await pageInitialization;
    if (browser && !pendingPage.isClosed()) return pendingPage;
  }
  const pending = initializePage();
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

async function initializePage(): Promise<Page> {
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
  browser.once("disconnected", () => {
    browser = undefined;
    page = undefined;
  });
  const context = await browser.newContext({ acceptDownloads: true });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
  diagnostics.length = 0;
  const record = (kind: string, text: string) => {
    diagnostics.push({
      kind,
      text: text.slice(0, 500),
      at: new Date().toISOString(),
    });
    if (diagnostics.length > DIAGNOSTIC_LIMIT) diagnostics.shift();
  };
  const withoutQuery = (value: string) => {
    try {
      const url = new URL(value);
      return `${url.origin}${url.pathname}`;
    } catch {
      return value;
    }
  };
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning")
      record(`console.${message.type()}`, message.text());
  });
  page.on("pageerror", (error) => record("pageerror", error.message));
  page.on("requestfailed", (request) =>
    record("requestfailed", `${request.method()} ${withoutQuery(request.url())}`),
  );
  page.on("response", (response) => {
    if (response.status() >= 400)
      record(
        "http",
        `${response.status()} ${response.request().method()} ${withoutQuery(response.url())}`,
      );
  });
  await page.goto(buildAppUrl("inventory"), { waitUntil: "domcontentloaded" });
  await page.locator("#main-content h1").waitFor({ state: "attached" });
  await settleUi(page);
  return page;
}

export async function openWebApp(): Promise<{ url: string; title: string }> {
  const current = await ensurePage();
  return { url: current.url(), title: await current.title() };
}

export async function inspectWebApp(): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  const fullText = await current.locator("body").innerText();
  const text = fullText.slice(0, 12_000);
  const textTruncated = fullText.length > 12_000;
  const { dialogOpen, heading, headings, tables, controls } = await current.evaluate(() => {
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
    const clean = (value: string | null | undefined, max = 120) =>
      (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const root: ParentNode = modalDialog ?? document;
    const shown = (element: Element) =>
      !element.closest('[hidden], dialog:not([open]), [inert], [aria-hidden="true"]') &&
      getComputedStyle(element).display !== "none";
    const headings = [...root.querySelectorAll("h1, h2, h3")]
      .filter(shown)
      .map((element) => clean(element.textContent))
      .filter(Boolean)
      .slice(0, 40);
    const cellSelector = "th, td, [role='columnheader'], [role='cell'], [role='gridcell']";
    const cells = (row: Element) =>
      [...row.querySelectorAll(cellSelector)].map((cell) => clean(cell.textContent, 80));
    const tables = [...root.querySelectorAll("table, [role='table'], [role='grid']")]
      .filter(shown)
      .slice(0, 5)
      .map((table) => {
        const rowElements = [...table.querySelectorAll("tr, [role='row']")];
        const headerRow = rowElements.find((row) => row.querySelector("th, [role='columnheader']"));
        const bodyRows = rowElements.filter((row) => row !== headerRow).map(cells);
        return {
          caption: clean(
            table.querySelector("caption")?.textContent ?? table.getAttribute("aria-label"),
          ),
          headers: headerRow ? cells(headerRow) : [],
          rows: bodyRows.slice(0, 30),
          totalRows: bodyRows.length,
        };
      });
    return {
      dialogOpen: activeDialog !== null,
      heading: headingText,
      headings,
      tables,
      controls: items,
    };
  });
  const url = current.url();
  return {
    url,
    title: await current.title(),
    route: parseAppRoute(url),
    heading,
    dialogOpen,
    headings,
    tables,
    text,
    textTruncated,
    controls,
  };
}

export async function navigateWebApp(
  route: AppRoute,
  query?: Readonly<Record<string, string>>,
): Promise<{ url: string; title: string }> {
  const current = await ensurePage();
  await current.goto(buildAppUrl(route, query), {
    waitUntil: "domcontentloaded",
  });
  await settleUi(current);
  await current.locator("#main-content h1").waitFor({ state: "attached" });
  await settleUi(current);
  return { url: current.url(), title: await current.title() };
}

export async function waitForWebApp(
  condition: WebAppWaitCondition,
  value: string,
  timeoutSeconds: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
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
  return await inspectWebApp();
}

export async function clickWebApp(
  role: TargetRole,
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
  const current = await ensurePage();
  const target = await resolveTarget(current, role, name, occurrence);
  if (role === "link") {
    const href = await target.getAttribute("href");
    if (href && new URL(href, current.url()).origin !== APP_ORIGIN) {
      throw new Error("The MCP browser can only follow links that stay inside the SpoolSync app.");
    }
  }
  await target.click();
  await settleUi(current);
  return await inspectWebApp();
}

export async function fillWebApp(
  label: string,
  value: string,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await current.getByLabel(label, { exact: true }).nth(occurrence).fill(value);
  await settleUi(current);
  return await inspectWebApp();
}

export async function setWebAppCheckbox(
  label: string,
  checked: boolean,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  const checkbox = current.getByLabel(label, { exact: true }).nth(occurrence);
  if (checked) await checkbox.check();
  else await checkbox.uncheck();
  await settleUi(current);
  return await inspectWebApp();
}

export async function selectWebAppOption(
  label: string,
  optionLabel: string,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await current
    .getByLabel(label, { exact: true })
    .nth(occurrence)
    .selectOption({ label: optionLabel });
  await settleUi(current);
  return await inspectWebApp();
}

export async function uploadWebAppFiles(filePaths: string[]): Promise<{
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
  const current = await ensurePage();
  const labelPicker = current.getByLabel("Choose inventory export files", {
    exact: true,
  });
  const fallbackPicker = current.locator('#main-content input[type="file"][multiple]').first();
  if (!(await labelPicker.count()) && !(await fallbackPicker.count())) {
    await current.goto(buildAppUrl("load"), { waitUntil: "domcontentloaded" });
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
  const page = await inspectWebApp();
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
  buttonName: string,
  occurrence: number,
): Promise<{
  filename: string;
  path: string;
  page: Awaited<ReturnType<typeof inspectWebApp>>;
}> {
  const current = await ensurePage();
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
  return { filename, path: savedPath, page: await inspectWebApp() };
}

export async function screenshotWebApp(
  options: {
    fullPage?: boolean;
    role?: TargetRole;
    name?: string;
    occurrence?: number;
  } = {},
): Promise<Buffer> {
  const current = await ensurePage();
  if (options.role && options.name) {
    const target = await resolveTarget(
      current,
      options.role,
      options.name,
      options.occurrence ?? 0,
    );
    return await target.screenshot();
  }
  return await current.screenshot({ fullPage: options.fullPage ?? true });
}

export async function pressKeyWebApp(key: string): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await current.keyboard.press(key);
  await settleUi(current);
  return await inspectWebApp();
}

export async function loadSampleWebApp(): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await current.goto(buildAppUrl("load", { sample: "1" }), {
    waitUntil: "domcontentloaded",
  });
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
  return await inspectWebApp();
}

export async function closeWebBrowser(): Promise<{ closed: boolean }> {
  const current = browser;
  browser = undefined;
  page = undefined;
  if (!current) return { closed: false };
  await current.close();
  return { closed: true };
}

async function resolveTarget(
  current: Page,
  role: TargetRole,
  name: string,
  occurrence: number,
): Promise<Locator> {
  const targets = current.getByRole(role, { name, exact: true });
  if (occurrence >= (await targets.count())) {
    throw new Error(`No ${role} named "${name}" exists at occurrence ${occurrence}.`);
  }
  return targets.nth(occurrence);
}

/** Count and read the text of controls or regions without clicking them. */
export async function queryWebApp(
  role: TargetRole | "heading" | "table" | "dialog" | "region",
  name: string | undefined,
  limit: number,
): Promise<{
  count: number;
  matches: Array<{ name: string; text: string; visible: boolean }>;
}> {
  const current = await ensurePage();
  const targets = current.getByRole(role, name ? { name, exact: true } : {});
  const count = await targets.count();
  const matches: Array<{ name: string; text: string; visible: boolean }> = [];
  for (let index = 0; index < Math.min(count, limit); index++) {
    const target = targets.nth(index);
    matches.push({
      name: (await target.getAttribute("aria-label")) ?? name ?? "",
      text: (await target.innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 500),
      visible: await target.isVisible(),
    });
  }
  return { count, matches };
}

export async function hoverWebApp(
  role: TargetRole,
  name: string,
  occurrence: number,
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await (await resolveTarget(current, role, name, occurrence)).hover();
  await settleUi(current);
  return await inspectWebApp();
}

export async function scrollWebApp(
  target: { role: TargetRole; name: string; occurrence: number } | { direction: "top" | "bottom" },
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  if ("direction" in target) {
    await current.evaluate((direction) => {
      window.scrollTo({
        top: direction === "top" ? 0 : document.documentElement.scrollHeight,
      });
    }, target.direction);
  } else {
    await (
      await resolveTarget(current, target.role, target.name, target.occurrence)
    ).scrollIntoViewIfNeeded();
  }
  await settleUi(current);
  return await inspectWebApp();
}

/** Type into the focused element, one key at a time, for fields that react to key events. */
export async function typeWebApp(text: string): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  await current.keyboard.type(text);
  await settleUi(current);
  return await inspectWebApp();
}

export async function dragWebApp(
  from: { role: TargetRole; name: string; occurrence: number },
  to: { role: TargetRole; name: string; occurrence: number },
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  const source = await resolveTarget(current, from.role, from.name, from.occurrence);
  const destination = await resolveTarget(current, to.role, to.name, to.occurrence);
  await source.dragTo(destination);
  await settleUi(current);
  return await inspectWebApp();
}

export async function historyWebApp(
  action: "reload" | "back" | "forward",
): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  if (action === "reload") await current.reload({ waitUntil: "domcontentloaded" });
  else if (action === "back") await current.goBack({ waitUntil: "domcontentloaded" });
  else await current.goForward({ waitUntil: "domcontentloaded" });
  await current.locator("#main-content h1").waitFor({ state: "attached" });
  await settleUi(current);
  return await inspectWebApp();
}

const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1280, height: 800 },
} as const;

/**
 * Resize the tab and/or switch prefers-color-scheme / reduced motion to test responsive layouts and
 * themes.
 */
export async function configureWebApp(options: {
  viewport?: keyof typeof VIEWPORTS | { width: number; height: number };
  colorScheme?: "light" | "dark";
  reducedMotion?: boolean;
}): Promise<WebAppSnapshot> {
  const current = await ensurePage();
  if (options.viewport) {
    await current.setViewportSize(
      typeof options.viewport === "string" ? VIEWPORTS[options.viewport] : options.viewport,
    );
  }
  if (options.colorScheme !== undefined || options.reducedMotion !== undefined) {
    await current.emulateMedia({
      ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
      ...(options.reducedMotion !== undefined
        ? { reducedMotion: options.reducedMotion ? "reduce" : "no-preference" }
        : {}),
    });
  }
  await settleUi(current);
  return await inspectWebApp();
}

/**
 * Console errors/warnings, uncaught exceptions, failed requests and HTTP errors since the tab
 * opened.
 */
export async function diagnosticsWebApp(clear: boolean): Promise<{ entries: DiagnosticEntry[] }> {
  await ensurePage();
  const entries = [...diagnostics];
  if (clear) diagnostics.length = 0;
  return { entries };
}
