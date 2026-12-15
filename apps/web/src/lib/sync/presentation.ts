import { h, notice, showToast } from "~/scripts/dom";

export function button(
  label: string,
  onClick: () => void,
  variant: "primary" | "outline" = "outline",
  attrs: Record<string, string> = {},
): HTMLButtonElement {
  const classes =
    variant === "primary"
      ? "rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
      : "rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50";
  const element = h("button", { type: "button", class: classes, ...attrs }, label);
  element.addEventListener("click", onClick);
  return element;
}

export function download(filename: string, content: string | Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  showToast(`Downloaded ${filename}`, "success");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function reportExportError(status: HTMLElement, error: unknown): void {
  status.replaceChildren(
    notice(
      "error",
      "Could not export inventory",
      h("p", { class: "mt-1" }, error instanceof Error ? error.message : String(error)),
    ),
  );
}
