<!-- Vendored by the Starwind CLI. You own this file in your project. -->
<script lang="ts">
  import { type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type Props = Omit<HTMLAttributes<HTMLHeadingElement>, "children"> & {
    children?: Snippet;
    ref?: (element: HTMLHeadingElement | null) => void;
  };
  let { children, ref, ...rest }: Props = $props();
  import { createRefAttachment as createAttachRef } from "../_internal/ref-attachment.js";
  const attachRef = createAttachRef<HTMLHeadingElement>(() => ref);
</script>

<h2 {...rest} data-sw-alert-dialog-title="" data-sw-part="title" {@attach attachRef}>
  {@render children?.()}
</h2>
