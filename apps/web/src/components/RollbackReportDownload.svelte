<script lang="ts">
  import { download } from "~/scripts/sync/presentation";
  import { serializeRollbackReport } from "@spoolsync/core/workflow";
  import type { RollbackReport } from "@spoolsync/core/workflow";

  let { rollbackId, attempts }: RollbackReport & { rollbackId: string } = $props();

  function exportReport(): void {
    download(
      `spoolsync-rollback-report-${rollbackId.slice(0, 8)}.json`,
      serializeRollbackReport(rollbackId, { attempts }),
      "application/json;charset=utf-8",
    );
  }
</script>

<button class="button secondary" type="button" onclick={exportReport}>
  Export rollback report
</button>
