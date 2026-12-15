import type { OrganizeCard } from "./organize";
import type { Shelf } from "./shelves";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function materialFamily(card: OrganizeCard): string {
  return /^[A-Z]+/.exec(card.spool.material?.trim().toUpperCase() ?? "")?.[0] ?? "";
}

function tierMaterials(cards: readonly OrganizeCard[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const fam = materialFamily(card);
    if (fam) counts.set(fam, (counts.get(fam) ?? 0) + 1);
  }
  return [...counts.entries()].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function formatSlotRange(slots: readonly number[]): string {
  if (slots.length === 0) return "";
  if (slots.length === 1) return `Slot ${slots[0]}`;
  const first = slots[0]!;
  const last = slots[slots.length - 1]!;
  const contiguous = slots.every((n, i) => n === first + i);
  return contiguous ? `Slots ${first}–${last}` : `Slots ${slots.join(", ")}`;
}

/**
 * Builds a deterministic 1D bar-strip SVG for a shelf or bin code string. Uses start/stop guard
 * bars, per-character bit widths, and a checksum so each unit/tier is distinct.
 */
function renderBarcodeSvg(code: string): string {
  const modules: number[] = [2, 1, 1, 2, 1, 1];
  let checksum = 0;
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    checksum = (checksum * 31 + ch) & 0xff;
    for (let bit = 0; bit < 6; bit++) {
      modules.push(((ch >> bit) & 1) === 1 ? 2 : 1);
    }
  }
  for (let bit = 0; bit < 4; bit++) {
    modules.push(((checksum >> bit) & 1) === 1 ? 2 : 1);
  }
  modules.push(1, 2, 1, 1, 2);

  let x = 0;
  const bars: string[] = [];
  for (let i = 0; i < modules.length; i++) {
    const w = modules[i]!;
    if (i % 2 === 0) {
      bars.push(`M${x},0h${w}v24h-${w}z`);
    }
    x += w;
  }

  return `<svg class="barcode" viewBox="0 0 ${x} 24" role="img" aria-label="Barcode for ${escapeHtml(code)}" shape-rendering="crispEdges"><path d="${bars.join("")}" fill="#0f172a" /></svg>`;
}

/**
 * Builds a self-contained printable HTML document of shelf-edge and bin labels showing unit name,
 * tier name, slot numbers, material families, and spool count.
 */
export function formatShelfLabelsHtml(
  shelves: readonly Shelf[],
  cards: readonly OrganizeCard[],
): string {
  const labelCards: string[] = [];

  for (const shelf of shelves) {
    for (const tier of shelf.tiers) {
      const tierCards = tier.slots.flatMap((slot) => slot.cards);
      const spoolCount = tierCards.length;
      const materials = tierMaterials(tierCards);
      const numberedSlots = tier.slots.filter((slot) => slot.slot > 0);
      const slotNumbers = numberedSlots.map((slot) => slot.slot);
      const tierName = tier.tier || "Bin";
      const codeText = tier.tier ? `${shelf.unit} - ${tier.tier}` : shelf.unit;
      const spoolText = `${spoolCount} ${spoolCount === 1 ? "spool" : "spools"}`;
      const countBadge =
        tier.capacity > 0
          ? `${spoolCount} / ${tier.capacity} spools`
          : numberedSlots.length > 0
            ? `${spoolText} · ${formatSlotRange(slotNumbers)}`
            : spoolText;

      const materialsHtml =
        materials.length > 0
          ? materials
              .map(
                ([mat, count]) =>
                  `<span class="chip">${escapeHtml(mat)} <strong>${count}</strong></span>`,
              )
              .join("")
          : `<span class="chip chip--muted">Empty</span>`;

      const slotsHtml =
        numberedSlots.length > 0
          ? `<div class="slots">${numberedSlots
              .map((slot) => {
                const firstColor = safeHexColor(slot.cards[0]?.spool.colors[0]);
                const dot = firstColor
                  ? `<span class="dot" style="background:#${firstColor}"></span>`
                  : "";
                const lock = slot.locked ? ` <span class="lock">Locked</span>` : "";
                return `<span class="slot${slot.locked ? " slot--locked" : ""}">${dot}${slot.slot}${lock}</span>`;
              })
              .join("")}</div>`
          : "";

      labelCards.push(`<article class="label-card">
  <div class="label-head">
    <span class="unit">${escapeHtml(shelf.unit)}</span>
    <span class="count">${escapeHtml(countBadge)}</span>
  </div>
  <div class="tier">${escapeHtml(tierName)}</div>
  <div class="materials">${materialsHtml}</div>
  ${slotsHtml}
  <div class="label-code">
    ${renderBarcodeSvg(codeText)}
    <span class="code-text">${escapeHtml(codeText)}</span>
  </div>
</article>`);
    }
  }

  const body =
    labelCards.length > 0
      ? `<main class="label-grid">${labelCards.join("\n")}</main>`
      : `<p class="empty">No shelves or bins configured.</p>`;

  const summary = `${shelves.length} ${shelves.length === 1 ? "unit" : "units"} · ${cards.length} ${cards.length === 1 ? "spool" : "spools"}`;

  return renderPrintableDocument({
    title: "SpoolSync Shelf Labels",
    summary,
    body,
    styles: `  .label-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .label-card {
    break-inside: avoid;
    page-break-inside: avoid;
    border: 1.5px dashed #64748b;
    border-radius: 8px;
    padding: 10px 12px;
    display: grid;
    gap: 6px;
    align-content: start;
  }
  .label-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .unit { font-size: 15px; font-weight: 700; }
  .count { font-size: 11px; color: #475569; white-space: nowrap; }
  .tier { font-size: 13px; font-weight: 600; color: #334155; }
  .materials { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 99px;
    font-size: 11px;
    background: #f8fafc;
  }
  .chip--muted { color: #64748b; }
  .slots { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 2px; }
  .slot {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 5px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    font-size: 10px;
    color: #334155;
  }
  .slot--locked { background: #f1f5f9; color: #64748b; }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    border: 1px solid rgba(15, 23, 42, 0.25);
    display: inline-block;
  }
  .lock { font-size: 9px; text-transform: uppercase; }
  .label-code {
    display: grid;
    gap: 2px;
    margin-top: 2px;
    padding-top: 4px;
    border-top: 1px solid #e2e8f0;
  }`,
  });
}

function safeHexColor(value: string | undefined): string | null {
  return value && /^[0-9a-fA-F]{3,8}$/.test(value) ? value : null;
}

function formatSwatchBackground(colors: readonly string[]): string {
  const valid = colors.map(safeHexColor).filter((color): color is string => color !== null);
  if (valid.length === 0) return "#e2e8f0";
  if (valid.length === 1) return `#${valid[0]!}`;
  return `linear-gradient(135deg, ${valid.map((color) => `#${color}`).join(", ")})`;
}

/**
 * Builds a self-contained printable HTML document of compact per-spool sticker cards suitable for
 * thermal printers or sticker sheets.
 */
export function formatSpoolStickersHtml(cards: readonly OrganizeCard[]): string {
  const stickerCards = cards.map((card) => {
    const { spool } = card;
    const codeText = `#${spool.sourceId}`;
    const brandMaterial = [spool.vendor, spool.material]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))
      .join(" · ");
    const spoolName = spool.name?.trim() || "Unnamed spool";
    const location = card.target.trim() || "No location";
    const hexCodes =
      spool.colors.length > 0
        ? spool.colors.map((color) => `#${escapeHtml(color)}`).join(", ")
        : "No color";
    const weightHtml =
      spool.remainingWeight != null && Number.isFinite(spool.remainingWeight)
        ? `<span class="sticker-weight">${escapeHtml(`${Number(spool.remainingWeight.toFixed(1))} g`)}</span>`
        : "";

    return `<article class="sticker-card">
  <div class="sticker-top">
    <span class="swatch" style="background:${formatSwatchBackground(spool.colors)}"></span>
    <span class="hex-codes">${hexCodes}</span>
    ${weightHtml}
  </div>
  ${brandMaterial ? `<div class="sticker-meta">${escapeHtml(brandMaterial)}</div>` : ""}
  <div class="sticker-name">${escapeHtml(spoolName)}</div>
  <div class="sticker-location">${escapeHtml(location)}</div>
  <div class="sticker-code">
    ${renderBarcodeSvg(codeText)}
    <span class="code-text">${escapeHtml(codeText)}</span>
  </div>
</article>`;
  });

  const body =
    stickerCards.length > 0
      ? `<main class="sticker-grid">${stickerCards.join("\n")}</main>`
      : `<p class="empty">No spools to print.</p>`;

  const summary = `${cards.length} ${cards.length === 1 ? "spool" : "spools"}`;

  return renderPrintableDocument({
    title: "SpoolSync Spool Stickers",
    summary,
    body,
    styles: `  .sticker-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 8px;
  }
  .sticker-card {
    break-inside: avoid;
    page-break-inside: avoid;
    border: 1px dashed #64748b;
    border-radius: 6px;
    padding: 8px 10px;
    display: grid;
    gap: 4px;
    align-content: start;
  }
  .sticker-top {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .swatch {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid rgba(15, 23, 42, 0.25);
    flex-shrink: 0;
  }
  .hex-codes {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    color: #334155;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sticker-weight {
    margin-left: auto;
    font-size: 10px;
    font-weight: 600;
    color: #0f172a;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    border-radius: 99px;
    padding: 1px 6px;
    white-space: nowrap;
  }
  .sticker-meta {
    font-size: 11px;
    font-weight: 600;
    color: #475569;
  }
  .sticker-name {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }
  .sticker-location {
    font-size: 11px;
    color: #334155;
  }
  .sticker-code {
    display: grid;
    gap: 2px;
    margin-top: 2px;
    padding-top: 4px;
    border-top: 1px solid #e2e8f0;
  }`,
  });
}

function renderPrintableDocument(options: {
  title: string;
  summary: string;
  styles: string;
  body: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(options.title)}</title>
<style>
  @page { margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px;
    font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    color: #0f172a;
    background: #ffffff;
  }
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 10px;
    border-bottom: 1px solid #cbd5e1;
  }
  .toolbar-meta { font-size: 13px; color: #475569; }
  .print-btn {
    padding: 6px 14px;
    border: 1px solid #0f172a;
    border-radius: 6px;
    background: #0f172a;
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
${options.styles}
  .barcode {
    display: block;
    width: 100%;
    max-width: 180px;
    height: 22px;
  }
  .code-text {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    color: #334155;
    letter-spacing: 0.04em;
  }
  .empty { font-size: 14px; color: #64748b; }
  @media print {
    body { padding: 0; }
    .toolbar { display: none; }
  }
</style>
</head>
<body>
  <header class="toolbar">
    <span class="toolbar-meta"><strong>${escapeHtml(options.title)}</strong> · ${escapeHtml(options.summary)}</span>
    <button type="button" class="print-btn" onclick="window.print()">Print</button>
  </header>
  ${options.body}
</body>
</html>`;
}
