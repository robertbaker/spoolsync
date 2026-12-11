/** Vendored by the Starwind CLI. You own this file in your project. */

import CollapsiblePanel from "./CollapsiblePanel.svelte";
import CollapsibleRoot from "./CollapsibleRoot.svelte";
import CollapsibleTrigger from "./CollapsibleTrigger.svelte";
const Collapsible = { Root: CollapsibleRoot, Trigger: CollapsibleTrigger, Panel: CollapsiblePanel };
export { Collapsible, CollapsibleRoot, CollapsibleTrigger, CollapsiblePanel };
export default Collapsible;
export type { CollapsibleOpenChangeDetails } from "@starwind-ui/runtime";
export type { ButtonChildProps, ButtonChildPayload } from "../button/ButtonRoot.svelte";
