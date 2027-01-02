<!-- Vendored by the Starwind CLI. You own this file in your project. -->
<script lang="ts">
  import { type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type Props = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children?: Snippet;
    ref?: (element: HTMLDivElement | null) => void;
  };
  let { children, ref, ...rest }: Props = $props();
  import { createRefAttachment as createAttachRef } from "../_internal/ref-attachment.js";
  const attachRef = createAttachRef<HTMLDivElement>(() => ref);
</script>

<div
  {...rest}
  data-sw-alert-dialog-backdrop=""
  data-state="closed"
  hidden
  data-sw-part="backdrop"
  {@attach attachRef}
>
  {@render children?.()}
</div>
