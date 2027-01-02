<script lang="ts">
  import { STORAGE_TEMPLATES, type StorageType } from "@spoolsync/core/workflow";
  import { untrack } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import { ToggleRoot } from "../../components/starwind-primitives/toggle";
  import { tr } from "../../i18n";

  const BUILTIN_DRY = ["TPU", "TPE", "PA", "Nylon", "PVA", "BVOH", "PC"] as const;
  const BUILTIN_DRY_SET = new Set(BUILTIN_DRY.map((item) => item.toUpperCase()));
  const DRY_PRESETS = ["PETG", "ABS", "ASA", "HIPS", "PP"] as const;
  const DRY_PRESET_SET = new Set<string>(DRY_PRESETS);

  let {
    types,
    custom,
    units,
    dryMaterials = [],
    onAddStorage,
    onSaveType,
    onRemoveType,
    onTemplate,
    onUpdateDryMaterials,
  }: {
    types: readonly StorageType[];
    custom: readonly StorageType[];
    units: readonly string[];
    dryMaterials?: readonly string[];
    onAddStorage: (name: string, type: StorageType) => boolean;
    onSaveType: (type: StorageType) => boolean;
    onRemoveType: (name: string) => void;
    onTemplate: (id: string) => void;
    onUpdateDryMaterials?: (materials: string[]) => void;
  } = $props();

  const ARRANGEMENTS = [{ id: "shelf" }, { id: "boxes" }, { id: "bin" }] as const;

  let template = $state(STORAGE_TEMPLATES[0]!.id);
  let name = $state("");
  let typeName = $state("Shelf");
  /** The chosen type's size, editable for this one unit. */
  let size = $state(untrack(() => ({ ...types[0]! })));
  let draft = $state<StorageType>({ name: "", arrangement: "shelf", tiers: 3, rows: 1, slots: 10 });
  let customDryInput = $state("");

  const activeDry = $derived(
    new Set(dryMaterials.map((item) => item.trim().toUpperCase()).filter(Boolean)),
  );
  const customDry = $derived(
    [...activeDry].filter((item) => !DRY_PRESET_SET.has(item) && !BUILTIN_DRY_SET.has(item)),
  );

  function commitDry(next: Iterable<string>): void {
    const clean = new Set<string>();
    for (const raw of next) {
      const token = raw.trim().toUpperCase().slice(0, 32);
      if (token && !BUILTIN_DRY_SET.has(token)) clean.add(token);
    }
    onUpdateDryMaterials?.([...clean]);
  }

  function toggleDry(material: string): void {
    const next = new Set(activeDry);
    if (next.has(material)) next.delete(material);
    else next.add(material);
    commitDry(next);
  }

  function addCustomDry(event: SubmitEvent): void {
    event.preventDefault();
    const tokens = customDryInput
      .split(/[,;\s]+/)
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean);
    if (!tokens.length) return;
    commitDry([...activeDry, ...tokens]);
    customDryInput = "";
  }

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
    if (type.arrangement === "bin") return tr("app.org.desc.bin", { count: type.slots });
    if (type.arrangement === "boxes") return tr("app.org.desc.boxes", { count: type.slots });
    return tr("app.org.desc.shelf", { tiers: type.tiers, rows: type.rows, slots: type.slots });
  }
</script>

<form
  onsubmit={(event) => {
    event.preventDefault();
    onTemplate(template);
  }}
>
  <label>
    {tr("app.org.template")}
    <select bind:value={template}>
      {#each STORAGE_TEMPLATES as item (item.id)}
        <option value={item.id}>{item.label}</option>
      {/each}
    </select>
  </label>
  <ButtonRoot type="submit" class="button secondary">{tr("app.org.useTemplate")}</ButtonRoot>
  <p>{tr("app.org.templateHint")}</p>
</form>

<form onsubmit={addStorage}>
  <label>
    {tr("app.org.storageName")}<input
      type="text"
      list="organize-units"
      bind:value={name}
      required
    />
  </label>
  <datalist id="organize-units">
    {#each units as unit (unit)}<option value={unit}></option>{/each}
  </datalist>
  <label>
    {tr("app.org.storageType")}
    <select bind:value={typeName} onchange={chooseType}>
      {#each types as type (type.name)}<option value={type.name}>{type.name}</option>{/each}
    </select>
  </label>
  {#if size.arrangement === "shelf"}
    <label>
      {tr("app.org.tiers")}<input
        type="number"
        inputmode="numeric"
        min="1"
        max="100"
        bind:value={size.tiers}
      />
    </label>
    <label>
      {tr("app.org.rows")}<input
        type="number"
        inputmode="numeric"
        min="1"
        max="26"
        bind:value={size.rows}
      />
    </label>
    <label>
      {tr("app.org.perRow")}<input
        type="number"
        inputmode="numeric"
        min="1"
        max="100"
        bind:value={size.slots}
      />
    </label>
  {:else}
    <label>
      {size.arrangement === "boxes" ? tr("app.org.boxes") : tr("app.org.holds")}<input
        type="number"
        inputmode="numeric"
        min="1"
        max="100"
        bind:value={size.slots}
      />
    </label>
  {/if}
  <ButtonRoot type="submit" class="button secondary">{tr("app.org.addResize")}</ButtonRoot>
</form>

<div class="dry-materials">
  <div class="dry-head">
    <span class="dry-title">{tr("app.org.dryMaterials")}</span>
    <span class="dry-builtin">{tr("app.org.dryBuiltIn", { list: BUILTIN_DRY.join(", ") })}</span>
  </div>
  <div class="dry-chips" role="group" aria-label={tr("app.org.dryMaterials")}>
    {#each DRY_PRESETS as preset (preset)}
      <ToggleRoot
        class="dry-chip"
        pressed={activeDry.has(preset)}
        onPressedChange={() => toggleDry(preset)}
      >
        {preset}
      </ToggleRoot>
    {/each}
    {#each customDry as extra (extra)}
      <ButtonRoot
        type="button"
        class="dry-chip dry-chip--custom"
        aria-label={tr("app.org.removeDryMaterial", { name: extra })}
        onclick={() => toggleDry(extra)}
      >
        {extra} ×
      </ButtonRoot>
    {/each}
  </div>
  <form class="dry-form" onsubmit={addCustomDry}>
    <label>
      <span class="visually-hidden">{tr("app.org.dryCustomLabel")}</span>
      <input
        type="text"
        bind:value={customDryInput}
        placeholder={tr("app.org.dryCustomHint")}
        maxlength="64"
      />
    </label>
    <ButtonRoot type="submit" class="button secondary">{tr("app.org.dryAdd")}</ButtonRoot>
  </form>
</div>

<Collapsible.Root class="storage-types">
  <Collapsible.Trigger class="storage-types-trigger">{tr("app.org.ownTypes")}</Collapsible.Trigger>
  <Collapsible.Panel>
    <form onsubmit={saveType}>
      <label>
        {tr("app.org.typeName")}<input
          type="text"
          bind:value={draft.name}
          required
          maxlength="60"
        />
      </label>
      <label>
        {tr("app.org.arrangement")}
        <select bind:value={draft.arrangement}>
          {#each ARRANGEMENTS as item (item.id)}
            <option value={item.id}>{tr(`app.org.arr.${item.id}`)}</option>
          {/each}
        </select>
      </label>
      {#if draft.arrangement === "shelf"}
        <label>
          {tr("app.org.defTiers")}<input
            type="number"
            inputmode="numeric"
            min="1"
            max="100"
            bind:value={draft.tiers}
          />
        </label>
        <label>
          {tr("app.org.defRows")}<input
            type="number"
            inputmode="numeric"
            min="1"
            max="26"
            bind:value={draft.rows}
          />
        </label>
        <label>
          {tr("app.org.defPerRow")}<input
            type="number"
            inputmode="numeric"
            min="1"
            max="100"
            bind:value={draft.slots}
          />
        </label>
      {:else}
        <label>
          {draft.arrangement === "boxes" ? tr("app.org.defBoxes") : tr("app.org.defHolds")}<input
            type="number"
            inputmode="numeric"
            min="1"
            max="100"
            bind:value={draft.slots}
          />
        </label>
      {/if}
      <ButtonRoot type="submit" class="button secondary">{tr("app.org.saveType")}</ButtonRoot>
    </form>
    {#if custom.length}
      <ul>
        {#each custom as type (type.name)}
          <li>
            {type.name}: {describe(type)}
            <ButtonRoot
              class="button secondary"
              aria-label={tr("app.org.removeType", { name: type.name })}
              onclick={() => onRemoveType(type.name)}
            >
              {tr("app.org.remove")}
            </ButtonRoot>
          </li>
        {/each}
      </ul>
    {/if}
  </Collapsible.Panel>
</Collapsible.Root>

<style>
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px;
    margin-top: 16px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  label {
    display: grid;
    gap: 5px;
    min-inline-size: 0;
    font-size: 12px;
    font-weight: 650;
    color: var(--ink);
  }
  @media (max-width: 480px) {
    form:not(.dry-form) > label {
      flex: 1 1 8rem;
    }
    form:not(.dry-form) > label :is(input, select) {
      inline-size: 100%;
    }
  }
  input,
  select {
    min-height: 38px;
    width: 10.5rem;
    padding-block: 0.4rem;
    padding-inline-start: 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  input {
    padding-inline-end: 11px;
  }
  input:hover:not(:focus),
  select:hover:not(:focus) {
    border-color: color-mix(in oklab, var(--ink) 35%, var(--line-strong));
  }
  input:focus-visible,
  select:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  input:user-invalid {
    border-color: var(--danger);
  }
  input[type="number"] {
    width: 6.2rem;
    font-variant-numeric: tabular-nums;
  }
  p {
    flex-basis: 100%;
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.45;
  }
  :global(.storage-types) {
    margin-top: 14px;
    font-size: 13px;
  }
  :global(.storage-types-trigger) {
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent-text);
    cursor: pointer;
    font: inherit;
    font-weight: 650;
    padding: 5px 8px;
    margin-inline-start: -8px;
    text-align: start;
    transition: background-color 140ms var(--ease-out);
  }
  :global(.storage-types-trigger:hover) {
    background: var(--accent-soft);
  }
  :global(.storage-types-trigger:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  ul {
    margin: 10px 0 0;
    padding: 0 14px;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    padding-block: 8px;
    border-block-end: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
  li:last-child {
    border-block-end: 0;
  }
  .dry-materials {
    display: grid;
    gap: 10px;
    margin-top: 16px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  .dry-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 12px;
  }
  .dry-title {
    font-size: 13px;
    font-weight: 680;
    color: var(--ink);
  }
  .dry-builtin {
    font-size: 12px;
    color: var(--muted);
  }
  .dry-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  :global(.dry-chip) {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 4px 11px;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    background: var(--paper);
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: var(--shadow-xs);
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }
  :global(.dry-chip:hover) {
    border-color: var(--primary);
    color: var(--ink);
  }
  :global(.dry-chip:focus-visible) {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  :global(.dry-chip[aria-pressed="true"]),
  :global(.dry-chip--custom) {
    border-color: color-mix(in oklab, var(--primary) 55%, var(--line));
    background: var(--accent-soft);
    color: var(--accent-text);
    font-weight: 680;
  }
  .dry-form {
    margin-top: 0;
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
  }
  .dry-form input {
    width: 13rem;
    max-inline-size: 100%;
    min-height: 36px;
  }
</style>
