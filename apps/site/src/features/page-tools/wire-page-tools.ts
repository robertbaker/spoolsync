/**
 * Wires the changelog button with a tiny listener that loads the dialog on first use. A failed load
 * (for example a chunk that cannot be fetched offline) is forgotten so the next click tries again.
 */
export function wireLazyTools(): void {
  let pending: Promise<typeof import("../changelog/changelog-dialog")> | undefined;
  const load = () => {
    pending ??= import("../changelog/changelog-dialog").catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };

  for (const trigger of document.querySelectorAll<HTMLElement>("[data-open-changelog]"))
    trigger.addEventListener("click", () =>
      load().then(
        (module) => void module.openChangelog(trigger.dataset["version"] ?? ""),
        () => undefined,
      ),
    );
}
