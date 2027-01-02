<script lang="ts">
  import {
    BULK_EDIT_LIMITS,
    describeBulkEdit,
    editReachesGroup,
    servicesSupporting,
  } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import type { SyncSession } from "@spoolsync/core/workflow";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { tr } from "../../i18n";
  import { bulkEditFromForm, bulkEditResult } from "./bulk-edit-form";

  let {
    session,
    revision,
    open = $bindable(false),
    shownIds,
    matchingIds,
    onSelection,
    onChange,
  }: {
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
      ? tr("app.bulk.writtenTo", {
          services: services.map((source) => SOURCE_LABELS[source]).join(", "),
        })
      : tr("app.bulk.noService");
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
    const changed = session.applyBulkEdit(
      ids,
      result.patch,
      tr("app.bulk.act.edit", { edit: describeBulkEdit(result.patch) }),
    );
    const unreachable = session.match.groups.filter(
      (group) => session.selected().has(group.id) && !editReachesGroup(group, result.patch),
    ).length;
    report(
      bulkEditResult(changed, ids.length) +
        (unreachable ? ` ${tr("app.bulk.unreachable", { count: unreachable })}` : ""),
    );
    onChange();
  }

  function removeFromSelected(): void {
    const ids = [...session.selected()];
    if (!ids.length) return report(bulkEditResult(0, 0), true);
    const cleared = session.clearBulkEdit(ids, undefined, tr("app.bulk.act.remove"));
    report(cleared ? tr("app.bulk.removed", { count: cleared }) : tr("app.bulk.noneSelected"));
    onChange();
  }

  function clearAll(): void {
    const cleared = session.clearBulkEdit(
      [...session.bulkEdits().keys()],
      undefined,
      tr("app.bulk.act.clear"),
    );
    report(cleared ? tr("app.bulk.removed", { count: cleared }) : tr("app.bulk.noneToRemove"));
    onChange();
  }
</script>

<Collapsible.Root class="bulk-edit" bind:open data-print="hide">
  <Collapsible.Trigger class="bulk-edit-trigger">{tr("app.bulk.title")}</Collapsible.Trigger>
  <Collapsible.Panel class="bulk-body">
    <p>{tr("app.bulk.intro")}</p>
    <div class="button-row selection-row" role="group" aria-label={tr("app.bulk.selection")}>
      <ButtonRoot
        class="button secondary"
        disabled={!shownIds.length}
        onclick={() => select(shownIds, true)}
      >
        {tr("app.bulk.selectShown")}
      </ButtonRoot>
      <ButtonRoot
        class="button secondary"
        disabled={!matchingIds.length}
        onclick={() => select(matchingIds, true)}
      >
        {tr("app.bulk.selectAll")}
      </ButtonRoot>
      <ButtonRoot
        class="button secondary"
        disabled={!counts.selected}
        onclick={() => select([...session.selected()], false)}
      >
        {tr("app.bulk.clearSel")}
      </ButtonRoot>
      <span class="count" aria-live="polite">
        {tr("app.bulk.selectedCount", { count: counts.selected })}
      </span>
    </div>
    <form onsubmit={submit}>
      <div class="fields">
        <div class="field">
          <label for="bulk-edit-location">{tr("app.field.location")}</label>
          <input
            id="bulk-edit-location"
            type="text"
            bind:value={location}
            maxlength={BULK_EDIT_LIMITS.location}
            autocomplete="off"
            enterkeyhint="done"
            aria-describedby="bulk-edit-location-hint"
          />
          <small id="bulk-edit-location-hint">{supportText("location")}</small>
          <label class="check">
            <input type="checkbox" bind:checked={clearLocation} /> {tr("app.bulk.clearLocation")}
          </label>
        </div>
        <div class="field">
          <label for="bulk-edit-note">{tr("app.bulk.note")}</label>
          <textarea
            id="bulk-edit-note"
            rows="2"
            bind:value={note}
            maxlength={BULK_EDIT_LIMITS.note}
            aria-describedby="bulk-edit-note-hint"
          ></textarea>
          <small id="bulk-edit-note-hint">{supportText("note")}</small>
          <label class="check">
            <input type="checkbox" bind:checked={clearNote} /> {tr("app.bulk.clearNote")}
          </label>
        </div>
        <div class="field">
          <label for="bulk-edit-tag">{tr("app.bulk.tag")}</label>
          <input
            id="bulk-edit-tag"
            type="text"
            bind:value={tag}
            maxlength={BULK_EDIT_LIMITS.tag}
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="done"
            aria-describedby="bulk-edit-tag-hint"
          />
          <small id="bulk-edit-tag-hint">{tr("app.bulk.tagHint")} {supportText("tag")}</small>
        </div>
      </div>
      <div class="button-row">
        <ButtonRoot class="button" type="submit" disabled={!counts.selected}>
          {tr("app.bulk.add")}
        </ButtonRoot>
        <ButtonRoot
          class="button secondary"
          disabled={!counts.selected}
          onclick={removeFromSelected}
        >
          {tr("app.bulk.removeSel")}
        </ButtonRoot>
        <ButtonRoot class="button secondary" disabled={!counts.edited} onclick={clearAll}>
          {tr("app.bulk.clearAll")}
        </ButtonRoot>
      </div>
    </form>
    <p>{counts.edited ? tr("app.bulk.count", { count: counts.edited }) : tr("app.bulk.none")}</p>
    <p class="bulk-status" class:error role="status">{status}</p>
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  :global(.bulk-edit) {
    margin-block-start: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    overflow: clip;
  }
  :global(.bulk-edit-trigger) {
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--ink);
    min-block-size: 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    cursor: pointer;
    font: inherit;
    font-size: 13.5px;
    font-weight: 660;
    text-align: start;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.bulk-edit-trigger::after) {
    content: "";
    flex: none;
    inline-size: 7px;
    block-size: 7px;
    border-inline-end: 2px solid var(--muted);
    border-block-end: 2px solid var(--muted);
    rotate: 45deg;
    translate: 0 -2px;
    transition: rotate 160ms var(--ease-out);
  }
  :global(.bulk-edit-trigger[data-state="open"]) {
    background: var(--surface-subtle);
  }
  :global(.bulk-edit-trigger[data-state="open"]::after) {
    rotate: 225deg;
    translate: 0 2px;
  }
  :global(.bulk-edit-trigger:hover) {
    background: var(--surface-subtle);
  }
  :global(.bulk-edit-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  :global(.bulk-body) {
    display: grid;
    gap: 14px;
    border-block-start: 1px solid var(--line);
    padding: 16px;
  }
  p,
  small {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.5;
  }
  .selection-row {
    align-items: center;
    gap: 8px;
  }
  .count {
    margin-inline-start: auto;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 3px 10px;
    color: var(--ink);
    font-size: 12px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  form {
    display: grid;
    gap: 14px;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
    gap: 14px;
  }
  .field {
    display: grid;
    align-content: start;
    gap: 6px;
  }
  .field > label:first-child {
    font-size: 12.5px;
    font-weight: 660;
    color: var(--ink);
  }
  input[type="checkbox"] {
    inline-size: 16px;
    block-size: 16px;
    accent-color: var(--primary);
  }
  input[type="text"],
  textarea {
    inline-size: 100%;
    min-block-size: 38px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding: 8px 11px;
    font: inherit;
    font-size: 13px;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  input[type="text"]:hover,
  textarea:hover {
    border-color: var(--line-strong);
  }
  input[type="text"]:focus-visible,
  textarea:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  textarea {
    field-sizing: content;
    min-block-size: 3lh;
    max-block-size: 10lh;
    resize: vertical;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 7px;
    min-block-size: 34px;
    font-size: 12.5px;
    color: var(--muted);
    cursor: pointer;
  }
  .bulk-status:empty {
    display: none;
  }
  .bulk-status {
    color: var(--success);
    font-weight: 620;
    font-size: 13px;
  }
  .bulk-status.error {
    color: var(--danger);
  }
  @media (max-width: 600px) {
    .button-row :global(.button) {
      flex: 1 1 100%;
    }
  }
</style>
