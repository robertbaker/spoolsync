<script lang="ts">
  import { tr } from "../../i18n";
  import { untrack } from "svelte";
  import {
    BULK_EDIT_LIMITS,
    formatValue,
    MAX_EDIT_GRAMS,
    type BulkEditKey,
  } from "@spoolsync/core/core/compare";
  import type { SpoolGroup } from "@spoolsync/core/core/match";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { spoolEditSources } from "@spoolsync/core/workflow";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { syncUserInvalidAria } from "../../browser/user-invalid-aria";

  let { group, session, onChange }: {
    group: SpoolGroup;
    session: Pick<SyncSession, "applyBulkEdit" | "bulkEdits" | "clearBulkEdit">;
    onChange: () => void;
  } = $props();

  const fields = ["remainingWeight", "location"] as const;
  type EditableField = (typeof fields)[number];
  const label = (field: EditableField) => field === "remainingWeight" ? tr("app.edit.remaining") : tr("app.field.location");
  const destinations = $derived(fields.map((field) => spoolEditSources(group, field)));

  const staged = untrack(() => session.bulkEdits().get(group.id));
  let grams = $state<number | undefined>(staged?.remainingWeight);
  let location = $state(staged?.location ?? "");
  let status = $state("");
  let revision = $state(0);
  const edits = $derived.by(() => {
    void revision;
    return session.bulkEdits().get(group.id);
  });

  function stage(event: SubmitEvent, field: EditableField): void {
    event.preventDefault();
    const invalid =
      field === "remainingWeight"
        ? typeof grams !== "number" || !Number.isFinite(grams)
        : !location.trim();
    if (invalid) {
      status = tr(field === "remainingWeight" ? "app.edit.enterWeight" : "app.edit.enterLocation");
      return;
    }
    const patch = field === "remainingWeight" ? { remainingWeight: grams } : { location: location.trim() };
    const changed = session.applyBulkEdit([group.id], patch, tr("app.edit.act", { field: label(field) }));
    status = changed ? tr("app.edit.staged", { field: label(field) }) : tr("app.edit.already");
    revision++;
    if (changed) onChange();
  }

  function remove(field: BulkEditKey): void {
    const changed = session.clearBulkEdit([group.id], [field]);
    if (field === "remainingWeight") grams = undefined;
    if (field === "location") location = "";
    status = tr("app.edit.removed");
    revision++;
    if (changed) onChange();
  }
</script>

{#if destinations.some((sources) => sources.length)}
  <section class="spool-edits" aria-labelledby="correct-spool">
    <h3 id="correct-spool">{tr("app.edit.title")}</h3>
    <p>{tr("app.edit.hint")}</p>
    {#each fields as field, index (field)}
      {@const sources = destinations[index] ?? []}
      {#if sources.length}
        <form onsubmit={(event) => stage(event, field)}>
          <label>
            {label(field)}
            {#if field === "remainingWeight"}
              <input type="number" inputmode="decimal" bind:value={grams} min="0" max={MAX_EDIT_GRAMS} step="0.1" required aria-describedby={`edit-${field}-sources`} {@attach syncUserInvalidAria} />
            {:else}
              <input type="text" bind:value={location} maxlength={BULK_EDIT_LIMITS.location} required aria-describedby={`edit-${field}-sources`} {@attach syncUserInvalidAria} />
            {/if}
          </label>
          <div class="edit-actions">
            <ButtonRoot class="button outline" type="submit">{field === "remainingWeight" ? tr("app.edit.stageWeight") : tr("app.edit.stageLocation")}</ButtonRoot>
            {#if edits?.[field] !== undefined}
              <ButtonRoot class="button secondary" onclick={() => remove(field)}>{field === "remainingWeight" ? tr("app.edit.removeWeight") : tr("app.edit.removeLocation")}</ButtonRoot>
            {/if}
          </div>
          <small id={`edit-${field}-sources`}>
            {tr("app.edit.current")}
            {sources.map((source) => `${SOURCE_LABELS[source]} · ${formatValue(field, group.members[source]?.[field] ?? null)}`).join(", ")}
          </small>
        </form>
      {/if}
    {/each}
    <p class="edit-status" role="status">{status}</p>
  </section>
{/if}

<style>
  .spool-edits { border-block-start:1px solid var(--line); margin-block-start:18px; padding-block-start:16px; }
  h3 { margin:0 0 6px; color:var(--muted); font-size:12.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
  p, small { color:var(--muted); font-size:13px; }
  p { margin:0; }
  form { display:flex; flex-wrap:wrap; align-items:end; gap:6px 12px; margin-block:12px 0; padding:12px; border:1px solid var(--line); border-radius:10px; background:var(--paper); }
  form + form { margin-block-start:8px; }
  label { display:grid; gap:4px; flex:1 1 145px; font-size:13px; font-weight:650; }
  input { width:100%; min-height:42px; border:1px solid var(--line-strong); border-radius:8px; background:var(--paper); color:var(--ink); padding:0 10px; }
  input:focus-visible { outline:2px solid var(--primary); outline-offset:1px; }
  input:user-invalid { border-color:var(--danger); }
  small { flex-basis:100%; }
  .edit-actions { display:flex; flex-wrap:wrap; gap:6px; }
  .edit-status { margin:0; color:var(--green); font-weight:600; }
  .edit-status:not(:empty) { margin-block-start:8px; }
</style>
