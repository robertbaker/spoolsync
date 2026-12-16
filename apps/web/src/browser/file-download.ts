import { h } from "@spoolsync/web-shared/browser/dom-elements";
import { showToast } from "@spoolsync/web-shared/browser/notifications";
import { t } from "@spoolsync/web-shared/i18n";

export function download(filename: string, content: string | Uint8Array, type: string): void {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  showToast(t("app.toast.downloaded", { filename }), "success");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
