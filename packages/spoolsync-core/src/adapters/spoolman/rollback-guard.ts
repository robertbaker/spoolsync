import { FIELD_LABELS } from "../../core/comparison/fields";
import { strictValuesEqual } from "../../core/comparison/record-edits";
import type { FieldChange } from "../../core/model";
import { spoolmanToCommon } from "./map";
import type { SpoolmanSpool } from "./schema";
import type { SpoolmanWriteClient } from "./write-client";

/** Read again at this spool's write boundary, including when earlier spools in the batch took time. */
export async function loadGuardedRollbackSpool(
  client: SpoolmanWriteClient,
  expected: readonly Pick<FieldChange, "field" | "from">[],
  snapshot: SpoolmanSpool,
): Promise<SpoolmanSpool> {
  const fresh = client.getSpool
    ? await client.getSpool(snapshot.id)
    : (await client.listSpools({ allowArchived: true })).find(({ id }) => id === snapshot.id);
  if (!fresh) throw new Error(`Spool #${snapshot.id} is no longer in Spoolman.`);
  const current = spoolmanToCommon(fresh);
  const changed = expected
    .filter(({ field, from }) => !strictValuesEqual(current[field], from))
    .map(({ field }) => FIELD_LABELS[field]);
  if (changed.length)
    throw new Error(
      `${changed.join(", ")} changed after the rollback was reviewed. Review this spool again.`,
    );
  if (fresh.filament.id !== snapshot.filament.id)
    throw new Error(
      "The spool’s filament changed while starting the rollback. Review this spool again.",
    );
  return fresh;
}
