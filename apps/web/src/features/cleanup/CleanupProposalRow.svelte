<script lang="ts">
  import type { CleanupProposal } from "@spoolsync/core/core/cleanup";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";

  import ToggleButton from "../../components/ToggleButton.svelte";
  import { fieldLabel, tr } from "../../i18n";
  import type { ProposalStatus } from "./cleanup-controller";
  import { spoolLabel } from "./cleanup-presentation";
  import { displayValue } from "./cleanup-values";

  let {
    proposal,
    status,
    spool,
    onAccept,
    onReject,
  }: {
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
      <span aria-hidden="true">→</span><span class="visually-hidden">
        {tr("app.clean.becomes")}
      </span>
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
    <span class="badge" class:safe={proposal.confidence === "safe"}>
      {proposal.confidence === "safe" ? tr("app.clean.safe") : tr("app.clean.review")}
    </span>
    <div class="actions" role="group" aria-label={tr("app.clean.changeTo", { field, name })}>
      <ToggleButton
        label={tr("app.clean.accept")}
        pressed={status === "accepted"}
        disabled={!proposal.applicable}
        onclick={onAccept}
      />
      <ToggleButton
        label={tr("app.clean.reject")}
        pressed={status === "rejected"}
        onclick={onReject}
      />
    </div>
  </div>
</li>

<style>
  .proposal {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px 14px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    padding: 13px 14px;
    font-size: 13px;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      opacity 140ms var(--ease-out);
  }
  .proposal:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .proposal[data-status="accepted"] {
    border-color: color-mix(in oklab, var(--green) 42%, var(--line));
    border-inline-start: 3px solid var(--green);
    background: color-mix(in oklab, var(--green) 6%, var(--paper));
  }
  .proposal[data-status="rejected"] {
    opacity: 0.68;
  }
  .body {
    display: grid;
    flex: 1 1 18rem;
    gap: 4px;
    min-inline-size: 0;
  }
  .body p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .title {
    font-weight: 680;
    letter-spacing: -0.01em;
  }
  .meta {
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .warn {
    color: var(--warning);
    font-size: 12px;
    font-weight: 560;
  }
  .change {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 7px;
    margin-block: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    padding: 6px 10px;
    justify-self: start;
    max-inline-size: 100%;
    font-variant-numeric: tabular-nums;
  }
  .proposal:focus-visible {
    outline: 2px solid var(--accent-text);
    outline-offset: 2px;
  }
  del {
    color: var(--muted);
    text-decoration-color: color-mix(in oklab, var(--danger) 55%, transparent);
  }
  ins {
    color: var(--ink);
    font-weight: 680;
    text-decoration: none;
  }
  .side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  .actions {
    display: flex;
    gap: 6px;
  }
  .actions :global(.button) {
    min-height: 34px;
    padding-inline: 12px;
    font-size: 12.5px;
    border-radius: var(--radius-sm);
  }
  .badge {
    border: 1px solid color-mix(in oklab, var(--warning) 36%, transparent);
    border-radius: 999px;
    background: color-mix(in oklab, var(--warning) 11%, var(--paper));
    color: var(--warning);
    padding: 2px 9px;
    font-size: 11.5px;
    font-weight: 660;
    white-space: nowrap;
  }
  .badge.safe {
    border-color: color-mix(in oklab, var(--green) 32%, transparent);
    background: color-mix(in oklab, var(--green) 10%, var(--paper));
    color: var(--green);
  }
  @media (max-width: 440px) {
    .side {
      flex-direction: row-reverse;
      inline-size: 100%;
      align-items: center;
      justify-content: space-between;
    }
  }
</style>
