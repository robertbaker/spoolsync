<script lang="ts">
  import { fieldLabel, tr } from "../../i18n";
  import type { CleanupProposal } from "@spoolsync/core/core/cleanup";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";

  import type { ProposalStatus } from "./cleanup-controller";
  import { displayValue } from "./cleanup-values";

  import { spoolLabel } from "./cleanup-presentation";
  import ToggleButton from "../../components/ToggleButton.svelte";

  let { proposal, status, spool, onAccept, onReject }: {
    proposal: CleanupProposal;
    status: ProposalStatus;
    spool: CommonSpool | undefined;
    onAccept: () => void;
    onReject: () => void;
  } = $props();
  const name = $derived(spoolLabel(spool, proposal.spoolKey));
  const field = $derived(fieldLabel(proposal.field));
</script>

<li class="proposal" data-proposal={proposal.id} data-status={status} tabindex="-1">
  <div class="body">
    <p class="title">{field} · {name}</p>
    <p class="meta">{SOURCE_LABELS[proposal.source]} · ID {proposal.sourceId}</p>
    <p class="change">
      <del>{displayValue(proposal.field, proposal.before)}</del>
      <span aria-hidden="true">→</span><span class="visually-hidden">{tr("app.clean.becomes")}</span>
      <ins>{displayValue(proposal.field, proposal.after)}</ins>
    </p>
    <p class="meta">{proposal.reason}</p>
    {#if proposal.bundle}
      <p class="meta">{tr("app.clean.bundle")}</p>
    {/if}
    {#if !proposal.applicable}
      <p class="warn">{tr("app.clean.cannot", { service: SOURCE_LABELS[proposal.source] })}</p>
    {/if}
  </div>
  <div class="side">
    <span class="badge" class:safe={proposal.confidence === "safe"}>{proposal.confidence === "safe" ? tr("app.clean.safe") : tr("app.clean.review")}</span>
    <div class="actions" role="group" aria-label={tr("app.clean.changeTo", { field, name })}>
      <ToggleButton label={tr("app.clean.accept")} pressed={status === "accepted"} disabled={!proposal.applicable} onclick={onAccept} />
      <ToggleButton label={tr("app.clean.reject")} pressed={status === "rejected"} onclick={onReject} />
    </div>
  </div>
</li>

<style>
  .proposal { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 14px; border: 1px solid var(--line); border-radius: 10px; corner-shape: squircle; padding: 12px; font-size: 13px; }
  .proposal[data-status="accepted"] { border-color: color-mix(in oklab, var(--green) 50%, var(--line)); background: color-mix(in oklab, var(--green) 5%, var(--paper)); }
  .proposal[data-status="rejected"] { opacity: 0.75; }
  .body { display: grid; flex: 1 1 18rem; gap: 3px; min-inline-size: 0; }
  .body p { margin: 0; overflow-wrap: anywhere; }
  .title { font-weight: 650; }
  .meta { color: var(--muted); font-size: 12px; }
  .warn { color: var(--warning); font-size: 12px; }
  .change { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-block: 4px; border-radius: 8px; background: color-mix(in oklab, var(--ink) 5%, var(--paper)); padding: 6px 10px; justify-self: start; max-inline-size: 100%; }
  .proposal:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }
  del { color: var(--muted); }
  ins { font-weight: 650; text-decoration: none; }
  .side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  .actions { display: flex; gap: 6px; }
  .actions :global(.button) { min-height: 36px; padding-inline: 12px; font-size: 12.5px; }
  .badge { border: 1px solid color-mix(in oklab, var(--warning) 45%, var(--line)); border-radius: 999px; background: color-mix(in oklab, var(--warning) 10%, var(--paper)); padding: 1px 9px; font-size: 11.5px; font-weight: 650; white-space: nowrap; }
  .badge.safe { border-color: color-mix(in oklab, var(--green) 45%, var(--line)); background: color-mix(in oklab, var(--green) 10%, var(--paper)); color: var(--green); }
  @media (max-width: 440px) { .side { flex-direction: row-reverse; inline-size: 100%; align-items: center; justify-content: space-between; } }
</style>
