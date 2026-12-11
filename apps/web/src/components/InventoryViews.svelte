<script lang="ts">
  import { isTypingTarget } from "~/scripts/shortcuts";
  import {
    EMPTY_VIEW,
    MAX_VIEW_NAME,
    VIEW_GROUPS,
    VIEW_GROUP_LABELS,
    addView,
    cycleView,
    deleteView,
    describeSettings,
    parseGrams,
    readViews,
    renameView,
    sameSettings,
    saveViews,
    updateView,
    type SavedView,
    type ViewGroup,
    type ViewResult,
    type ViewSettings,
  } from "~/lib/saved-views";
  import { insightLabel, inventoryShareUrl, supportedInsight } from "../lib/inventory-views";
  import { AlertDialog } from "./starwind-primitives/alert-dialog";
  import { ButtonRoot } from "./starwind-primitives/button";

  let { current, onApply }: {
    /** The table's filters, sort and grouping now. */
    current: ViewSettings;
    onApply: (settings: ViewSettings) => void;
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
  const isEmpty = $derived(sameSettings(current, EMPTY_VIEW));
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

  function persist(): void {
    if (!saveViews(views)) status = "Could not save views in this browser; they last until you leave the page.";
  }

  /** Applies a view, noting a narrowing filter this screen does not offer. */
  function apply(settings: ViewSettings, message: string): void {
    onApply(settings);
    const dropped = settings.insight !== null && !supportedInsight(settings);
    status = dropped ? `${message} The "${insightLabel(settings.insight!)}" filter is not available here, so it was left out.` : message;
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
    persist();
    status = message;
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
    apply(view, `Applied "${view.name}": ${describeSettings(view, insightLabel)}.`);
  }

  function applyRange(): void {
    const low = parseGrams(minText);
    const high = parseGrams(maxText);
    if (low === "invalid" || high === "invalid") {
      rangeError = "Enter weights as plain numbers of grams, from 0 up (or leave a box empty).";
      return;
    }
    rangeError = "";
    onApply({ ...current, minGrams: low, maxGrams: high });
  }

  function remove(): void {
    const view = selected;
    if (!view) return;
    views = deleteView(views, view.id);
    selectedId = "";
    name = "";
    persist();
    status = `Deleted "${view.name}".`;
    select?.focus();
  }

  function clear(): void {
    onApply(EMPTY_VIEW);
    rangeError = "";
    status = "Filters cleared.";
  }

  async function share(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inventoryShareUrl(location.href, current));
      status = "Link copied. Anyone who opens it sees these filters on their own inventory.";
    } catch {
      status = "Could not copy the link.";
    }
  }

  // [ and ] step through the saved views (with "current filters" as one stop), outside text fields.
  function cycle(event: KeyboardEvent): void {
    if ((event.key !== "[" && event.key !== "]") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.defaultPrevented || isTypingTarget(document.activeElement)) return;
    if (!views.length || document.querySelector("dialog[open], [data-sw-alert-dialog-popup]")) return;
    event.preventDefault();
    choose(cycleView(views, selectedId, event.key === "]" ? 1 : -1));
  }

  /** Lets the screen apply a shared link and clear the chosen view, so it is not shown as modified. */
  export function announceShared(settings: ViewSettings): void {
    selectedId = "";
    name = "";
    rangeError = "";
    apply(settings, `Applied a shared view: ${describeSettings(settings, insightLabel)}.`);
  }
</script>

<svelte:document onkeydown={cycle} />

<div class="views">
  <div class="views-row">
    <label class="field">
      <span>View</span>
      <select bind:this={select} value={selectedId} onchange={(event) => choose(event.currentTarget.value)} aria-keyshortcuts="[ ]">
        <option value="">{views.length ? "Current filters" : "No saved views yet"}</option>
        {#each views as view (view.id)}
          <option value={view.id}>{view.name}</option>
        {/each}
      </select>
    </label>
    <label class="field grow">
      <span>View name</span>
      <input bind:this={nameInput} type="text" maxlength={MAX_VIEW_NAME} placeholder="e.g. PLA under 200 g" bind:value={name} />
    </label>
  </div>
  <div class="button-row">
    <ButtonRoot class="button secondary" onclick={() => finish(addView(views, name, current), `Saved "${name.trim()}".`)}>Save as new view</ButtonRoot>
    <ButtonRoot class="button secondary" disabled={!selected || !modified} onclick={() => selected && finish(updateView(views, selected.id, current), `Updated "${selected.name}".`)}>Update view</ButtonRoot>
    <ButtonRoot class="button secondary" disabled={!selected} onclick={() => selected && finish(renameView(views, selected.id, name), `Renamed to "${name.trim()}".`)}>Rename</ButtonRoot>
    <AlertDialog.Root bind:open={confirmingDelete}>
      <AlertDialog.Trigger class="button secondary" disabled={!selected}>Delete</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>Delete the view "{selected?.name}"?</AlertDialog.Title>
            <AlertDialog.Description>The saved filters and sort are removed. Your inventory is not changed.</AlertDialog.Description>
            <div class="alert-dialog-actions">
              <AlertDialog.Close class="button secondary">Keep view</AlertDialog.Close>
              <AlertDialog.Close class="button" onclick={remove}>Delete view</AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  </div>

  <fieldset class="views-row">
    <legend>More filters</legend>
    <label class="field">
      <span>Left at least (g)</span>
      <input
        type="text"
        class="grams"
        inputmode="decimal"
        placeholder="min"
        bind:value={minText}
        aria-invalid={minInvalid}
        aria-describedby={minInvalid ? "view-range-error" : undefined}
        oninput={applyRange}
        onfocus={() => rangeFocused = true}
        onblur={() => rangeFocused = false}
      />
    </label>
    <label class="field">
      <span>Left at most (g)</span>
      <input
        type="text"
        class="grams"
        inputmode="decimal"
        placeholder="max"
        bind:value={maxText}
        aria-invalid={maxInvalid}
        aria-describedby={maxInvalid ? "view-range-error" : undefined}
        oninput={applyRange}
        onfocus={() => rangeFocused = true}
        onblur={() => rangeFocused = false}
      />
    </label>
    <label class="field">
      <span>Group spools</span>
      <select value={current.group} onchange={(event) => onApply({ ...current, group: event.currentTarget.value as ViewGroup })}>
        {#each VIEW_GROUPS as group (group)}
          <option value={group}>{VIEW_GROUP_LABELS[group]}</option>
        {/each}
      </select>
    </label>
  </fieldset>
  <p id="view-range-error" class="error" role="alert">{rangeError}</p>
  <div class="button-row">
    <ButtonRoot class="button secondary" disabled={isEmpty} onclick={clear}>Clear filters</ButtonRoot>
    <ButtonRoot class="button secondary" onclick={share}>Copy link</ButtonRoot>
  </div>
  <p class="status" role="status">{status}</p>
  {#if selected && modified}<p class="status">"{selected.name}" has unsaved changes.</p>{/if}
  <p class="hint">Press <kbd>[</kbd> or <kbd>]</kbd> outside a text box to step through saved views.</p>
</div>

<style>
  .views { display:grid; gap:12px; }
  .views-row { display:flex; flex-wrap:wrap; align-items:end; gap:10px 12px; margin:0; padding:0; border:0; min-inline-size:0; }
  legend { padding:0; margin-block-end:6px; font-size:13px; font-weight:650; color:var(--ink); }
  .field { display:grid; gap:4px; color:var(--muted); font-size:12.5px; font-weight:600; min-inline-size:0; }
  .field.grow { flex:1 1 220px; }
  .field input, .field select { min-block-size:40px; max-inline-size:100%; border:1px solid var(--line-strong); border-radius:8px; background:var(--canvas); color:var(--ink); padding:0 10px; font-size:14px; font-weight:400; }
  .grams { inline-size:9rem; }
  .field.grow input { inline-size:100%; }
  .field input:focus-visible, .field select:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
  .field input[aria-invalid="true"] { border-color:var(--danger); }
  .error { margin:0; color:var(--danger); font-size:13px; }
  .error:empty, .status:empty { display:none; }
  .status, .hint { margin:0; color:var(--muted); font-size:13px; line-height:1.45; }
  kbd { padding:0 5px; border:1px solid var(--line-strong); border-radius:4px; font-family:inherit; font-size:12px; }
</style>
