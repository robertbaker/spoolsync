<script lang="ts">
  import { tr } from "../../i18n";
  import type { CommonSpool } from "@spoolsync/core/core/model";
  import { ButtonRoot } from "../../components/starwind-primitives/button";
  import { spoolKey } from "@spoolsync/core/workflow";
  import { readScan } from "@spoolsync/core/workflow";
  import {
    browserCameraEnvironment,
    scanMessage,
    spoolLabel,
    startCamera,
    type CodeDetector,
  } from "./scan-messages";

  let { spools, onFind }: { spools: readonly CommonSpool[]; onFind: (spool: CommonSpool) => void } = $props();

  let code = $state("");
  let message = $state("");
  let choices = $state.raw<CommonSpool[]>([]);
  let cameraStatus = $state("");
  let cameraChoices = $state.raw<CommonSpool[]>([]);
  let dialog = $state<HTMLDialogElement>();
  let video = $state<HTMLVideoElement>();
  let stream: MediaStream | undefined;
  let run = 0;

  /** Reads a code; true when it named one spool (which is then opened) or offered a choice. */
  function read(text: string, camera: boolean): boolean {
    const result = readScan(text, spools);
    if (result.kind === "spool") {
      if (camera) closeCamera();
      message = "";
      choices = [];
      onFind(result.spool);
      return true;
    }
    const words = scanMessage(result);
    const options = result.kind === "ambiguous" ? result.spools : [];
    if (camera) {
      cameraStatus = result.kind === "text" ? tr("app.scan.keepScanning", { message: words }) : words;
      cameraChoices = options;
    } else {
      message = words;
      choices = options;
    }
    return result.kind === "ambiguous";
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (!code.trim()) {
      message = tr("app.scan.enterCode");
      choices = [];
      return;
    }
    read(code, false);
  }

  function choose(spool: CommonSpool): void {
    closeCamera();
    message = "";
    choices = [];
    cameraChoices = [];
    onFind(spool);
  }

  function stopCamera(): void {
    run++;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
    if (video) video.srcObject = null;
  }

  function closeCamera(): void {
    stopCamera();
    if (dialog?.open) dialog.close();
  }

  async function scanFrames(detector: CodeDetector, token: number): Promise<void> {
    if (token !== run || !dialog?.open || !stream || !video) return;
    try {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const detected = await detector.detect(video);
        if (token !== run || !dialog?.open || !stream) return;
        const found = detected.find((entry) => entry.rawValue)?.rawValue;
        if (found && read(found, true)) return;
      }
    } catch {
      if (token !== run || !dialog?.open || !stream) return;
      cameraStatus = tr("app.scan.frameFailed");
    }
    if (token === run && dialog?.open) setTimeout(() => void scanFrames(detector, token), 140);
  }

  async function openCamera(): Promise<void> {
    if (!dialog || dialog.open) return;
    dialog.showModal();
    const token = ++run;
    cameraChoices = [];
    cameraStatus = tr("app.scan.starting");
    const started = await startCamera(browserCameraEnvironment());
    if (token !== run || !dialog.open) {
      if (started.ok) for (const track of started.stream.getTracks()) track.stop();
      return;
    }
    if (!started.ok) {
      cameraStatus = started.message;
      return;
    }
    stream = started.stream;
    if (!video) return;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      if (token !== run) return;
      stopCamera();
      cameraStatus = tr("app.scan.startFailed");
      return;
    }
    if (token !== run || !dialog.open) {
      stopCamera();
      return;
    }
    cameraStatus = tr("app.scan.ready");
    void scanFrames(started.detector, token);
  }

  // The camera never outlives this screen or the page.
  $effect(() => {
    addEventListener("pagehide", stopCamera);
    return () => {
      removeEventListener("pagehide", stopCamera);
      stopCamera();
    };
  });
</script>

<section class="workshop-card" aria-labelledby="scan-title">
  <h2 class="section-heading" id="scan-title">{tr("app.scan.title")}</h2>
  <p class="intro">
    {tr("app.scan.intro")}
  </p>
  <div class="scan-row">
    <ButtonRoot class="button outline" onclick={() => void openCamera()}>{tr("app.scan.camera")}</ButtonRoot>
    <form class="manual" onsubmit={submit}>
      <label for="workshop-scan-code">{tr("app.scan.code")}</label>
      <div class="manual-row">
        <input
          id="workshop-scan-code"
          type="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          enterkeyhint="search"
          placeholder="spoolman:12"
          bind:value={code}
          aria-describedby="workshop-scan-message"
        />
        <ButtonRoot type="submit" class="button secondary">{tr("app.scan.find")}</ButtonRoot>
      </div>
    </form>
  </div>
  <p class="message" id="workshop-scan-message" role="status" aria-live="polite">{message}</p>
  {#if choices.length}
    <div class="choices">
      {#each choices as spool (spoolKey(spool))}
        <ButtonRoot class="choice" onclick={() => choose(spool)}>{spoolLabel(spool)} · {spool.sourceId}</ButtonRoot>
      {/each}
    </div>
  {/if}
</section>

<dialog
  class="camera-dialog"
  bind:this={dialog}
  aria-labelledby="camera-scan-title"
  closedby="any"
  onclose={stopCamera}
>
  <div class="camera-body">
    <div class="camera-head">
      <div>
        <h2 id="camera-scan-title">{tr("app.scan.dialogTitle")}</h2>
        <p>{tr("app.scan.dialogHint")}</p>
      </div>
      <ButtonRoot class="button secondary" onclick={closeCamera}>{tr("app.scan.close")}</ButtonRoot>
    </div>
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} autoplay muted playsinline aria-label={tr("app.scan.video")}></video>
    <p class="message" role="status" aria-live="polite">{cameraStatus}</p>
    {#if cameraChoices.length}
      <div class="choices">
        {#each cameraChoices as spool (spoolKey(spool))}
          <ButtonRoot class="choice" onclick={() => choose(spool)}>{spoolLabel(spool)} · {spool.sourceId}</ButtonRoot>
        {/each}
      </div>
    {/if}
  </div>
</dialog>

<style>
  .workshop-card {
    border: 1px solid var(--line);
    border-radius: 14px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 20px;
  }

  .intro {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.5;
  }

  .scan-row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 14px 20px;
    margin-block-start: 14px;
  }

  @media (max-width: 30rem) {
    .scan-row > :global(.button) {
      flex: 1 1 100%;
    }
  }

  .manual {
    display: grid;
    flex: 1 1 260px;
    gap: 6px;
  }

  .manual label {
    font-size: 13.5px;
    font-weight: 650;
  }

  .manual-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .manual-row input {
    flex: 1 1 160px;
    min-block-size: 42px;
    min-inline-size: 0;
    border: 1px solid var(--line-strong);
    border-radius: 9px;
    background: var(--paper);
    padding: 0 12px;
    color: var(--ink);
    font-family: ui-monospace, monospace;
  }

  .message {
    min-block-size: 1.5em;
    margin: 10px 0 0;
    font-size: 13.5px;
  }

  .choices {
    display: grid;
    gap: 8px;
    margin-block-start: 8px;
  }

  :global(.choice) {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    padding: 10px 12px;
    cursor: pointer;
    font-size: 13.5px;
    text-align: start;
  }

  :global(.choice:hover) {
    border-color: var(--primary);
    background: var(--accent-soft);
  }

  .camera-dialog {
    inline-size: min(36rem, calc(100% - 2rem));
    max-block-size: calc(100dvh - 2rem);
    margin: auto;
    overflow: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--line);
    border-radius: 16px;
    corner-shape: squircle;
    background: var(--paper);
    padding: 0;
    color: var(--ink);
    box-shadow: 0 24px 60px color-mix(in oklab, var(--ink) 22%, transparent);
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: var(--ease-out, ease-out);
    transition-behavior: allow-discrete;
  }

  .camera-dialog[open] {
    opacity: 1;
  }

  @starting-style {
    .camera-dialog[open] {
      opacity: 0;
    }
  }

  .camera-dialog::backdrop {
    background: rgb(0 0 0 / 0);
    backdrop-filter: blur(2px);
    transition-property: background-color, display, overlay;
    transition-duration: 0.18s;
    transition-timing-function: ease-out;
    transition-behavior: allow-discrete;
  }

  .camera-dialog[open]::backdrop {
    background: rgb(0 0 0 / 0.4);
  }

  @starting-style {
    .camera-dialog[open]::backdrop {
      background: rgb(0 0 0 / 0);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .camera-dialog {
      transform: translateY(6px) scale(0.985);
    }

    .camera-dialog[open] {
      transform: translateY(0) scale(1);
    }

    @starting-style {
      .camera-dialog[open] {
        transform: translateY(6px) scale(0.985);
      }
    }

    :global(.choice:active) {
      scale: 0.98;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .camera-dialog,
    .camera-dialog::backdrop {
      transition-duration: 0.1s;
    }
  }

  .camera-body {
    padding: 18px;
  }

  .camera-head {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
    margin-block-end: 12px;
  }

  .camera-head h2 {
    margin: 0;
    font-size: 18px;
  }

  .camera-head p {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 12.5px;
  }

  video {
    display: block;
    inline-size: 100%;
    max-block-size: 55dvh;
    border-radius: 12px;
    background: #000;
    object-fit: contain;
  }
</style>
