<script lang="ts">
  import type { AssistantFabDock } from "@spoolsync/core/assistant";

  import { tr } from "../../i18n";
  import { assistantChat } from "./assistant-chat.svelte";

  const FAB_SIZE = 50;
  const FAB_INSET = 20;
  const FAB_CLEARANCE = FAB_SIZE + FAB_INSET + 12;

  let dragging = $state(false);
  let dragPos = $state<{ x: number; y: number } | null>(null);
  let startPoint: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;
  let suppressNextClick = false;
  let previousFocus: HTMLElement | null = null;

  function openAssistant(): void {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    assistantChat.open = true;
  }

  function closeAssistant(): void {
    assistantChat.open = false;
    const target = previousFocus;
    previousFocus = null;
    if (target?.isConnected) target.focus();
  }

  // The top bar button and the command palette open the panel too, so note where focus was for them.
  $effect.pre(() => {
    if (assistantChat.open && document.activeElement instanceof HTMLElement)
      previousFocus ??= document.activeElement;
  });

  function toggleAssistant(): void {
    if (assistantChat.open) closeAssistant();
    else openAssistant();
  }

  const fabStyle = $derived.by(() => {
    if (dragPos) {
      return `left:${dragPos.x}px;top:${dragPos.y}px;right:auto;bottom:auto;`;
    }
    const dock = assistantChat.prefs.fabDock;
    if (!dock) return "";
    const span = `calc(100vw - ${FAB_INSET * 2 + FAB_SIZE}px)`;
    const vSpan = `calc(100dvh - ${FAB_INSET * 2 + FAB_SIZE}px)`;
    if (dock.edge === "left") {
      return `left:${FAB_INSET}px;top:calc(${FAB_INSET}px + ${dock.offset} * ${vSpan});right:auto;bottom:auto;`;
    }
    if (dock.edge === "right") {
      return `right:${FAB_INSET}px;top:calc(${FAB_INSET}px + ${dock.offset} * ${vSpan});left:auto;bottom:auto;`;
    }
    if (dock.edge === "top") {
      return `top:${FAB_INSET}px;left:calc(${FAB_INSET}px + ${dock.offset} * ${span});right:auto;bottom:auto;`;
    }
    return `bottom:${FAB_INSET}px;left:calc(${FAB_INSET}px + ${dock.offset} * ${span});right:auto;top:auto;`;
  });

  const panelStyle = $derived.by(() => {
    const dock = assistantChat.prefs.showFab ? assistantChat.prefs.fabDock : null;
    if (!dock) return "";
    const vertical = dock.edge === "left" || dock.edge === "right";
    const leftSide = dock.edge === "left" || (!vertical && dock.offset < 0.5);
    const topSide = dock.edge === "top" || (vertical && dock.offset < 0.5);
    const sideGap = vertical ? FAB_CLEARANCE : FAB_INSET;
    const endGap = vertical ? FAB_INSET : FAB_CLEARANCE;
    return [
      leftSide ? `left:${sideGap}px;right:auto;` : `right:${sideGap}px;left:auto;`,
      topSide ? `top:${endGap}px;bottom:auto;` : `bottom:${endGap}px;top:auto;`,
    ].join("");
  });

  function snapToEdge(x: number, y: number): AssistantFabDock {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = x + FAB_SIZE / 2;
    const cy = y + FAB_SIZE / 2;
    const distances: Array<{ edge: AssistantFabDock["edge"]; dist: number; offset: number }> = [
      { edge: "left", dist: cx, offset: (cy - FAB_INSET) / Math.max(1, vh - FAB_INSET * 2) },
      { edge: "right", dist: vw - cx, offset: (cy - FAB_INSET) / Math.max(1, vh - FAB_INSET * 2) },
      { edge: "top", dist: cy, offset: (cx - FAB_INSET) / Math.max(1, vw - FAB_INSET * 2) },
      { edge: "bottom", dist: vh - cy, offset: (cx - FAB_INSET) / Math.max(1, vw - FAB_INSET * 2) },
    ];
    distances.sort((a, b) => a.dist - b.dist);
    const nearest = distances[0]!;
    return {
      edge: nearest.edge,
      offset: Math.min(1, Math.max(0, nearest.offset)),
    };
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.currentTarget as HTMLButtonElement;
    const rect = target.getBoundingClientRect();
    target.setPointerCapture(event.pointerId);
    startPoint = {
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    if (!startPoint) return;
    const dx = event.clientX - startPoint.x;
    const dy = event.clientY - startPoint.y;
    if (!startPoint.moved && Math.hypot(dx, dy) < 6) return;
    startPoint.moved = true;
    dragging = true;
    const x = Math.min(window.innerWidth - FAB_SIZE - 8, Math.max(8, startPoint.left + dx));
    const y = Math.min(window.innerHeight - FAB_SIZE - 8, Math.max(8, startPoint.top + dy));
    dragPos = { x, y };
  }

  function onPointerUp(event: PointerEvent): void {
    if (!startPoint) return;
    const moved = startPoint.moved;
    const pos = dragPos;
    startPoint = null;
    dragging = false;
    dragPos = null;
    try {
      (event.currentTarget as HTMLButtonElement).releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was already released.
    }
    if (moved && pos) {
      suppressNextClick = true;
      assistantChat.updatePrefs({ fabDock: snapToEdge(pos.x, pos.y) });
    }
  }

  /** The browser took the pointer away (a touch gesture, say): end the drag without docking. */
  function onPointerCancel(): void {
    startPoint = null;
    dragging = false;
    dragPos = null;
  }

  function onFabClick(): void {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    toggleAssistant();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyA") {
      event.preventDefault();
      toggleAssistant();
      return;
    }
    if (event.key === "Escape" && assistantChat.open) {
      closeAssistant();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if assistantChat.open}
  {#await import("./AssistantPanel.svelte") then { default: AssistantPanel }}
    <AssistantPanel {panelStyle} onClose={closeAssistant} />
  {/await}
{/if}

{#if assistantChat.prefs.showFab}
  <button
    type="button"
    class="assistant-fab"
    class:dragging
    class:mobile-open={assistantChat.open}
    style={fabStyle}
    aria-label={assistantChat.open ? tr("app.ai.closeFab") : tr("app.ai.openFab")}
    aria-expanded={assistantChat.open}
    aria-controls="spoolsync-assistant-panel"
    title={tr("app.ai.fabTitle")}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onclick={onFabClick}
  >
    <span aria-hidden="true">{assistantChat.open ? "✕" : "✦"}</span>
  </button>
{/if}

<style>
  .assistant-fab {
    position: fixed;
    inset-block-end: 1.25rem;
    inset-inline-end: 1.25rem;
    z-index: 61;
    inline-size: 3.1rem;
    block-size: 3.1rem;
    border-radius: 999px;
    border: 1px solid var(--primary);
    background: var(--primary);
    color: var(--primary-foreground);
    font-size: 1.25rem;
    display: grid;
    place-items: center;
    cursor: grab;
    touch-action: none;
    box-shadow: 0 10px 26px rgb(0 0 0 / 0.25);
    transition:
      background-color 140ms ease,
      box-shadow 150ms ease-out,
      scale 150ms var(--ease-out, ease-out);
  }
  .assistant-fab:hover {
    background: var(--primary-hover);
    box-shadow: 0 12px 28px rgb(0 0 0 / 0.3);
  }
  @media (prefers-reduced-motion: no-preference) {
    .assistant-fab:hover {
      scale: 1.06;
    }
    .assistant-fab:not(.dragging):active {
      scale: 0.94;
    }
  }
  .assistant-fab:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: 3px;
  }
  .assistant-fab.dragging {
    cursor: grabbing;
    scale: 1.08;
    transition: none;
  }
  /* Phones use the top bar button instead (AssistantTopbarButton). */
  @media (max-width: 767.98px) {
    .assistant-fab {
      display: none;
    }
  }
</style>
