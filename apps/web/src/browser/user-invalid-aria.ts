/**
 * Keep `aria-invalid` synchronized with `:user-invalid` so screen readers do not announce empty
 * `required` fields as invalid before interaction.
 */
export function syncUserInvalidAria(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
): () => void {
  const sync = (): void => {
    let invalid = false;
    try {
      invalid = element.matches(":user-invalid");
    } catch {
      invalid = false;
    }
    element.setAttribute("aria-invalid", invalid ? "true" : "false");
  };

  const onInput = (): void => {
    if (element.hasAttribute("aria-invalid")) sync();
  };

  sync();
  element.addEventListener("blur", sync);
  element.addEventListener("change", sync);
  element.addEventListener("invalid", sync);
  element.addEventListener("input", onInput);

  return () => {
    element.removeEventListener("blur", sync);
    element.removeEventListener("change", sync);
    element.removeEventListener("invalid", sync);
    element.removeEventListener("input", onInput);
  };
}
