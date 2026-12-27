<script lang="ts">
  import type { MatchSuggestion, SpoolGroup } from "@spoolsync/core/core/match";
  import { SOURCE_IDS, SOURCE_LABELS } from "@spoolsync/core/core/model";
  import { syncGroupTitle as groupName } from "@spoolsync/core/workflow";
  import { ReviewQueue, suggestionId } from "@spoolsync/core/workflow";
  import { isTypingTarget } from "@spoolsync/web-shared/features/keyboard-shortcuts/shortcuts";
  import { onDestroy, tick } from "svelte";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { tr } from "../../i18n";
  import PreviewPager from "../apply/PreviewPager.svelte";
  import { pairAnnouncement, resultAnnouncement } from "./review-announcements";
  import { answersSummary, bulkAnswerLabel } from "./sample-link";
  import { attachSwipe } from "./swipe";

  let {
    suggestions,
    groupsById,
    answers,
    canUndo,
    onDecide,
    onDecideAll,
    onResetAnswers,
    onUndo,
  }: {
    suggestions: readonly MatchSuggestion[];
    groupsById: ReadonlyMap<string, SpoolGroup>;
    answers: { same: number; different: number };
    canUndo: boolean;
    onDecide: (suggestion: MatchSuggestion, same: boolean) => void;
    onDecideAll: (same: boolean) => number;
    onResetAnswers: () => number;
    onUndo: () => boolean;
  } = $props();

  type Action = "same" | "different" | "skip" | "undo";
  const CONFIRM_WINDOW_MS = 5000;

  let visibleCount = $state(8);
  let armed = $state<"same" | "different" | null>(null);
  let armTimer: ReturnType<typeof setTimeout> | undefined;
  let answersStatus = $state("");
  let live = $state("");
  /**
   * The one-at-a-time review; `null` shows the plain list. Not reactive itself, see
   * `queueRevision`.
   */
  let queue: ReviewQueue | null = null;
  let reviewing = $state(false);
  let queueRevision = $state(0);
  let reviewHeading = $state<HTMLHeadingElement>();
  let reviewPanel = $state<HTMLDivElement>();
  let startButton = $state<HTMLButtonElement>();
  let sectionHeading = $state<HTMLHeadingElement>();

  const view = $derived.by(() => {
    void queueRevision;
    if (!reviewing || !queue) return null;
    queue.sync(suggestions.map(suggestionId));
    return queue.view();
  });
  const current = $derived(
    view?.current ? suggestions.find((item) => suggestionId(item) === view.current) : undefined,
  );
  const answered = $derived(answers.same + answers.different);

  onDestroy(() => clearTimeout(armTimer));

  // Answers changed from outside the queue (history undo) can empty the list; leave review mode so
  // it does not reappear already armed when suggestions come back.
  $effect(() => {
    if (reviewing && !suggestions.length) {
      queue = null;
      reviewing = false;
    }
  });

  function titles(suggestion: MatchSuggestion): [string, string] {
    const [left, right] = suggestion.groupIds.map((id) => groupsById.get(id));
    return [
      left ? groupName(left) : tr("app.match.spool"),
      right ? groupName(right) : tr("app.match.spool"),
    ];
  }

  function pairNames(suggestion: MatchSuggestion): string {
    const [left, right] = titles(suggestion);
    return tr("app.match.pairNames", { left, right });
  }

  function sourcesOf(id: string): string {
    const group = groupsById.get(id);
    return group
      ? SOURCE_IDS.filter((source) => group.members[source])
          .map((source) => SOURCE_LABELS[source])
          .join(", ")
      : "";
  }

  /** A bulk answer changes many pairs at once, so it takes a second click within five seconds. */
  async function bulk(same: boolean): Promise<void> {
    const kind = same ? "same" : "different";
    if (armed !== kind) {
      armed = kind;
      live = bulkAnswerLabel(same, suggestions.length, true);
      clearTimeout(armTimer);
      armTimer = setTimeout(() => {
        armed = null;
        live = bulkAnswerLabel(same, suggestions.length, false);
      }, CONFIRM_WINDOW_MS);
      return;
    }
    clearTimeout(armTimer);
    armed = null;
    const count = onDecideAll(same);
    answersStatus = tr(same ? "app.match.confirmed" : "app.match.rejected", { count });
    await tick();
    if (sectionHeading?.isConnected) sectionHeading.focus();
    else document.querySelector<HTMLElement>(".group-list .section-heading")?.focus();
  }

  function resetAnswers(): void {
    const count = onResetAnswers();
    answersStatus = tr("app.match.forgot", { count });
  }

  /** Starts (or returns to) the one-at-a-time review. Called by the jump bar too. */
  export async function startReview(): Promise<void> {
    if (!suggestions.length) return;
    queue ??= new ReviewQueue();
    reviewing = true;
    queueRevision++;
    await tick();
    reviewPanel?.scrollIntoView({ block: "nearest" });
    reviewHeading?.focus({ preventScroll: true });
    if (view?.current && current) live = pairAnnouncement(view, pairNames(current));
  }

  async function exitReview(message = tr("app.match.left")): Promise<void> {
    queue = null;
    reviewing = false;
    live = message;
    await tick();
    // With every pair answered the section is gone; the spool list is the next thing to read.
    if (startButton?.isConnected) startButton.focus();
    else document.querySelector<HTMLElement>(".group-list .section-heading")?.focus();
  }

  async function act(action: Action): Promise<void> {
    if (!queue) return;
    if (action === "undo") {
      if (!onUndo()) {
        live = tr("app.match.nothingUndo");
        return;
      }
    } else {
      const suggestion = current;
      if (!suggestion) return;
      if (action === "skip") queue.skip(suggestionId(suggestion));
      else onDecide(suggestion, action === "same");
    }
    queueRevision++;
    await tick();
    if (!queue) return;
    queue.sync(suggestions.map(suggestionId));
    const next = queue.view();
    const result = resultAnnouncement(action, next);
    if (next.pending === 0) return exitReview(result);
    const pair = current ? pairAnnouncement(next, pairNames(current)) : "";
    live = `${result} ${pair}`.trim();
    reviewHeading?.focus({ preventScroll: true });
  }

  async function reviewSkipped(): Promise<void> {
    queue?.reviewSkipped();
    queueRevision++;
    await tick();
    reviewHeading?.focus({ preventScroll: true });
  }

  function reviewKeys(event: KeyboardEvent): void {
    if (
      !reviewing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.repeat ||
      event.defaultPrevented
    )
      return;
    if (isTypingTarget(document.activeElement) || document.querySelector("dialog[open]")) return;
    const key = event.key.toLowerCase();
    if (key === "escape") {
      event.preventDefault();
      void exitReview();
      return;
    }
    const action = ({ s: "same", d: "different", n: "skip", z: "undo" } as const)[
      key as "s" | "d" | "n" | "z"
    ];
    if (!action) return;
    event.preventDefault();
    void act(action);
  }

  /** Touch shortcut for the same answers: a swipe right is "same spool", left skips for now. */
  function swipe(card: HTMLElement): () => void {
    return attachSwipe(card, {
      onSwipe: (direction) => void act(direction === "right" ? "same" : "skip"),
    });
  }
</script>

<svelte:window onkeydown={reviewKeys} />

<p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{live}</p>

{#if answered}
  <div class="match-answers" data-print="hide">
    <p>{answersSummary(answers.same, answers.different)}</p>
    <ButtonRoot class="button secondary" onclick={resetAnswers}>{tr("app.match.reset")}</ButtonRoot>
  </div>
{/if}
<p class="answers-status" role="status">{answersStatus}</p>

{#if suggestions.length}
  <section class="suggestions section-block" aria-labelledby="possible-matches-heading">
    <div class="section-intro">
      <div>
        <h2
          class="section-heading"
          id="possible-matches-heading"
          tabindex="-1"
          bind:this={sectionHeading}
        >
          {tr("app.match.title")}
        </h2>
        <p>{tr("app.match.hint")}</p>
      </div>
    </div>

    {#if reviewing && view}
      <div class="review-panel" bind:this={reviewPanel}>
        <div class="review-panel-head">
          <h3 tabindex="-1" bind:this={reviewHeading}>
            {current
              ? tr("app.match.position", { position: view.position, total: view.total })
              : tr("app.match.noneLeft")}
            {#if view.skipped}<small>{tr("app.match.skipped", { count: view.skipped })}</small>{/if}
          </h3>
          <ButtonRoot
            class="button secondary"
            aria-keyshortcuts="Escape"
            onclick={() => void exitReview()}
          >
            {tr("app.match.exit")}
          </ButtonRoot>
        </div>
        <p class="hint keys-hint">{tr("app.match.shortcuts")}</p>
        <p class="hint swipe-hint">{tr("app.match.swipe")}</p>
        {#if current}
          {@const [left, right] = titles(current)}
          {#key suggestionId(current)}
            <article
              class="review-card"
              aria-label={tr("app.match.cardLabel", { left, right })}
              {@attach swipe}
            >
              <div class="review-pair">
                <div><strong>{left}</strong><small>{sourcesOf(current.groupIds[0])}</small></div>
                <span aria-hidden="true">↔</span>
                <div><strong>{right}</strong><small>{sourcesOf(current.groupIds[1])}</small></div>
              </div>
              <p class="reasons">{current.reasons.join(" · ")}</p>
              <div class="button-row review-actions">
                <ButtonRoot class="button" aria-keyshortcuts="S" onclick={() => void act("same")}>
                  {tr("app.match.same")}
                </ButtonRoot>
                <ButtonRoot
                  class="button secondary"
                  aria-keyshortcuts="D"
                  onclick={() => void act("different")}
                >
                  {tr("app.match.different")}
                </ButtonRoot>
                <ButtonRoot
                  class="button secondary"
                  aria-keyshortcuts="N"
                  onclick={() => void act("skip")}
                >
                  {tr("app.match.skip")}
                </ButtonRoot>
                <ButtonRoot
                  class="button secondary"
                  aria-keyshortcuts="Z"
                  disabled={!canUndo}
                  focusableWhenDisabled
                  onclick={() => void act("undo")}
                >
                  {tr("app.match.undo")}
                </ButtonRoot>
              </div>
            </article>
          {/key}
        {:else}
          <div class="skipped-done">
            <p>{tr("app.match.skippedAll", { count: view.skipped })}</p>
            <ButtonRoot class="button" onclick={() => void reviewSkipped()}>
              {tr("app.match.again")}
            </ButtonRoot>
          </div>
        {/if}
      </div>
    {:else}
      <div class="review-start" data-print="hide">
        <ButtonRoot
          class="button secondary"
          aria-describedby="review-start-hint"
          ref={(element) => (startButton = element ?? undefined)}
          onclick={() => void startReview()}
        >
          {tr("app.match.oneAtATime")}
        </ButtonRoot>
        <span class="keys-hint" id="review-start-hint">{tr("app.match.startHint")}</span>
      </div>
      {#if suggestions.length > 1}
        <div class="bulk-answers button-row" data-print="hide">
          <ButtonRoot
            class={`button ${armed === "same" ? "" : "secondary"}`}
            onclick={() => void bulk(true)}
          >
            {bulkAnswerLabel(true, suggestions.length, armed === "same")}
          </ButtonRoot>
          <ButtonRoot
            class={`button ${armed === "different" ? "" : "secondary"}`}
            onclick={() => void bulk(false)}
          >
            {bulkAnswerLabel(false, suggestions.length, armed === "different")}
          </ButtonRoot>
        </div>
      {/if}
      {#each suggestions.slice(0, visibleCount) as suggestion (suggestion.pair.join("|"))}
        {@const [left, right] = titles(suggestion)}
        <article class="suggestion-row">
          <div class="suggestion-names">
            <span class="suggestion-side">
              <strong>{left}</strong><small>{sourcesOf(suggestion.groupIds[0])}</small>
            </span>
            <span class="suggestion-arrow" aria-hidden="true">↔</span>
            <span class="suggestion-side">
              <strong>{right}</strong><small>{sourcesOf(suggestion.groupIds[1])}</small>
            </span>
            <small class="suggestion-reasons">{suggestion.reasons.slice(0, 3).join(" · ")}</small>
          </div>
          <div class="button-row">
            <ButtonRoot class="button" onclick={() => onDecide(suggestion, true)}>
              {tr("app.match.confirm")}
            </ButtonRoot><ButtonRoot
              class="button secondary"
              onclick={() => onDecide(suggestion, false)}
            >
              {tr("app.match.separate")}
            </ButtonRoot>
          </div>
        </article>
      {/each}
      <PreviewPager
        count={visibleCount}
        total={suggestions.length}
        more={tr("app.match.more")}
        status={tr("app.match.pager", {
          shown: Math.min(visibleCount, suggestions.length),
          total: suggestions.length,
        })}
        onMore={() => (visibleCount += 8)}
        onAll={() => (visibleCount = suggestions.length)}
      />
    {/if}
  </section>
{/if}

<style>
  .suggestions {
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
    padding: clamp(14px, 2.5vw, 20px);
  }
  .match-answers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    margin-block: 14px 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--surface-subtle);
    box-shadow: var(--shadow-xs);
    padding: 10px 14px;
  }
  .match-answers p {
    margin: 0;
    flex: 1 1 280px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 600px) {
    .match-answers {
      gap: 6px 8px;
      margin-block: 8px 0;
      padding: 8px 10px;
    }
    .match-answers p {
      flex: 1 1 100%;
      min-inline-size: 0;
      font-size: 12px;
      line-height: 1.4;
    }
    .match-answers :global(.button) {
      flex: none;
      min-block-size: 32px;
      padding-inline: 10px;
      font-size: 12px;
    }
  }
  .answers-status {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13px;
  }
  .answers-status:empty {
    display: none;
  }
  .section-intro {
    margin-bottom: 12px;
  }
  .section-intro p {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
    text-wrap: pretty;
  }
  .section-heading:focus {
    outline: none;
  }
  .review-start {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-block: 8px 10px;
  }
  .review-start span,
  .hint {
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.5;
  }
  .bulk-answers {
    margin-block: 8px 12px;
  }
  .suggestion-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    border-top: 1px solid var(--line);
    padding: 14px 10px;
    margin-inline: -10px;
    border-radius: var(--radius-sm);
    transition: background-color 140ms var(--ease-out);
  }
  .suggestion-row:hover {
    background: var(--surface-subtle);
  }
  .suggestion-names {
    display: grid;
    grid-template-columns: minmax(90px, 1fr) 28px minmax(90px, 1fr);
    align-items: center;
    gap: 8px 10px;
    font-size: 13.5px;
    min-inline-size: 0;
  }
  .suggestion-side {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .suggestion-side strong {
    font-weight: 660;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .suggestion-side small,
  .suggestion-reasons {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }
  .suggestion-reasons {
    grid-column: 1 / -1;
    justify-self: start;
    margin-top: 2px;
    padding: 2px 9px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    font-size: 11.5px;
    font-weight: 560;
  }
  .suggestion-arrow,
  .review-pair > span {
    display: grid;
    place-items: center;
    inline-size: 28px;
    block-size: 28px;
    border: 1px solid color-mix(in oklab, var(--primary) 26%, transparent);
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: 13px;
    font-weight: 700;
    text-align: center;
  }
  .review-panel {
    display: grid;
    gap: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--surface-sunken);
    padding: 16px;
    scroll-margin-block: calc(var(--app-topbar-height, 0px) + 8px) 80px;
  }
  .review-panel-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .review-panel h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    outline-offset: 4px;
  }
  .review-panel h3 small {
    margin-inline-start: 8px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 500;
  }
  .hint {
    margin: 0;
  }
  .swipe-hint {
    display: none;
  }
  @media (pointer: coarse) {
    .swipe-hint {
      display: block;
    }
    .keys-hint {
      display: none;
    }
  }
  .review-card {
    margin-block-start: 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    corner-shape: squircle;
    background: var(--paper);
    padding: 18px;
    box-shadow: var(--shadow-sm);
    touch-action: pan-y;
    transition:
      transform 0.2s var(--ease-out),
      border-color 0.2s var(--ease-out),
      box-shadow 0.2s var(--ease-out);
  }
  .review-card:global([data-swipe="right"]) {
    border-color: var(--success);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--success) 20%, transparent);
  }
  .review-card:global([data-swipe="left"]) {
    border-color: var(--warning);
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--warning) 20%, transparent);
  }
  .review-actions :global(.button:first-child) {
    flex: 1.4 1 0;
  }
  .review-pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    font-size: 14.5px;
  }
  .review-pair div {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .review-pair strong {
    font-weight: 680;
    letter-spacing: -0.01em;
  }
  .review-pair small,
  .reasons {
    color: var(--muted);
    font-size: 12px;
  }
  .reasons {
    margin: 12px 0;
    padding: 8px 11px;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    line-height: 1.5;
  }
  .skipped-done {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-block-start: 8px;
  }
  .skipped-done p {
    margin: 0;
    font-size: 13px;
  }
  @media (prefers-reduced-motion: reduce) {
    .review-card {
      transition: none;
    }
  }
  @media (max-width: 600px) {
    .suggestion-row {
      align-items: stretch;
      flex-direction: column;
    }
    .suggestion-names {
      grid-template-columns: minmax(0, 1fr) 20px minmax(0, 1fr);
    }
    .suggestion-row .button-row :global(.button),
    .bulk-answers :global(.button) {
      flex: 1 1 140px;
    }
    .review-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .review-actions :global(.button:first-child),
    .review-actions :global(.button:nth-child(2)) {
      grid-column: span 1;
      min-block-size: 48px;
    }
    .review-actions :global(.button) {
      inline-size: 100%;
    }
    .review-actions :global(.button:nth-child(n + 3)) {
      min-block-size: 44px;
    }
  }
  @media print {
    .match-answers,
    .review-start,
    .bulk-answers,
    .review-panel-head :global(.button),
    .hint,
    .review-actions,
    .suggestion-row .button-row {
      display: none;
    }
    .suggestion-row {
      break-inside: avoid;
    }
  }
</style>
