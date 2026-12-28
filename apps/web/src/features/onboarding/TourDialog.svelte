<script lang="ts">
  import { untrack } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { currentLocale, tr } from "../../i18n";
  import { shell } from "../shell/shell-state.svelte";
  import { TOUR_STEPS, tourStep } from "./tour";

  const HIGHLIGHT = "shell-tour-highlight";

  let dialog = $state<HTMLDialogElement>();
  let next = $state<HTMLButtonElement>();
  let highlighted: Element | null = null;
  let opener: Element | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const index = $derived(shell.tourStep);
  const step = $derived(index === null ? null : tourStep(index));
  const last = $derived(index === TOUR_STEPS.length - 1);

  $effect(() => {
    const current = index;
    if (!dialog) return;
    untrack(() => (current === null || !step ? finish() : show(current)));
  });

  $effect(() => () => {
    clearTimeout(timer);
    unhighlight();
  });

  function currentRoute(): string {
    return location.hash.slice(2).split("?")[0] || "inventory";
  }

  function show(position: number): void {
    const target = TOUR_STEPS[position];
    if (!target || !dialog) return;
    if (!dialog.open) {
      opener = document.activeElement;
      dialog.show();
    }
    unhighlight();
    if (currentRoute() !== target.route) location.hash = `/${target.route}`;
    clearTimeout(timer);
    // A route change moves focus to the new screen's heading first; highlight and focus after it.
    timer = setTimeout(() => {
      highlight(target.targets);
      next?.focus({ preventScroll: true });
    }, 120);
  }

  function finish(): void {
    clearTimeout(timer);
    unhighlight();
    if (dialog?.open) {
      dialog.close();
      const target = opener;
      opener = null;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    }
    if (shell.tourStep !== null) shell.tourStep = null;
  }

  function highlight(selectors: readonly string[]): void {
    unhighlight();
    for (const selector of selectors) {
      const match = [...document.querySelectorAll(selector)].find((element) =>
        element.checkVisibility(),
      );
      if (!match) continue;
      highlighted = match;
      match.classList.add(HIGHLIGHT);
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      match.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" });
      return;
    }
  }

  function unhighlight(): void {
    highlighted?.classList.remove(HIGHLIGHT);
    highlighted = null;
  }

  function goTo(position: number): void {
    shell.tourStep = position >= 0 && position < TOUR_STEPS.length ? position : null;
  }

  function keydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || shell.tourStep === null || event.defaultPrevented) return;
    // A modal dialog opened over the tour closes first.
    if (document.querySelector("dialog:modal")) return;
    event.preventDefault();
    shell.tourStep = null;
  }
</script>

<svelte:window onkeydown={keydown} />

<dialog bind:this={dialog} class="tour" aria-labelledby="tour-title" aria-describedby="tour-body">
  {#if step && index !== null}
    <p class="tour-position">
      {tr("app.tour.position", { current: index + 1, total: TOUR_STEPS.length })}
    </p>
    <h2 id="tour-title">{(currentLocale(), step.title)}</h2>
    <p id="tour-body">{(currentLocale(), step.body)}</p>
    <div class="tour-progress" aria-hidden="true">
      {#each TOUR_STEPS as tourItem, position (tourItem.id)}
        <span class:done={position <= index}></span>
      {/each}
    </div>
    <div class="tour-actions">
      <ButtonRoot class="tour-skip" onclick={() => (shell.tourStep = null)}>
        {tr("app.tour.skip")}
      </ButtonRoot>
      <div class="button-row">
        <ButtonRoot class="button secondary" disabled={index === 0} onclick={() => goTo(index - 1)}>
          {tr("app.tour.back")}
        </ButtonRoot>
        <ButtonRoot
          ref={(el) => {
            next = el ?? undefined;
          }}
          class="button"
          onclick={() => goTo(last ? -1 : index + 1)}
        >
          {last ? tr("app.tour.finish") : tr("app.tour.next")}
        </ButtonRoot>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .tour {
    position: fixed;
    z-index: 60;
    inset-inline: 0;
    inset-block: auto max(1.5rem, env(safe-area-inset-bottom, 0px));
    inline-size: min(28rem, calc(100% - 2rem));
    margin: 0 auto;
    border: 1px solid var(--line-strong);
    border-radius: 1rem;
    corner-shape: squircle;
    background: var(--paper);
    padding: 1.25rem;
    max-block-size: calc(100dvh - 7rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    color: var(--ink);
    box-shadow: 0 18px 50px color-mix(in oklab, var(--ink) 24%, transparent);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.2s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }

  .tour[open] {
    opacity: 1;
  }

  @starting-style {
    .tour[open] {
      opacity: 0;
    }
  }

  .tour-position {
    margin: 0;
    color: var(--accent-text);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  h2 {
    margin: 0.375rem 0 0;
    font-size: 1.25rem;
    font-weight: 750;
    letter-spacing: -0.02em;
  }

  #tour-body {
    margin: 0.5rem 0 0;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.55;
    text-wrap: pretty;
  }

  .tour-progress {
    display: flex;
    gap: 0.25rem;
    margin-block-start: 1rem;
  }

  .tour-progress span {
    flex: 1;
    block-size: 4px;
    border-radius: 999px;
    background: var(--secondary);
    transition: background-color 0.2s ease-out;
  }

  .tour-progress span.done {
    background: color-mix(in oklab, var(--primary) 45%, var(--secondary));
  }

  .tour-progress span:last-child.done,
  .tour-progress span.done:has(+ span:not(.done)) {
    background: var(--primary);
  }

  @media (max-width: 440px) {
    .tour-actions {
      flex-direction: column-reverse;
      align-items: stretch;
    }

    .tour-actions :global(.button-row > .button) {
      flex: 1;
    }
  }

  .tour-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-block-start: 1rem;
  }

  :global(.tour-skip) {
    min-block-size: 42px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    padding: 0 0.75rem;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 13.5px;
  }

  :global(.tour-skip:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  :global(.tour-skip:hover) {
    background: var(--secondary);
    color: var(--ink);
  }

  :global(.shell-tour-highlight) {
    outline: 2.5px solid var(--primary) !important;
    outline-offset: 3px;
    border-radius: var(--radius-md);
    box-shadow: 0 0 0 8px var(--ring);
  }

  @media (max-width: 767.98px) {
    .tour {
      inset-block-end: calc(5.75rem + env(safe-area-inset-bottom, 0px));
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .tour {
      transform: translateY(10px) scale(0.98);
    }

    .tour[open] {
      transform: translateY(0) scale(1);
    }

    @starting-style {
      .tour[open] {
        transform: translateY(10px) scale(0.98);
      }
    }

    :global(.tour-skip:active) {
      scale: 0.97;
    }

    :global(.shell-tour-highlight) {
      transition: box-shadow 200ms ease-out;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tour {
      transition-duration: 0.1s;
    }
  }
</style>
