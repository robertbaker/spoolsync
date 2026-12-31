import { downloadBlob } from "@r5industries/shared/browser";
import { showToast } from "@spoolsync/web-shared/browser/notifications";
import { t } from "@spoolsync/web-shared/i18n";

export function download(filename: string, content: string | Uint8Array, type: string): void {
  downloadBlob(new Blob([content as BlobPart], { type }), filename);
  showToast(t("app.toast.downloaded", { filename }), "success");
}
