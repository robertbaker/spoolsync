<script lang="ts">
  let {
    name,
    size = 22,
  }: {
    name:
      | "inventory"
      | "sync"
      | "health"
      | "settings"
      | "search"
      | "compare"
      | "insights"
      | "workshop"
      | "organize"
      | "share";
    size?: number;
  } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.65"
  stroke-linecap="round"
  stroke-linejoin="round"
  style="flex-shrink: 0"
  aria-hidden="true"
>
  {#if name === "inventory"}
    <path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5" />
  {:else if name === "sync"}
    <path
      d="M20 7v4h-4M4 17v-4h4M4.9 9a7.5 7.5 0 0 1 12.4-3.1L20 9M4 15l2.7 3.1A7.5 7.5 0 0 0 19.1 15"
    />
  {:else if name === "health"}
    <path d="M2 12h5l3-8 4 16 3-8h5" />
  {:else if name === "settings"}
    <path
      d="m10 3-.6 2.5-2 .9-2.3-1.2-2 3.5 1.8 1.8v3l-1.8 1.8 2 3.5 2.3-1.2 2 .9.6 2.5h4l.6-2.5 2-.9 2.3 1.2 2-3.5-1.8-1.8v-3l1.8-1.8-2-3.5-2.3 1.2-2-.9L14 3h-4Z"
    />
    <circle cx="12" cy="12" r="3" />
  {:else if name === "insights"}
    <path d="M4 20V10m6 10V4m6 16v-7m5 7H3" />
  {:else if name === "workshop"}
    <path
      d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5 2.5-2.5Z"
    />
  {:else if name === "organize"}
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <path d="M3 7v10m18-10v10" />
  {:else if name === "share"}
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4" />
  {:else if name === "search"}
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m16 16 5 5" />
  {:else}
    <path d="M3 7h17m-5-5 5 5-5 5m6 5H4m5-5-5 5 5 5" />
  {/if}
</svg>
