<!-- Vendored by the Starwind CLI. You own this file in your project. -->
<script lang="ts">
  import { type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type Props = Omit<HTMLAttributes<HTMLParagraphElement>, "children"> & {
    children?: Snippet;
    ref?: (element: HTMLParagraphElement | null) => void;
  };
  let { children, ref, ...rest }: Props = $props();
  import { createRefAttachment as createAttachRef } from "../_internal/ref-attachment.js";
  const attachRef = createAttachRef<HTMLParagraphElement>(() => ref);
</script>

<p {...rest} data-sw-alert-dialog-description="" data-sw-part="description" {@attach attachRef}>
  {@render children?.()}
</p>
