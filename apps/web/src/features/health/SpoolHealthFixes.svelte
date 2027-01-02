<script lang="ts">
  import { BULK_EDIT_LIMITS } from "@spoolsync/core/core/compare";
  import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
  import {
    HEALTH_CORRECTION_FIELDS,
    healthCorrectionWeightLimit,
    spoolKey,
    type CorrectableHealthIssue,
    type HealthCorrection,
    type StagedHealthFix,
  } from "@spoolsync/core/workflow";
  import { tick } from "svelte";

  import { syncUserInvalidAria } from "../../browser/user-invalid-aria";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { healthIssueLabel, tr, trNumber } from "../../i18n";

  let {
    spool,
    correctionOptions,
    fixes,
    onStage,
  }: {
    spool: CommonSpool;
    correctionOptions: ReadonlyMap<CorrectableHealthIssue, readonly CommonSpool[]>;
    fixes: readonly StagedHealthFix[];
    onStage: (correction: HealthCorrection) => boolean;
  } = $props();

  const key = $derived(spoolKey(spool));
  const weightLimit = $derived(healthCorrectionWeightLimit([spool]));
  const fields = ["remainingWeight", "location"] as const;
  const eligible = $derived(
    [...correctionOptions].filter(([, candidates]) =>
      candidates.some((candidate) => spoolKey(candidate) === key),
    ),
  );
  const recordFixes = $derived(fixes.filter((fix) => fix.spoolKeys.has(key)));
  let preview = $state<HTMLAnchorElement>();
  let status = $state("");

  async function stage(event: SubmitEvent, issue: CorrectableHealthIssue): Promise<void> {
    event.preventDefault();
    const input = new FormData(event.currentTarget as HTMLFormElement).get("value");
    const text = typeof input === "string" ? input.trim() : "";
    if (!text) {
      status = tr("app.recordFix.enterValue");
      return;
    }
    const value = HEALTH_CORRECTION_FIELDS[issue] === "remainingWeight" ? Number(text) : text;
    if (
      typeof value === "number" &&
      (!Number.isFinite(value) || value < 0 || value > weightLimit)
    ) {
      status = tr("app.recordFix.weightRange", { limit: trNumber(weightLimit) });
      return;
    }
    if (!onStage({ issue, spoolKeys: new Set([key]), value })) {
      status = tr("app.recordFix.duplicate");
      return;
    }
    status = tr("app.recordFix.saved");
    await tick();
    preview?.focus();
  }
</script>

{#if eligible.length || recordFixes.length}
  <section class="record-fixes" aria-labelledby="record-fixes-heading">
    <h3 id="record-fixes-heading">{tr("app.recordFix.title")}</h3>
    <p>{tr("app.recordFix.hint", { service: SOURCE_LABELS[spool.source] })}</p>
    {#each fields as field (field)}
      {@const issue = eligible.find(
        ([candidate]) => HEALTH_CORRECTION_FIELDS[candidate] === field,
      )?.[0]}
      {@const fix = recordFixes.find(
        (candidate) => HEALTH_CORRECTION_FIELDS[candidate.issue] === field,
      )}
      {@const weight = field === "remainingWeight"}
      {@const label = tr(weight ? "app.recordFix.weight" : "col.location")}
      {#if fix}
        {@const value =
          typeof fix.value === "number"
            ? trNumber(fix.value, { style: "unit", unit: "gram", maximumFractionDigits: 1 })
            : fix.value}
        <p class="staged">{tr("app.recordFix.staged", { field: label, value })}</p>
      {:else if issue}
        <form onsubmit={(event) => stage(event, issue)}>
          <label>
            {label}
            <input
              name="value"
              type={weight ? "number" : "text"}
              min={weight ? 0 : undefined}
              max={weight ? weightLimit : undefined}
              step={weight ? 0.1 : undefined}
              maxlength={weight ? undefined : BULK_EDIT_LIMITS.location}
              aria-describedby={"record-issue-" + field}
              required
              {@attach syncUserInvalidAria}
            />
          </label>
          <ButtonRoot class="button secondary" type="submit">
            {tr(weight ? "app.recordFix.stageWeight" : "app.recordFix.stageLocation")}
          </ButtonRoot>
          <small id={"record-issue-" + field}>{healthIssueLabel(issue)}</small>
        </form>
      {/if}
    {/each}
    {#if recordFixes.length}
      <a class="button preview outline" bind:this={preview} href="#/apply?from=health">
        {tr("app.inv.previewFixes")}
      </a>
    {/if}
    <p class="status" role="status">{status}</p>
  </section>
{/if}

<style>
  .record-fixes {
    display: grid;
    gap: 10px;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    corner-shape: squircle;
    background: var(--paper);
    box-shadow: var(--shadow-xs);
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 15.5px;
    font-weight: 710;
    letter-spacing: -0.015em;
  }
  p,
  small {
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 6px 10px;
  }
  label {
    display: grid;
    flex: 1 1 10rem;
    gap: 5px;
    font-size: 12.5px;
    font-weight: 650;
  }
  input {
    inline-size: 100%;
    min-block-size: 40px;
    padding-inline: 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    transition:
      border-color 140ms var(--ease-out),
      box-shadow 140ms var(--ease-out);
  }
  input:hover:not(:disabled) {
    border-color: color-mix(in oklab, var(--primary) 50%, var(--line-strong));
  }
  input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--ring);
  }
  input:user-invalid {
    border-color: var(--danger);
  }
  small {
    flex-basis: 100%;
  }
  .staged {
    border: 1px solid color-mix(in oklab, var(--success) 26%, transparent);
    border-radius: var(--radius-sm);
    background: color-mix(in oklab, var(--success) 9%, var(--paper));
    padding: 8px 11px;
    color: var(--ink);
    font-weight: 650;
  }
  .preview {
    justify-self: start;
  }
  .status:empty {
    margin-block-end: -10px;
  }
</style>
