/** Vendored by the Starwind CLI. You own this file in your project. */

import AlertDialogBackdrop from "./AlertDialogBackdrop.svelte";
import AlertDialogClose from "./AlertDialogClose.svelte";
import AlertDialogDescription from "./AlertDialogDescription.svelte";
import AlertDialogPopup from "./AlertDialogPopup.svelte";
import AlertDialogPortal from "./AlertDialogPortal.svelte";
import AlertDialogRoot from "./AlertDialogRoot.svelte";
import AlertDialogTitle from "./AlertDialogTitle.svelte";
import AlertDialogTrigger from "./AlertDialogTrigger.svelte";
import AlertDialogViewport from "./AlertDialogViewport.svelte";

const AlertDialog = {
  Root: AlertDialogRoot,
  Trigger: AlertDialogTrigger,
  Portal: AlertDialogPortal,
  Backdrop: AlertDialogBackdrop,
  Viewport: AlertDialogViewport,
  Popup: AlertDialogPopup,
  Title: AlertDialogTitle,
  Description: AlertDialogDescription,
  Close: AlertDialogClose,
};

export {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogPopup,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
  AlertDialogTrigger,
  AlertDialogViewport,
};

export default AlertDialog;
export { __useAlertDialogControl } from "./AlertDialogRoot.svelte";
export type { ButtonChildProps, ButtonChildPayload } from "../button/ButtonRoot.svelte";

export type {
  AlertDialogCloseCompleteDetails,
  AlertDialogOpenChangeDetails,
} from "@starwind-ui/runtime";
