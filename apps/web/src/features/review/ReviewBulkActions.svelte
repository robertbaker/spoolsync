<script lang="ts">
  import { tr } from "../../i18n";
  import type { GroupResolution } from "@spoolsync/core/core/compare";
  import type { SpoolGroup } from "@spoolsync/core/core/match";
  import { SOURCE_LABELS } from "@spoolsync/core/core/model";
  import type { SyncSession } from "@spoolsync/core/workflow";
  import { addMissingTo, takeLowestRemaining, takeSourceValues } from "./sample-link";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { Collapsible } from "../../components/starwind-primitives/collapsible";

  let { session, revision, onChange }: {
    session: SyncSession;
    /** Bumped by the parent after every change, so the source lists stay current. */
    revision: number;
    onChange: () => void;
  } = $props();
  let status = $state("");
  const sources = $derived.by(() => {
    void revision;
    return { all: session.loadedSources(), writable: session.writableLoadedSources() };
  });

  /** One undo step that edits every group's resolution the same way. */
  function bulk(label: string, message: string, edit: (group: SpoolGroup, draft: GroupResolution) => void): void {
    session.checkpoint(label);
    for (const group of session.match.groups) session.updateResolution(group, (draft) => edit(group, draft));
    session.persist();
    status = message;
    onChange();
  }

  function resetChoices(): void {
    session.checkpoint(tr("app.bulkAct.reset.act"));
    session.resolutions.clear();
    session.clearExclusions();
    session.persist();
    status = tr("app.bulkAct.reset.done");
    onChange();
  }
</script>

{#if sources.all.length > 1}
  <Collapsible.Root class="bulk-actions" data-print="hide">
    <Collapsible.Trigger class="bulk-actions-trigger">{tr("app.bulkAct.title")}</Collapsible.Trigger>
    <Collapsible.Panel class="bulk-actions-panel">
      <p>{tr("app.bulkAct.hint")}</p>
      <div class="button-row">
        {#each sources.all as source (source)}
          <ButtonRoot class="button secondary" onclick={() => bulk(tr("app.bulkAct.take.act", { service: SOURCE_LABELS[source] }),
            tr("app.bulkAct.take.done", { service: SOURCE_LABELS[source] }), (group, draft) => takeSourceValues(group, source, draft))}>
            {tr("app.bulkAct.take", { service: SOURCE_LABELS[source] })}
          </ButtonRoot>
        {/each}
        <ButtonRoot class="button secondary" onclick={() => bulk(tr("app.bulkAct.lowest.act"),
          tr("app.bulkAct.lowest.done"), takeLowestRemaining)}>{tr("app.bulkAct.lowest")}</ButtonRoot>
        {#each sources.writable as source (source)}
          <ButtonRoot class="button secondary" onclick={() => {
            const pending = session.pendingGroupIds();
            bulk(tr("app.bulkAct.add.act", { service: SOURCE_LABELS[source] }), tr("app.bulkAct.add.done", { service: SOURCE_LABELS[source] }),
              (group, draft) => addMissingTo(group, source, draft, pending));
          }}>{tr("app.bulkAct.add", { service: SOURCE_LABELS[source] })}</ButtonRoot>
        {/each}
        <ButtonRoot class="button secondary" onclick={resetChoices}>{tr("app.bulkAct.reset")}</ButtonRoot>
      </div>
      <p class="bulk-status" role="status">{status}</p>
    </Collapsible.Panel>
  </Collapsible.Root>
{/if}

<style>
  :global(.bulk-actions) { margin-block-start:14px; border:1px solid var(--line); border-radius:12px; corner-shape:squircle; background:var(--paper); }
  :global(.bulk-actions-trigger) { width:100%; border:0; border-radius:12px; background:transparent; color:inherit; min-block-size:44px; display:flex; align-items:center; justify-content:space-between; padding:0 14px; cursor:pointer; font:inherit; font-size:14px; font-weight:650; text-align:start; }
  :global(.bulk-actions-trigger::after) { content:""; flex:none; inline-size:7px; block-size:7px; border-inline-end:2px solid var(--muted); border-block-end:2px solid var(--muted); rotate:45deg; translate:0 -2px; transition:rotate .16s ease; }
  :global(.bulk-actions-trigger[data-state="open"]::after) { rotate:225deg; translate:0 2px; }
  :global(.bulk-actions-trigger:hover) { background:color-mix(in oklab, var(--ink) 5%, transparent); }
  :global(.bulk-actions-trigger:focus-visible) { outline:2px solid var(--primary); outline-offset:2px; }
  :global(.bulk-actions-panel) { border-block-start:1px solid var(--line); padding:12px 14px 10px; }
  p { margin-block:0 10px; color:var(--muted); font-size:12px; line-height:1.5; }
  .button-row { margin-block-end:10px; }
  .bulk-status:empty { display:none; }
  @media (max-width:600px) { .button-row :global(.button) { flex:1 1 100%; } }
</style>
