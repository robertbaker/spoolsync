<script lang="ts">
  import { serializeRollbackReport } from "@spoolsync/core/workflow";
  import type { RollbackReport } from "@spoolsync/core/workflow";

  import { download } from "../../browser/file-download";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let { rollbackId, attempts }: RollbackReport & { rollbackId: string } = $props();

  function exportReport(): void {
    download(
      `spoolsync-rollback-report-${rollbackId.slice(0, 8)}.json`,
      serializeRollbackReport(rollbackId, { attempts }),
      "application/json;charset=utf-8",
    );
  }
</script>

<ButtonRoot class="button secondary" onclick={exportReport}>
  {tr("app.rb.export")}
</ButtonRoot>
