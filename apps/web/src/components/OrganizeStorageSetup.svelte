<script lang="ts">
  import { untrack } from "svelte";
  import { STORAGE_TEMPLATES, type StorageType } from "@spoolsync/core/workflow";
  import { ButtonRoot } from "./starwind-primitives/button";
  import { Collapsible } from "./starwind-primitives/collapsible";

  let {
    types,
    custom,
    units,
    onAddStorage,
    onSaveType,
    onRemoveType,
    onTemplate,
  }: {
    types: readonly StorageType[];
    custom: readonly StorageType[];
    units: readonly string[];
    onAddStorage: (name: string, type: StorageType) => boolean;
    onSaveType: (type: StorageType) => boolean;
    onRemoveType: (name: string) => void;
    onTemplate: (id: string) => void;
  } = $props();

  const ARRANGEMENTS = [
    { id: "shelf", label: "Tiers and rows" },
    { id: "boxes", label: "Numbered boxes" },
    { id: "bin", label: "One open bin" },
  ] as const;

  let template = $state(STORAGE_TEMPLATES[0]!.id);
  let name = $state("");
  let typeName = $state("Shelf");
  /** The chosen type's size, editable for this one unit. */
  let size = $state(untrack(() => ({ ...types[0]! })));
  let draft = $state<StorageType>({ name: "", arrangement: "shelf", tiers: 3, rows: 1, slots: 10 });

  function chooseType(): void {
    const type = types.find((item) => item.name === typeName);
    if (type) size = { ...type };
  }

  function addStorage(event: SubmitEvent): void {
    event.preventDefault();
    if (onAddStorage(name, { ...size })) name = "";
  }

  function saveType(event: SubmitEvent): void {
    event.preventDefault();
    if (!onSaveType({ ...draft })) return;
    typeName = draft.name.trim();
    size = { ...draft, name: typeName };
    draft.name = "";
  }

  function describe(type: StorageType): string {
    if (type.arrangement === "bin") return `open bin, holds ${type.slots}`;
    if (type.arrangement === "boxes") return `${type.slots} boxes`;
    return `${type.tiers} tiers × ${type.rows} rows × ${type.slots}`;
  }
</script>

<form onsubmit={(event) => {
  event.preventDefault();
  onTemplate(template);
}}>
  <label>Start from a template
    <select bind:value={template}>
      {#each STORAGE_TEMPLATES as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
    </select>
  </label>
  <ButtonRoot type="submit" class="button secondary">Use template</ButtonRoot>
  <p>Replaces your storage units. Blank slate also clears assigned places. Undo brings them back.</p>
</form>

<form onsubmit={addStorage}>
  <label>Storage name<input type="text" list="organize-units" bind:value={name} required /></label>
  <datalist id="organize-units">{#each units as unit (unit)}<option value={unit}></option>{/each}</datalist>
  <label>Storage type
    <select bind:value={typeName} onchange={chooseType}>
      {#each types as type (type.name)}<option value={type.name}>{type.name}</option>{/each}
    </select>
  </label>
  {#if size.arrangement === "shelf"}
    <label>Tiers<input type="number" min="1" max="100" bind:value={size.tiers} /></label>
    <label>Rows<input type="number" min="1" max="26" bind:value={size.rows} /></label>
    <label>Spools per row<input type="number" min="1" max="100" bind:value={size.slots} /></label>
  {:else}
      <label>{size.arrangement === "boxes" ? "Boxes" : "Spools it holds"}<input type="number" min="1" max="100" bind:value={size.slots} /></label>
  {/if}
  <ButtonRoot type="submit" class="button secondary">Add or resize</ButtonRoot>
</form>

<Collapsible.Root class="storage-types">
  <Collapsible.Trigger class="storage-types-trigger">Your own storage types</Collapsible.Trigger>
  <Collapsible.Panel>
    <form onsubmit={saveType}>
      <label>Type name<input type="text" bind:value={draft.name} required maxlength="60" /></label>
      <label>Arrangement
        <select bind:value={draft.arrangement}>
          {#each ARRANGEMENTS as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
        </select>
      </label>
      {#if draft.arrangement === "shelf"}
        <label>Default tiers<input type="number" min="1" max="100" bind:value={draft.tiers} /></label>
        <label>Default rows<input type="number" min="1" max="26" bind:value={draft.rows} /></label>
        <label>Default spools per row<input type="number" min="1" max="100" bind:value={draft.slots} /></label>
      {:else}
        <label>{draft.arrangement === "boxes" ? "Default boxes" : "Default spools it holds"}<input type="number" min="1" max="100" bind:value={draft.slots} /></label>
      {/if}
      <ButtonRoot type="submit" class="button secondary">Save type</ButtonRoot>
    </form>
    {#if custom.length}
      <ul>
        {#each custom as type (type.name)}
          <li>
            {type.name}: {describe(type)}
            <ButtonRoot class="button secondary" aria-label={`Remove type ${type.name}`}
              onclick={() => onRemoveType(type.name)}>Remove</ButtonRoot>
          </li>
        {/each}
      </ul>
    {/if}
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  form { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; margin-top: 18px; }
  label { display: grid; gap: 4px; font-size: 12px; }
  input, select { min-height: 38px; width: 10rem; padding: 0 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); }
  input[type="number"] { width: 6rem; }
  p { flex-basis: 100%; margin: 0; color: var(--muted); font-size: 12px; }
  :global(.storage-types) { margin-top: 14px; font-size: 13px; }
  :global(.storage-types-trigger) { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; font-weight: 600; padding: 4px 0; text-align: start; }
  :global(.storage-types-trigger:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 4px; }
  ul { padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 10px; padding-block: 4px; }
</style>
