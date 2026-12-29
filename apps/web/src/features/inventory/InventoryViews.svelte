<script lang="ts">
  import { isTypingTarget } from "@spoolsync/web-shared/features/keyboard-shortcuts/shortcuts";

  import { AlertDialog } from "../../components/starwind-primitives/alert-dialog";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import {
    EMPTY_VIEW,
    MAX_VIEW_NAME,
    VIEW_GROUPS,
    viewGroupLabel,
    addView,
    cycleView,
    deleteView,
    describeSettings,
    parseGrams,
    readViews,
    renameView,
    SAVED_VIEWS_KEY,
    sameSettings,
    saveViews,
    updateView,
    type SavedView,
    type ViewGroup,
    type ViewResult,
    type ViewSettings,
  } from "./saved-views";
  import { insightLabel, inventoryShareUrl, supportedInsight } from "./view-routes";

  let {
    current,
    onApply,
    onClear,
    canClear,
  }: {
    /** The table's filters, sort and grouping now. */
    current: ViewSettings;
    onApply: (settings: ViewSettings) => void;
    onClear: () => void;
    canClear: boolean;
  } = $props();

  let views = $state<SavedView[]>(readViews());
  let selectedId = $state("");
  let name = $state("");
  let status = $state("");
  let minText = $state("");
  let maxText = $state("");
  let rangeError = $state("");
  let confirmingDelete = $state(false);
  let select = $state<HTMLSelectElement>();
  let nameInput = $state<HTMLInputElement>();
  let rangeFocused = $state(false);

  const selected = $derived(views.find((view) => view.id === selectedId));
  const modified = $derived(selected !== undefined && !sameSettings(selected, current));
  const isEmpty = $derived(!canClear && sameSettings(current, EMPTY_VIEW));
  const minInvalid = $derived(parseGrams(minText) === "invalid");
  const maxInvalid = $derived(parseGrams(maxText) === "invalid");

  // The weight boxes follow the table unless the visitor is typing in them.
  $effect.pre(() => {
    const min = current.minGrams === null ? "" : String(current.minGrams);
    const max = current.maxGrams === null ? "" : String(current.maxGrams);
    if (!rangeFocused) {
      minText = min;
      maxText = max;
    }
  });

  /**
   * The list as stored now. Another tab may have changed it since this one last looked, so every
   * change starts from here and is merged by id and name rather than overwriting the whole list.
   */
  function fresh(): SavedView[] {
    views = readViews();
    return views;
  }

  function onStorage(event: StorageEvent): void {
    if (event.key === null || event.key === SAVED_VIEWS_KEY) views = readViews();
  }

  /** Saves the list and reports `message`, unless storage refused it and the view is not kept. */
  function persist(message: string): void {
    status = saveViews(views) ? message : tr("views.saveFailed");
  }

  /** Applies a view, noting a narrowing filter this screen does not offer. */
  function apply(settings: ViewSettings, message: string): void {
    onApply(settings);
    const dropped = settings.insight !== null && !supportedInsight(settings);
    status = dropped
      ? tr("views.dropped", { message, filter: insightLabel(settings.insight!) })
      : message;
  }

  function finish(result: ViewResult, message: string): void {
    if (!result.ok) {
      status = result.error;
      nameInput?.focus();
      return;
    }
    views = result.views;
    selectedId = result.view.id;
    name = result.view.name;
    persist(message);
  }

  function choose(id: string): void {
    selectedId = id;
    rangeError = "";
    const view = selected;
    if (!view) {
      name = "";
      status = "";
      return;
    }
    name = view.name;
    apply(
      view,
      tr("views.applied", { name: view.name, description: describeSettings(view, insightLabel) }),
    );
  }

  function applyRange(): void {
    const low = parseGrams(minText);
    const high = parseGrams(maxText);
    if (low === "invalid" || high === "invalid") {
      rangeError = tr("views.badRange");
      return;
    }
    rangeError = "";
    onApply({ ...current, minGrams: low, maxGrams: high });
  }

  function remove(): void {
    const view = selected;
    if (!view) return;
    views = deleteView(fresh(), view.id);
    selectedId = "";
    name = "";
    persist(tr("views.deleted", { name: view.name }));
    select?.focus();
  }

  function clear(): void {
    onClear();
    rangeError = "";
    status = tr("views.cleared");
  }

  async function share(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inventoryShareUrl(location.href, current));
      status = tr("views.linkCopied");
    } catch {
      status = tr("views.linkFailed");
    }
  }

  // [ and ] step through the saved views (with "current filters" as one stop), outside text fields.
  function cycle(event: KeyboardEvent): void {
    if ((event.key !== "[" && event.key !== "]") || event.ctrlKey || event.metaKey || event.altKey)
      return;
    if (event.defaultPrevented || isTypingTarget(document.activeElement)) return;
    if (!views.length || document.querySelector("dialog[open], [data-sw-alert-dialog-popup]"))
      return;
    event.preventDefault();
    choose(cycleView(views, selectedId, event.key === "]" ? 1 : -1));
  }

  /** Lets the screen apply a shared link and clear the chosen view, so it is not shown as modified. */
  export function announceShared(settings: ViewSettings): void {
    selectedId = "";
    name = "";
    rangeError = "";
    apply(
      settings,
      tr("views.appliedShared", { description: describeSettings(settings, insightLabel) }),
    );
  }
</script>

<svelte:document onkeydown={cycle} />
<svelte:window onstorage={onStorage} />

<div class="views">
  <div class="views-row">
    <label class="field">
      <span>{tr("views.view")}</span>
      <select
        bind:this={select}
        value={selectedId}
        onchange={(event) => choose(event.currentTarget.value)}
        aria-keyshortcuts="[ ]"
      >
        <option value="">{views.length ? tr("views.current") : tr("views.none")}</option>
        {#each views as view (view.id)}
          <option value={view.id}>{view.name}</option>
        {/each}
      </select>
    </label>
    <label class="field grow">
      <span>{tr("views.name")}</span>
      <input
        bind:this={nameInput}
        type="text"
        maxlength={MAX_VIEW_NAME}
        placeholder={tr("views.namePlaceholder")}
        bind:value={name}
      />
    </label>
  </div>
  <div class="view-actions">
    <ButtonRoot
      class="button secondary"
      onclick={() =>
        finish(addView(fresh(), name, current), tr("views.saved", { name: name.trim() }))
      }
    >
      {tr("views.save")}
    </ButtonRoot>
    <ButtonRoot
      class="button secondary"
      disabled={!selected || !modified}
      onclick={() =>
        selected &&
        finish(
          updateView(fresh(), selected.id, current),
          tr("views.updated", { name: selected.name }),
        )
      }
    >
      {tr("views.update")}
    </ButtonRoot>
    <ButtonRoot
      class="button secondary"
      disabled={!selected}
      onclick={() =>
        selected &&
        finish(renameView(fresh(), selected.id, name), tr("views.renamed", { name: name.trim() }))
      }
    >
      {tr("views.rename")}
    </ButtonRoot>
    <AlertDialog.Root bind:open={confirmingDelete}>
      <AlertDialog.Trigger class="button secondary" disabled={!selected}>
        {tr("views.delete")}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>
              {tr("views.deleteTitle", { name: selected?.name ?? "" })}
            </AlertDialog.Title>
            <AlertDialog.Description>{tr("views.deleteHint")}</AlertDialog.Description>
            <div class="alert-dialog-actions">
              <AlertDialog.Close class="button secondary">{tr("views.keep")}</AlertDialog.Close>
              <AlertDialog.Close class="button" onclick={remove}>
                {tr("views.deleteConfirm")}
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  </div>

  <fieldset class="views-row more-filters">
    <legend>{tr("views.more")}</legend>
    <label class="field">
      <span>{tr("views.atLeast")}</span>
      <input
        type="text"
        class="grams"
        inputmode="decimal"
        placeholder={tr("views.min")}
        value={minText}
        aria-invalid={minInvalid}
        aria-describedby={minInvalid ? "view-range-error" : undefined}
        oninput={(event) => {
          minText = event.currentTarget.value;
          applyRange();
        }}
        onfocus={() => (rangeFocused = true)}
        onblur={() => (rangeFocused = false)}
      />
    </label>
    <label class="field">
      <span>{tr("views.atMost")}</span>
      <input
        type="text"
        class="grams"
        inputmode="decimal"
        placeholder={tr("views.max")}
        value={maxText}
        aria-invalid={maxInvalid}
        aria-describedby={maxInvalid ? "view-range-error" : undefined}
        oninput={(event) => {
          maxText = event.currentTarget.value;
          applyRange();
        }}
        onfocus={() => (rangeFocused = true)}
        onblur={() => (rangeFocused = false)}
      />
    </label>
    <label class="field">
      <span>{tr("views.group")}</span>
      <select
        value={current.group}
        onchange={(event) => onApply({ ...current, group: event.currentTarget.value as ViewGroup })}
      >
        {#each VIEW_GROUPS as group (group)}
          <option value={group}>{viewGroupLabel(group)}</option>
        {/each}
      </select>
    </label>
  </fieldset>
  <p id="view-range-error" class="error" role="alert">{rangeError}</p>
  <div class="view-actions">
    <ButtonRoot class="button secondary" disabled={isEmpty} onclick={clear}>
      {tr("app.inv.clearFilters")}
    </ButtonRoot>
    <ButtonRoot class="button secondary" onclick={share}>{tr("views.copyLink")}</ButtonRoot>
  </div>
  <p class="status" role="status">{status}</p>
  {#if selected && modified}
    <p class="status">{tr("views.unsaved", { name: selected.name })}</p>
  {/if}
  <p class="hint">
    {tr("views.keysBefore")} <kbd>[</kbd> {tr("views.keysOr")} <kbd>]</kbd> {tr("views.keysAfter")}
  </p>
</div>

<style>
  .views {
    display: grid;
    gap: 12px;
  }
  .views-row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 12px;
    margin: 0;
    padding: 0;
    border: 0;
    min-inline-size: 0;
  }
  .view-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, max-content));
    gap: 8px;
  }
  .view-actions :global(.button) {
    justify-content: center;
  }
  @media (max-width: 540px) {
    .view-actions {
      grid-template-columns: 1fr 1fr;
    }
    .view-actions :global(.button) {
      inline-size: 100%;
    }
  }
  .more-filters {
    margin-block-start: 4px;
  }
  @media (max-width: 540px) {
    .grams {
      inline-size: 100%;
    }
    .more-filters select {
      inline-size: 100%;
    }
    .more-filters .field {
      flex: 1 1 7rem;
    }
  }
  legend {
    padding: 0;
    margin-block-end: 6px;
    font-size: 13px;
    font-weight: 650;
    color: var(--ink);
  }
  .field {
    display: grid;
    gap: 4px;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 600;
    min-inline-size: 0;
  }
  .field.grow {
    flex: 1 1 220px;
  }
  .field input,
  .field select {
    min-block-size: 38px;
    max-inline-size: 100%;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    padding-block: 0.4rem;
    padding-inline-start: 10px;
    font-size: 13.5px;
    font-weight: 400;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .field input:hover,
  .field select:hover {
    border-color: var(--line-strong);
  }
  .field input {
    padding-inline-end: 10px;
  }
  .grams {
    inline-size: 9rem;
    font-variant-numeric: tabular-nums;
  }
  .field.grow input {
    inline-size: 100%;
  }
  .field input:focus-visible,
  .field select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  .field input[aria-invalid="true"] {
    border-color: var(--danger);
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-size: 13px;
  }
  .error:empty,
  .status:empty {
    display: none;
  }
  .status,
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }
  kbd {
    padding: 0 5px;
    border: 1px solid var(--line-strong);
    border-radius: 4px;
    font-family: inherit;
    font-size: 12px;
  }
</style>
