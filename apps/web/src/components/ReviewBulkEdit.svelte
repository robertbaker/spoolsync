<script lang="ts">
  import {
    BULK_EDIT_LIMITS,
    describeBulkEdit,
    editReachesGroup,
    servicesSupporting,
  } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import type { SyncSession } from "~/scripts/sync/session";
  import { bulkEditFromForm, bulkEditResult } from "~/scripts/sync/bulk-edit-form";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let { session, revision, open = $bindable(false), shownIds, matchingIds, onSelection, onChange }: {
    session: SyncSession;
    /** Bumped by the parent after every change or selection, so the counts stay current. */
    revision: number;
    /** While open, the spool list shows a box to tick each group. */
    open?: boolean;
    /** Groups on the current page of the list. */
    shownIds: readonly string[];
    /** Every group matching the filter and search, including unshown pages. */
    matchingIds: readonly string[];
    onSelection: () => void;
    onChange: () => void;
  } = $props();

  let location = $state("");
  let clearLocation = $state(false);
  let note = $state("");
  let clearNote = $state(false);
  let tag = $state("");
  let status = $state("");
  let error = $state(false);

  const counts = $derived.by(() => {
    void revision;
    return { selected: session.selected().size, edited: session.bulkEdits().size };
  });

  function supportText(key: "location" | "note" | "tag"): string {
    const services = servicesSupporting(key).filter((source) => session.loaded.has(source));
    return services.length
      ? `Written to ${services.map((source) => SOURCE_LABELS[source]).join(", ")}.`
      : "None of the loaded services you can write to stores this.";
  }

  function select(ids: readonly string[], on: boolean): void {
    session.setSelected(ids, on);
    onSelection();
  }

  function report(message: string, failed = false): void {
    status = message;
    error = failed;
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    const result = bulkEditFromForm({ location, clearLocation, note, clearNote, tag });
    if ("error" in result) return report(result.error, true);
    const ids = [...session.selected()];
    if (!ids.length) return report(bulkEditResult(0, 0), true);
    const changed = session.applyBulkEdit(ids, result.patch, `bulk edit: ${describeBulkEdit(result.patch)}`);
    const unreachable = session.match.groups.filter(
      (group) => session.selected().has(group.id) && !editReachesGroup(group, result.patch),
    ).length;
    report(bulkEditResult(changed, ids.length) +
      (unreachable ? ` ${unreachable} of them have no service that can store it, so they will not change.` : ""));
    onChange();
  }

  function removeFromSelected(): void {
    const ids = [...session.selected()];
    if (!ids.length) return report(bulkEditResult(0, 0), true);
    const cleared = session.clearBulkEdit(ids, undefined, "removing bulk edits");
    report(cleared
      ? `Removed bulk edits from ${cleared} ${cleared === 1 ? "spool" : "spools"}.`
      : "None of the selected spools had a bulk edit.");
    onChange();
  }

  function clearAll(): void {
    const cleared = session.clearBulkEdit([...session.bulkEdits().keys()], undefined, "clearing all bulk edits");
    report(cleared
      ? `Removed bulk edits from ${cleared} ${cleared === 1 ? "spool" : "spools"}.`
      : "There are no bulk edits to remove.");
    onChange();
  }
</script>

<Collapsible.Root class="bulk-edit" bind:open data-print="hide">
  <Collapsible.Trigger class="bulk-edit-trigger">Bulk edit</Collapsible.Trigger>
  <Collapsible.Panel class="bulk-body">
    <p>Tick spools in the list, then set a location, a note, or a tag on all of them. Leave a box empty to leave that field alone. Edits appear in the plan preview, where you can leave them out.</p>
    <div class="button-row selection-row" role="group" aria-label="Bulk edit selection">
      <ButtonRoot class="button secondary" disabled={!shownIds.length} onclick={() => select(shownIds, true)}>Select shown</ButtonRoot>
      <ButtonRoot class="button secondary" disabled={!matchingIds.length} onclick={() => select(matchingIds, true)}>Select all matching</ButtonRoot>
      <ButtonRoot class="button secondary" disabled={!counts.selected} onclick={() => select([...session.selected()], false)}>Clear selection</ButtonRoot>
      <span class="count" aria-live="polite">{counts.selected} selected</span>
    </div>
    <form onsubmit={submit}>
      <div class="fields">
        <div class="field">
          <label for="bulk-edit-location">Location</label>
          <input id="bulk-edit-location" type="text" bind:value={location} maxlength={BULK_EDIT_LIMITS.location}
            autocomplete="off" enterkeyhint="done" aria-describedby="bulk-edit-location-hint" />
          <small id="bulk-edit-location-hint">{supportText("location")}</small>
          <label class="check"><input type="checkbox" bind:checked={clearLocation} /> Clear location</label>
        </div>
        <div class="field">
          <label for="bulk-edit-note">Note (replaces the existing note)</label>
          <textarea id="bulk-edit-note" rows="2" bind:value={note} maxlength={BULK_EDIT_LIMITS.note}
            aria-describedby="bulk-edit-note-hint"></textarea>
          <small id="bulk-edit-note-hint">{supportText("note")}</small>
          <label class="check"><input type="checkbox" bind:checked={clearNote} /> Clear note</label>
        </div>
        <div class="field">
          <label for="bulk-edit-tag">Tag (added to the note as #tag)</label>
          <input id="bulk-edit-tag" type="text" bind:value={tag} maxlength={BULK_EDIT_LIMITS.tag} autocomplete="off"
            autocapitalize="none" spellcheck="false" enterkeyhint="done" aria-describedby="bulk-edit-tag-hint" />
          <small id="bulk-edit-tag-hint">Services keep no separate tags, so it is stored in the note once. {supportText("tag")}</small>
        </div>
      </div>
      <div class="button-row">
        <ButtonRoot class="button" type="submit" disabled={!counts.selected}>Add edit to selected</ButtonRoot>
        <ButtonRoot class="button secondary" disabled={!counts.selected} onclick={removeFromSelected}>Remove edits from selected</ButtonRoot>
        <ButtonRoot class="button secondary" disabled={!counts.edited} onclick={clearAll}>Clear all bulk edits</ButtonRoot>
      </div>
    </form>
    <p>{counts.edited ? `${counts.edited} ${counts.edited === 1 ? "spool has" : "spools have"} a bulk edit in the plan.` : "No bulk edits in the plan."}</p>
    <p class="bulk-status" class:error role="status">{status}</p>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.bulk-edit) { margin-block-start:14px; border:1px solid var(--line); border-radius:12px; corner-shape:squircle; background:var(--paper); }
  :global(.bulk-edit-trigger) { width:100%; border:0; border-radius:12px; background:transparent; color:inherit; min-block-size:44px; display:flex; align-items:center; justify-content:space-between; padding:0 14px; cursor:pointer; font:inherit; font-size:14px; font-weight:650; text-align:start; }
  :global(.bulk-edit-trigger:focus-visible) { outline:2px solid var(--primary); outline-offset:2px; }
  :global(.bulk-body) { display:grid; gap:12px; border-block-start:1px solid var(--line); padding:14px; }
  p, small { margin:0; color:var(--muted); font-size:12px; line-height:1.5; }
  .selection-row { align-items:center; }
  .count { color:var(--muted); font-size:13px; }
  form { display:grid; gap:12px; }
  .fields { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap:14px; }
  .field { display:grid; align-content:start; gap:5px; }
  .field > label:first-child { font-size:13px; font-weight:650; }
  input[type="text"], textarea { inline-size:100%; min-block-size:40px; border:1px solid var(--line-strong); border-radius:8px; background:var(--paper); color:var(--ink); padding:8px 10px; font:inherit; font-size:13px; }
  textarea { field-sizing:content; min-block-size:3lh; max-block-size:10lh; resize:vertical; }
  .check { display:flex; align-items:center; gap:7px; min-block-size:36px; font-size:13px; cursor:pointer; }
  .bulk-status:empty { display:none; }
  .bulk-status { color:var(--green); font-weight:600; font-size:13px; }
  .bulk-status.error { color:var(--danger); }
  @media (max-width:600px) { .button-row :global(.button) { flex:1 1 100%; } }
</style>
