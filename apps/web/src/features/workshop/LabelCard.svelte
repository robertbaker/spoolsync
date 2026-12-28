<script lang="ts">
  import { tr } from "../../i18n";
  import type { Label, LabelPreset } from "./labels";
  import { qrSvgPath } from "./qr";

  let { label, preset }: { label: Label; preset: LabelPreset } = $props();

  const qr = $derived(label.qr ? qrSvgPath(label.qr) : null);
  const bands = $derived(label.swatch.length ? label.swatch : ["FFFFFF"]);
</script>

<!-- Colors are fixed (black on white) so the code scans whatever the app theme is. -->
<article
  class="spool-label"
  aria-label={tr("app.labels.card", {
    brand: label.brand,
    material: label.material,
    color: label.color,
  })}
  style:--label-w={`${preset.widthMm}mm`}
  style:--label-h={`${preset.heightMm}mm`}
  style:--label-qr={`${preset.qrMm}mm`}
>
  <div class="swatch" aria-hidden="true">
    {#each bands as color, index (index)}
      <span style:background-color={`#${color}`}></span>
    {/each}
  </div>
  <div class="text">
    <p class="brand">{label.brand}</p>
    <p class="line">{label.material} · {label.color}</p>
    <p class="weight">{label.weight}</p>
    <p class="id">{label.payload}</p>
  </div>
  {#if qr}
    <svg
      class="qr"
      viewBox={`0 0 ${qr.viewBox} ${qr.viewBox}`}
      role="img"
      aria-label={tr("app.labels.qr", { payload: label.payload })}
      shape-rendering="crispEdges"
    >
      <path d={qr.path} fill="#000" />
    </svg>
  {/if}
</article>

<style>
  .spool-label {
    display: flex;
    box-sizing: border-box;
    inline-size: var(--label-w);
    block-size: var(--label-h);
    max-inline-size: 100%;
    align-items: center;
    gap: 2mm;
    overflow: clip;
    border: 0.3mm dashed #888;
    background: #fff;
    padding: 2mm;
    color: #000;
    font-family: system-ui, sans-serif;
    break-inside: avoid;
    print-color-adjust: exact;
  }

  .swatch {
    display: flex;
    flex-direction: column;
    flex: none;
    align-self: stretch;
    inline-size: 4mm;
    overflow: clip;
    border: 0.2mm solid #000;
    border-radius: 1mm;
  }

  .swatch span {
    flex: 1;
  }

  .text {
    display: grid;
    flex: 1;
    min-inline-size: 0;
    gap: 0.6mm;
  }

  .text p {
    margin: 0;
    overflow: clip;
    color: #000;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 2.6mm;
    line-height: 1.2;
  }

  .text .brand {
    color: #000;
    font-size: 3.2mm;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .text .weight {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .text .id {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 2.2mm;
    font-variant-numeric: tabular-nums;
  }

  .qr {
    flex: none;
    inline-size: var(--label-qr);
    block-size: var(--label-qr);
    max-block-size: 100%;
    background: #fff;
  }
</style>
