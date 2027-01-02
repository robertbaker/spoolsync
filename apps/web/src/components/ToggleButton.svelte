<script lang="ts">
  import { ToggleRoot } from "./starwind-primitives/toggle";

  let {
    label,
    pressed,
    onclick,
    disabled = false,
    count,
    button = $bindable(),
  }: {
    label: string;
    pressed: boolean;
    onclick: () => void;
    disabled?: boolean;
    count?: number;
    button?: HTMLButtonElement;
  } = $props();
  const countId = $props.id();
</script>

<ToggleRoot
  class="button secondary toggle"
  {pressed}
  aria-label={count === undefined ? undefined : label}
  aria-describedby={count === undefined ? undefined : countId}
  ref={(element: HTMLButtonElement | null) => {
    button = element ?? undefined;
  }}
  {disabled}
  onPressedChange={() => onclick()}
>
  {label}
  {#if count !== undefined}
    <span class="count" id={countId}>
      {count.toLocaleString()}<span class="sr-only">{count === 1 ? " result" : " results"}</span>
    </span>
  {/if}
</ToggleRoot>

<style>
  :global(.toggle[aria-pressed="true"]) {
    border-color: var(--primary);
    background: var(--accent-soft);
    color: var(--accent-text);
  }

  .count {
    min-inline-size: 2ch;
    padding-inline: 0.4em;
    border-radius: 999px;
    background: color-mix(in oklab, currentColor 10%, transparent);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
</style>
