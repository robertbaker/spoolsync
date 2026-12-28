<script lang="ts">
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
  import { untrack } from "svelte";

  import { syncUserInvalidAria } from "../../browser/user-invalid-aria";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";

  let {
    group,
    session,
    onChange,
  }: {
    group: SpoolGroup;
    session: Pick<SyncSession, "applyBulkEdit" | "bulkEdits" | "clearBulkEdit">;
    onChange: () => void;
  } = $props();

  const fields = ["remainingWeight", "location"] as const;
  type EditableField = (typeof fields)[number];
  const label = (field: EditableField) =>
    field === "remainingWeight" ? tr("app.edit.remaining") : tr("app.field.location");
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
    const patch =
      field === "remainingWeight" ? { remainingWeight: grams } : { location: location.trim() };
    const changed = session.applyBulkEdit(
      [group.id],
      patch,
      tr("app.edit.act", { field: label(field) }),
    );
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
              <input
                type="number"
                inputmode="decimal"
                bind:value={grams}
                min="0"
                max={MAX_EDIT_GRAMS}
                step="0.1"
                required
                aria-describedby={`edit-${field}-sources`}
                {@attach syncUserInvalidAria}
              />
            {:else}
              <input
                type="text"
                bind:value={location}
                maxlength={BULK_EDIT_LIMITS.location}
                required
                aria-describedby={`edit-${field}-sources`}
                {@attach syncUserInvalidAria}
              />
            {/if}
          </label>
          <div class="edit-actions">
            <ButtonRoot class="button outline" type="submit">
              {field === "remainingWeight"
                ? tr("app.edit.stageWeight")
                : tr("app.edit.stageLocation")}
            </ButtonRoot>
            {#if edits?.[field] !== undefined}
              <ButtonRoot class="button secondary" onclick={() => remove(field)}>
                {field === "remainingWeight"
                  ? tr("app.edit.removeWeight")
                  : tr("app.edit.removeLocation")}
              </ButtonRoot>
            {/if}
          </div>
          <small id={`edit-${field}-sources`}>
            {tr("app.edit.current")}
            {sources
              .map(
                (source) =>
                  `${SOURCE_LABELS[source]} · ${formatValue(field, group.members[source]?.[field] ?? null)}`,
              )
              .join(", ")}
          </small>
        </form>
      {/if}
    {/each}
    <p class="edit-status" role="status">{status}</p>
  </section>
{/if}

<style>
  .spool-edits {
    border-block-start: 1px solid var(--line);
    margin-block-start: 1.15rem;
    padding-block-start: 1rem;
  }

  h3 {
    margin: 0 0 0.35rem;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  p,
  small {
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }

  p {
    margin: 0;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem 0.75rem;
    margin-block: 0.75rem 0;
    padding: 0.85rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-subtle);
    box-shadow: var(--shadow-xs);
    transition: border-color 140ms var(--ease-out);
  }

  form:hover {
    border-color: var(--line-strong);
  }

  form + form {
    margin-block-start: 0.55rem;
  }

  label {
    display: grid;
    gap: 0.3rem;
    flex: 1 1 145px;
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 640;
  }

  input {
    inline-size: 100%;
    min-block-size: 40px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-elevated);
    color: var(--ink);
    font-variant-numeric: tabular-nums;
    padding-inline: 0.7rem;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }

  input:hover {
    border-color: color-mix(in oklab, var(--primary) 42%, var(--line-strong));
  }

  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--ring),
      var(--shadow-xs);
  }

  input:user-invalid {
    border-color: var(--danger);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--danger) 20%, transparent);
  }

  small {
    flex-basis: 100%;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .edit-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .edit-status {
    margin: 0;
    color: var(--success);
    font-size: 12.5px;
    font-weight: 600;
  }

  .edit-status:not(:empty) {
    display: inline-flex;
    align-items: center;
    margin-block-start: 0.6rem;
    border: 1px solid color-mix(in oklab, var(--success) 28%, transparent);
    border-radius: var(--radius-sm);
    corner-shape: squircle;
    background: color-mix(in oklab, var(--success) 10%, var(--paper));
    padding: 0.3rem 0.65rem;
  }
</style>
