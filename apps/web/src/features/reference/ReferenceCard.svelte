<script lang="ts">
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import {
    NO_REFERENCE,
    type ReferenceItem,
    type ReferenceProposal,
  } from "@spoolsync/core/core/reference";
  import type { MessageKey } from "@spoolsync/web-shared/i18n";

  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";
  import ToggleButton from "../../components/ToggleButton.svelte";
  import { fieldLabel, tr as t } from "../../i18n";
  import { spoolLabel } from "../cleanup/cleanup-presentation";
  import { displayValue } from "../cleanup/cleanup-values";
  import type { ProposalStatus, ReferenceController } from "./reference-controller";
  import { referenceName } from "./reference-presentation";
  import ReferenceRecord from "./ReferenceRecord.svelte";
  import ReferenceSwatch from "./ReferenceSwatch.svelte";

  /** One spool's card: the matched record, what it would change, and the other candidates. */
  let {
    item,
    statuses,
    spool,
    controller,
    onAct,
  }: {
    item: ReferenceItem;
    statuses: ReadonlyMap<string, ProposalStatus>;
    spool: CommonSpool | undefined;
    controller: ReferenceController;
    onAct: (change: () => number, done: (count: number) => string) => void;
  } = $props();

  const label = $derived(spoolLabel(spool, item.spoolKey));
  const reference = $derived(item.selected?.reference);
  const same = $derived(item.diffs.filter((diff) => diff.status === "same").length);
  const kept = $derived(
    item.diffs.filter(
      (diff) => diff.status === "differs" && !item.proposals.some((p) => p.field === diff.field),
    ),
  );
  const needs = $derived(!item.selected && !item.chosen);
  const badge = $derived.by(() => {
    if (item.selected)
      return {
        tone: "good",
        text: item.chosen
          ? t("reference.status.chosen")
          : t("reference.status.matched", {
              confidence: t(`reference.confidence.${item.selected.confidence}` as MessageKey),
            }),
      };
    if (item.chosen) return { tone: "neutral", text: t("reference.status.noMatchChosen") };
    if (item.match.status === "ambiguous")
      return { tone: "review", text: t("reference.status.needsChoice") };
    if (item.match.status === "suggested")
      return { tone: "review", text: t("reference.status.partial") };
    return { tone: "neutral", text: t("reference.status.noMatch") };
  });

  function decide(proposal: ReferenceProposal, wanted: "accepted" | "rejected"): void {
    const current = statuses.get(proposal.id);
    onAct(
      () =>
        current === wanted
          ? controller.reset([proposal.id])
          : wanted === "accepted"
            ? controller.accept([proposal.id])
            : controller.reject([proposal.id]),
      (count) =>
        current === wanted
          ? t("reference.toast.tookBack", { count })
          : wanted === "accepted"
            ? t("reference.toast.acceptedChanges", { count })
            : t("reference.toast.rejectedChanges", { count }),
    );
  }

  const kindText = (proposal: ReferenceProposal) =>
    proposal.kind === "fill"
      ? proposal.confidence === "safe"
        ? t("reference.badge.fills")
        : t("reference.badge.fillsReview")
      : t("reference.badge.overwrites");
</script>

{#snippet value(field: ReferenceProposal["field"], shown: ReferenceProposal["before"])}
  {#if field === "colors" && Array.isArray(shown)}
    {#each shown as hex, index (index)}<ReferenceSwatch {hex} label />{" "}{:else}(empty){/each}
  {:else}
    {displayValue(field, shown)}
  {/if}
{/snippet}

<li class="card" data-spool={item.spoolKey} tabindex="-1" aria-label={label}>
  <div class="head">
    <div class="who">
      <p class="name">
        {#if spool?.colors[0]}<ReferenceSwatch hex={spool.colors[0]} />{/if}{label}
      </p>
      <p class="meta">{SOURCE_LABELS[item.source]} · ID {item.sourceId}</p>
    </div>
    <span class={`badge ${badge.tone}`}>{badge.text}</span>
  </div>

  {#if reference}
    <div class="matched">
      <span class="meta">{t("reference.value.reference")}</span>
      <ReferenceRecord {reference} facts={false} />
    </div>
  {/if}

  {#if item.color}
    <p class="color">
      <ReferenceSwatch hex={item.color.spoolHex} label />
      <span class="meta">{t("app.ref.against")}</span>
      <ReferenceSwatch hex={item.color.referenceHex} label />
      <span
        class={`badge ${item.color.verdict === "match" ? "good" : item.color.verdict === "close" ? "neutral" : "review"}`}
      >
        {item.color.countDiffers
          ? t("app.ref.colorCount")
          : `${t(`app.ref.verdict.${item.color.verdict}`)} (ΔE ${item.color.deltaE.toFixed(1)})`}
      </span>
    </p>
  {/if}
  {#if item.spoolNameHex?.state === "implausible"}
    <p class="warn">
      {t("app.ref.nameHex", {
        families: item.spoolNameHex.nameFamilies.join(t("app.ref.or")),
        family: item.spoolNameHex.hexFamily.toLowerCase(),
      })}
    </p>
  {/if}
  {#if item.referenceNameHex?.state === "implausible"}
    <p class="warn">
      {t("app.ref.refNameHex", {
        families: item.referenceNameHex.nameFamilies.join(t("app.ref.or")),
        family: item.referenceNameHex.hexFamily.toLowerCase(),
      })}
    </p>
  {/if}

  {#if item.proposals.length}
    <ul class="proposals">
      {#each item.proposals as proposal (proposal.id)}
        {@const status = statuses.get(proposal.id) ?? "pending"}
        <li data-proposal={proposal.id} data-status={status}>
          <div class="proposal-body">
            <p class="field">
              {fieldLabel(proposal.field)}
              <span class={`badge ${proposal.confidence === "safe" ? "good" : "review"}`}>
                {kindText(proposal)}
              </span>
            </p>
            <div class="values">
              <p>
                <span class="meta">{t("reference.value.yours")}</span>{@render value(
                  proposal.field,
                  proposal.before,
                )}
              </p>
              <p>
                <span class="meta">{t("reference.value.reference")}</span>{@render value(
                  proposal.field,
                  proposal.after,
                )}
              </p>
            </div>
            {#if !proposal.applicable}
              <p class="warn">
                {t("app.ref.cannotStore", { service: SOURCE_LABELS[proposal.source] })}
              </p>
            {/if}
          </div>
          <div
            class="actions"
            role="group"
            aria-label={t("app.ref.fieldOf", { field: fieldLabel(proposal.field), name: label })}
          >
            <ToggleButton
              label={t("reference.action.accept")}
              pressed={status === "accepted"}
              disabled={!proposal.applicable}
              onclick={() => decide(proposal, "accepted")}
            />
            <ToggleButton
              label={t("reference.action.reject")}
              pressed={status === "rejected"}
              onclick={() => decide(proposal, "rejected")}
            />
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  {#if kept.length}
    <p class="meta">
      {t("app.ref.kept", { fields: kept.map((diff) => fieldLabel(diff.field)).join(", ") })}
    </p>
  {/if}
  {#if reference && same}
    <p class="meta">{t("app.ref.agree", { count: same })}</p>
  {/if}

  {#if item.match.candidates.length}
    <Collapsible.Root class="candidates" open={needs}>
      <Collapsible.Trigger class="candidates-trigger">
        {t(needs ? "app.ref.choose" : "app.ref.others", { count: item.match.candidates.length })}
      </Collapsible.Trigger>
      <Collapsible.Panel class="candidates-body">
        {#if item.match.note}<p class="meta">{item.match.note}</p>{/if}
        <ul>
          {#each item.match.candidates as candidate (candidate.reference.id)}
            {@const inUse = item.selected?.reference.id === candidate.reference.id}
            {@const name = referenceName(candidate.reference)}
            <li>
              <span class="candidate">
                <ReferenceSwatch hex={candidate.reference.colorHex} /><strong>{name}</strong><span
                  class="meta"
                >
                  {candidate.score}% · {candidate.reasons.join(", ")}
                </span>
              </span>
              <ToggleButton
                label={inUse ? t("app.ref.inUse") : t("app.ref.useThis")}
                pressed={inUse}
                onclick={() =>
                  onAct(
                    () =>
                      controller.chooseReference(item.spoolKey, candidate.reference.id) ? 1 : 0,
                    () => t("app.ref.usingFor", { name, label }),
                  )
                }
              />
            </li>
          {/each}
        </ul>
        <div class="choice-actions">
          <ToggleButton
            label={t("app.ref.noneOfThese")}
            pressed={item.chosen && !item.selected}
            onclick={() =>
              onAct(
                () => (controller.chooseReference(item.spoolKey, NO_REFERENCE) ? 1 : 0),
                () => t("app.ref.markedNone"),
              )
            }
          />
          <ButtonRoot
            class="button secondary"
            disabled={!item.chosen}
            onclick={() =>
              onAct(
                () => (controller.clearReference(item.spoolKey) ? 1 : 0),
                () => t("app.ref.choiceCleared"),
              )
            }
          >
            {t("app.ref.automatic")}
          </ButtonRoot>
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  {/if}
</li>

<style>
  .card {
    display: grid;
    gap: 10px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-xs);
    corner-shape: squircle;
    padding: 14px;
    font-size: 13px;
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  .card:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
  }
  .card p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }
  .who {
    display: grid;
    gap: 2px;
    min-inline-size: 0;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 7px;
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
  .matched {
    display: grid;
    gap: 4px;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 8px 10px;
  }
  .color {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-variant-numeric: tabular-nums;
  }
  .badge {
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 2px 9px;
    color: var(--muted);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    font-weight: 660;
    white-space: nowrap;
  }
  .badge.good {
    border-color: color-mix(in oklab, var(--green) 32%, transparent);
    background: color-mix(in oklab, var(--green) 10%, var(--paper));
    color: var(--green);
  }
  .badge.review {
    border-color: color-mix(in oklab, var(--warning) 36%, transparent);
    background: color-mix(in oklab, var(--warning) 11%, var(--paper));
    color: var(--warning);
  }
  .proposals,
  :global(.candidates) ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .proposals li {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 9px 11px;
    transition:
      border-color 140ms var(--ease-out),
      background-color 140ms var(--ease-out),
      opacity 140ms var(--ease-out);
  }
  .proposals li[data-status="accepted"] {
    border-color: color-mix(in oklab, var(--green) 40%, var(--line));
    border-inline-start: 3px solid var(--green);
    background: color-mix(in oklab, var(--green) 6%, var(--paper));
  }
  .card:focus-visible {
    outline: 2px solid var(--accent-text);
    outline-offset: 2px;
  }
  .proposals li[data-status="rejected"] {
    opacity: 0.68;
  }
  .proposal-body {
    display: grid;
    flex: 1 1 16rem;
    gap: 5px;
    min-inline-size: 0;
  }
  .field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-weight: 660;
  }
  .values {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
    gap: 4px 12px;
  }
  .actions,
  .choice-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .card :global(.button) {
    min-height: 34px;
    padding-inline: 12px;
    font-size: 12.5px;
    border-radius: var(--radius-sm);
  }
  :global(.candidates) {
    background: var(--surface-subtle);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  :global(.candidates-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    padding: 8px 11px;
    cursor: pointer;
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    text-align: start;
    transition: color 140ms var(--ease-out);
  }
  :global(.candidates-trigger:hover) {
    color: var(--accent-text);
  }
  :global(.candidates-trigger)::after {
    content: "+";
    color: var(--accent-text);
    font-size: 16px;
    font-weight: 600;
    flex: none;
  }
  :global(.candidates-trigger[aria-expanded="true"])::after {
    content: "\2212";
  }
  :global(.candidates-trigger:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  :global(.candidates-body) {
    display: grid;
    gap: 8px;
    padding: 0 10px 10px;
  }
  :global(.candidates) li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 7px 10px;
    font-size: 12.5px;
    transition: border-color 140ms var(--ease-out);
  }
  :global(.candidates) li:hover {
    border-color: var(--line-strong);
  }
  .candidate {
    display: flex;
    flex: 1 1 14rem;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    min-inline-size: 0;
    font-variant-numeric: tabular-nums;
  }
</style>
