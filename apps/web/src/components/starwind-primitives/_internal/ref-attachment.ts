/** Vendored by the Starwind CLI. You own this file in your project. */

import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";

export function createRefAttachment<
  Element extends EventTarget,
  PublicElement extends Element = Element,
>(readRef: () => ((element: PublicElement | null) => void) | undefined): Attachment<Element> {
  return (element) => {
    const callback = readRef();
    untrack(() => callback?.(element as PublicElement));
    return () => untrack(() => callback?.(null));
  };
}
