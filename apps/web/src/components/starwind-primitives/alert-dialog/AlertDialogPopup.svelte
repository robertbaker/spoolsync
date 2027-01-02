<!-- Vendored by the Starwind CLI. You own this file in your project. -->
<script lang="ts">
  import { type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type Props = Omit<HTMLAttributes<HTMLDialogElement>, "children"> & {
    children?: Snippet;
    ref?: (element: HTMLDialogElement | null) => void;
  };
  let { children, ref, ...rest }: Props = $props();
  import { createRefAttachment as createAttachRef } from "../_internal/ref-attachment.js";
  const attachRef = createAttachRef<HTMLDialogElement>(() => ref);
</script>

<dialog
  {...rest}
  data-sw-alert-dialog-popup=""
  data-state="closed"
  role="alertdialog"
  data-sw-part="popup"
  {@attach attachRef}
>
  {@render children?.()}
</dialog>
