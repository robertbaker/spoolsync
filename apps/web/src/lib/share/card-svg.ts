/**
 * Share cards as self-contained SVG strings: the preview, the SVG download, and the PNG export are
 * the same document. Text can come from a stranger's link, so everything is XML-escaped, and the
 * page only ever shows the result through an `<img>`.
 */

import type { FilamentShare, InventoryShare, ShareData } from "@spoolsync/core/workflow";

export const CARD_STYLES = [
  { id: "swatch", label: "Swatch" },
  { id: "spool", label: "Spool gauge" },
  { id: "spec", label: "Spec sheet" },
] as const;
export type CardStyle = (typeof CARD_STYLES)[number]["id"];

export const cardStyle = (value: string | null): CardStyle =>
  CARD_STYLES.find((style) => style.id === value)?.id ?? "swatch";

export interface CardSvg {
  svg: string;
  width: number;
  height: number;
  /** The card's content in words, for alt text. */
  description: string;
}

export type FormatWeight = (grams: number) => string;

const WIDTH = 1200;
const HEIGHT = 630;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const MONO = "ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace";
const INK = "#2a211b";
const MUTED = "#75665a";
const PAPER = "#fffaf3";
const LINE = "#e8ddd0";
const ACCENT = "#e0651a";
const NO_COLOR = "B9B0A8";
/** Chart series colors; every series also carries a text label. */
const SERIES = ["#e0651a", "#2a7f8f", "#7a5cc0", "#3f8f52", "#c43d5e", "#b58a12", "#8c8078"];

/** Characters XML 1.0 cannot carry, which would stop the whole image from loading. */
const INVALID_XML = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu;

const escape = (value: string): string =>
  value
    .replace(INVALID_XML, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** SVG text does not wrap, so long values are cut to what fits. */
const fit = (value: string, max: number): string => {
  const characters = [...value];
  return characters.length > max ? `${characters.slice(0, max - 1).join("")}…` : value;
};

interface TextOptions {
  size: number;
  weight?: number;
  fill?: string;
  anchor?: "middle" | "end";
  mono?: boolean;
}

const text = (x: number, y: number, value: string, options: TextOptions): string =>
  `<text x="${x}" y="${y}" font-size="${options.size}" font-weight="${options.weight ?? 400}" fill="${options.fill ?? INK}"` +
  `${options.anchor ? ` text-anchor="${options.anchor}"` : ""}${options.mono ? ` font-family="${MONO}"` : ""}>${escape(value)}</text>`;

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  radius = 0,
  extra = "",
): string =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"${extra}/>`;

const wrap = (width: number, height: number, description: string, body: string): CardSvg => ({
  width,
  height,
  description,
  svg:
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">` +
    `<title>${escape(description)}</title>${body}</svg>`,
});

const colorsOf = (card: FilamentShare): string[] => (card.colors.length ? card.colors : [NO_COLOR]);

/** A paint for one or several filament colors; several show as hard-edged bands. */
function paint(colors: readonly string[]): { defs: string; fill: string } {
  if (colors.length === 1) return { defs: "", fill: `#${colors[0]}` };
  const stops = colors
    .map(
      (color, index) =>
        `<stop offset="${index / colors.length}" stop-color="#${color}"/><stop offset="${(index + 1) / colors.length}" stop-color="#${color}"/>`,
    )
    .join("");
  return {
    defs: `<linearGradient id="bands" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient>`,
    fill: "url(#bands)",
  };
}

const range = ([min, max]: FilamentShare["nozzle"], unit: string): string | null => {
  const values = [...new Set([min, max].filter((value) => value !== null))];
  return values.length ? `${values.join("–")} ${unit}` : null;
};

const fraction = (card: FilamentShare): number | null =>
  card.remaining !== null && card.initial ? Math.min(1, card.remaining / card.initial) : null;

const heading = (card: FilamentShare): string =>
  card.name ?? ([card.material, card.finish].filter(Boolean).join(" ") || "Filament");

const subheading = (card: FilamentShare): string =>
  [card.material, card.finish, card.diameter === null ? null : `${card.diameter} mm`]
    .filter(Boolean)
    .join(" · ");

const hexList = (card: FilamentShare): string => card.colors.map((color) => `#${color}`).join(" ");

const shortHexList = (card: FilamentShare): string => {
  const hidden = card.colors.length - 4;
  return hidden > 0
    ? `${hexList({ ...card, colors: card.colors.slice(0, 4) })} +${hidden}`
    : hexList(card);
};

const remainingText = (card: FilamentShare, weight: FormatWeight): string | null => {
  if (card.remaining === null) return null;
  const level = fraction(card);
  return `${weight(card.remaining)} left${level === null ? "" : ` · ${Math.round(level * 100)}%`}`;
};

const describeFilament = (card: FilamentShare, weight: FormatWeight): string =>
  [
    [card.brand, heading(card), subheading(card)].filter(Boolean).join(", "),
    hexList(card) && `Color ${hexList(card)}`,
    range(card.nozzle, "°C") && `Nozzle ${range(card.nozzle, "°C")}`,
    range(card.bed, "°C") && `Bed ${range(card.bed, "°C")}`,
    remainingText(card, weight),
    card.price && `Price ${card.price}`,
  ]
    .filter(Boolean)
    .join(". ");

const signature = (x: number, y: number, fill: string, anchor?: "end"): string =>
  text(x, y, "Shared with SpoolSync", { size: 20, fill, ...(anchor ? { anchor } : {}) });

function swatchCard(card: FilamentShare, weight: FormatWeight): string {
  const color = paint(colorsOf(card));
  const level = fraction(card);
  const temps = [
    range(card.nozzle, "°C") && `Nozzle ${range(card.nozzle, "°C")}`,
    range(card.bed, "°C") && `Bed ${range(card.bed, "°C")}`,
  ].filter(Boolean) as string[];
  const left = remainingText(card, weight);
  return [
    `<defs>${color.defs}</defs>`,
    rect(0, 0, WIDTH, HEIGHT, PAPER),
    rect(0, 0, 520, HEIGHT, color.fill),
    rect(520, 0, 2, HEIGHT, LINE),
    text(580, 100, fit(card.brand ?? "Unknown brand", 34).toUpperCase(), {
      size: 24,
      weight: 700,
      fill: MUTED,
    }),
    text(580, 180, fit(heading(card), 20), { size: 56, weight: 800 }),
    text(580, 232, fit(subheading(card), 40), { size: 28, fill: MUTED }),
    // Whole codes only: a cut one would name a different color.
    hexList(card) ? text(580, 286, shortHexList(card), { size: 26, mono: true }) : "",
    ...temps.map((line, index) => text(580, 346 + index * 42, line, { size: 28 })),
    left ? text(580, 470, left, { size: 34, weight: 700 }) : "",
    level === null
      ? ""
      : rect(580, 494, 560, 18, LINE, 9) + rect(580, 494, Math.max(18, 560 * level), 18, ACCENT, 9),
    card.price ? text(580, 560, card.price, { size: 28, weight: 700 }) : "",
    signature(1140, 590, MUTED, "end"),
  ].join("");
}

function spoolCard(card: FilamentShare, weight: FormatWeight): string {
  const color = paint(colorsOf(card));
  const level = fraction(card);
  // Wound filament covers more of the flange the fuller the spool is; unknown draws it full.
  const radius = 108 + 122 * Math.sqrt(level ?? 1);
  const gauge = 2 * Math.PI * 262;
  const facts = [
    ["Nozzle", range(card.nozzle, "°C")],
    ["Bed", range(card.bed, "°C")],
    ["Density", card.density === null ? null : `${card.density} g/cm³`],
    ["TD", card.td === null ? null : String(card.td)],
    ["Price", card.price],
  ].filter((fact): fact is [string, string] => fact[1] !== null);
  return [
    `<defs>${color.defs}</defs>`,
    rect(0, 0, WIDTH, HEIGHT, "#1c1714"),
    `<circle cx="315" cy="315" r="262" fill="none" stroke="#3a312b" stroke-width="12"/>`,
    level === null
      ? ""
      : `<circle cx="315" cy="315" r="262" fill="none" stroke="${ACCENT}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(gauge * level).toFixed(1)} ${gauge.toFixed(1)}" transform="rotate(-90 315 315)"/>`,
    `<circle cx="315" cy="315" r="240" fill="#2f2823"/>`,
    `<circle cx="315" cy="315" r="${radius.toFixed(1)}" fill="${color.fill}" stroke="#ffffff55" stroke-width="2"/>`,
    ...[0.86, 0.72].map(
      (ring) =>
        `<circle cx="315" cy="315" r="${(radius * ring).toFixed(1)}" fill="none" stroke="#00000022" stroke-width="3"/>`,
    ),
    `<circle cx="315" cy="315" r="96" fill="#2f2823"/><circle cx="315" cy="315" r="44" fill="#1c1714"/>`,
    text(640, 110, fit(card.brand ?? "Unknown brand", 32).toUpperCase(), {
      size: 24,
      weight: 700,
      fill: "#b9aba0",
    }),
    text(640, 186, fit(heading(card), 18), { size: 54, weight: 800, fill: "#fff7ee" }),
    text(640, 236, fit(subheading(card), 36), { size: 28, fill: "#b9aba0" }),
    text(640, 326, remainingText(card, weight) ?? "Weight not recorded", {
      size: 40,
      weight: 700,
      fill: "#ffa45c",
    }),
    ...facts.map(
      ([label, value], index) =>
        text(640, 392 + index * 38, label, { size: 24, fill: "#b9aba0" }) +
        text(800, 392 + index * 38, value, { size: 24, fill: "#fff7ee" }),
    ),
    signature(1140, 600, "#b9aba0", "end"),
  ].join("");
}

function specCard(card: FilamentShare, weight: FormatWeight): string {
  const colors = colorsOf(card);
  const cells: [string, string | null][] = [
    ["MATERIAL", card.material],
    ["FINISH", card.finish],
    ["DIAMETER", card.diameter === null ? null : `${card.diameter} mm`],
    ["DENSITY", card.density === null ? null : `${card.density} g/cm³`],
    ["NOZZLE", range(card.nozzle, "°C")],
    ["BED", range(card.bed, "°C")],
    [
      "COLOR",
      card.colors.length
        ? `#${card.colors[0]}${card.colors.length > 1 ? ` +${card.colors.length - 1}` : ""}`
        : null,
    ],
    ["TD", card.td === null ? null : String(card.td)],
    ["NET WEIGHT", card.initial === null ? null : weight(card.initial)],
    ["REMAINING", card.remaining === null ? null : weight(card.remaining)],
    ...(card.price ? ([["PRICE", card.price]] as [string, string][]) : []),
  ];
  return [
    rect(0, 0, WIDTH, HEIGHT, "#ffffff"),
    ...colors.map((color, index) =>
      rect((index * WIDTH) / colors.length, 0, WIDTH / colors.length, 90, `#${color}`),
    ),
    rect(0, 90, WIDTH, 3, INK),
    text(50, 158, fit(card.brand ?? "Unknown brand", 40).toUpperCase(), {
      size: 24,
      weight: 700,
      fill: MUTED,
      mono: true,
    }),
    text(50, 220, fit(heading(card), 34), { size: 48, weight: 800 }),
    ...cells.map(([label, value], index) => {
      const x = 50 + (index % 4) * 280;
      const y = 262 + Math.floor(index / 4) * 104;
      return (
        rect(x, y, 260, 1.5, INK) +
        text(x, y + 30, label, { size: 18, fill: MUTED, mono: true }) +
        text(x, y + 70, fit(value ?? "—", 16), { size: 30, weight: 600, mono: true })
      );
    }),
    signature(1150, 605, MUTED, "end"),
  ].join("");
}

const FILAMENT_STYLES = {
  swatch: swatchCard,
  spool: spoolCard,
  spec: specCard,
} satisfies Record<CardStyle, (card: FilamentShare, weight: FormatWeight) => string>;

const tile = (x: number, y: number, width: number, value: string, label: string): string =>
  rect(x, y, width, 150, "#ffffff", 20, ` stroke="${LINE}" stroke-width="2"`) +
  // A shortened total would read as a different number, so long ones get smaller type instead.
  text(x + 24, y + 80, value, {
    size: Math.min(48, Math.floor((width - 48) / (value.length * 0.62))),
    weight: 800,
  }) +
  text(x + 24, y + 122, label, { size: 22, fill: MUTED });

const statTiles = (stats: InventoryShare, weight: FormatWeight): [string, string][] => [
  [stats.spools.toLocaleString(), stats.spools === 1 ? "spool" : "spools"],
  [weight(stats.remaining), "filament remaining"],
  [stats.materials.toLocaleString(), stats.materials === 1 ? "material" : "materials"],
  [stats.brands.toLocaleString(), stats.brands === 1 ? "brand" : "brands"],
  [stats.colors.toLocaleString(), stats.colors === 1 ? "color family" : "color families"],
  [stats.runningLow.toLocaleString(), "running low"],
  ...(stats.spend ? ([[stats.spend, "recorded spend"]] as [string, string][]) : []),
];

/** A word-sized line of the trend with its latest point marked. */
export function sparklinePath(
  values: readonly number[],
  x: number,
  y: number,
  width: number,
  height: number,
): { path: string; end: [number, number] } | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const points = values.map((value, index): [number, number] => [
    x + (index * width) / (values.length - 1),
    span ? y + height - ((value - min) / span) * height : y + height / 2,
  ]);
  return {
    path: points
      .map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`)
      .join(" "),
    end: points.at(-1)!,
  };
}

const section = (y: number, title: string): string => text(60, y, title, { size: 28, weight: 750 });

/** Each section returns its markup and the height it used, so absent data leaves no gap. */
function detailSections(
  stats: InventoryShare,
  weight: FormatWeight,
  start: number,
): { body: string; end: number } {
  const detail = stats.detail!;
  const body: string[] = [];
  let y = start;

  const trend = sparklinePath(detail.trend, 60, y + 30, 960, 100);
  if (trend) {
    const change = detail.trend.at(-1)! - detail.trend[0]!;
    body.push(
      section(y, "Remaining filament over time"),
      text(1020, y, `${change < 0 ? "−" : "+"}${weight(Math.abs(change))}`, {
        size: 26,
        weight: 700,
        anchor: "end",
      }),
      `<path d="${trend.path}" fill="none" stroke="${ACCENT}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`,
      `<circle cx="${trend.end[0]}" cy="${trend.end[1]}" r="8" fill="${ACCENT}"/>`,
    );
    y += 190;
  }

  const total = detail.materials.reduce((sum, row) => sum + row.grams, 0);
  if (total > 0) {
    const circle = 2 * Math.PI * 100;
    let turned = 0;
    body.push(section(y, "By material"));
    detail.materials.forEach((row, index) => {
      const share = row.grams / total;
      const color = SERIES[index % SERIES.length]!;
      body.push(
        `<circle cx="180" cy="${y + 160}" r="100" fill="none" stroke="${color}" stroke-width="56" stroke-dasharray="${(share * circle).toFixed(2)} ${circle.toFixed(2)}" stroke-dashoffset="${(-turned * circle).toFixed(2)}" transform="rotate(-90 180 ${y + 160})"/>`,
        rect(370, y + 34 + index * 38, 22, 22, color, 5),
        text(406, y + 53 + index * 38, fit(row.label, 26), { size: 24 }),
        text(1020, y + 53 + index * 38, `${weight(row.grams)} · ${Math.round(share * 100)}%`, {
          size: 24,
          fill: MUTED,
          anchor: "end",
        }),
      );
      turned += share;
    });
    y += 350;
  }

  if (detail.swatches.length) {
    body.push(section(y, "Color wall"));
    detail.swatches.forEach((swatch, index) => {
      const cx = 90 + (index % 12) * 82;
      const cy = y + 56 + Math.floor(index / 12) * 82;
      body.push(
        `<circle cx="${cx}" cy="${cy}" r="32" fill="#${swatch.hex}" stroke="${INK}" stroke-opacity="0.25" stroke-width="2"/>`,
      );
    });
    y += 72 + Math.ceil(detail.swatches.length / 12) * 82;
  }

  if (detail.brands.length) {
    const max = Math.max(...detail.brands.map((row) => row.grams), 1);
    body.push(section(y, "By brand"));
    detail.brands.forEach((row, index) => {
      const top = y + 24 + index * 46;
      body.push(
        text(60, top + 26, fit(row.label, 18), { size: 24 }),
        rect(330, top + 8, Math.max(4, (480 * row.grams) / max), 24, ACCENT, 5),
        text(1020, top + 28, weight(row.grams), { size: 24, fill: MUTED, anchor: "end" }),
      );
    });
    y += 70 + detail.brands.length * 46;
  }

  const fullest = Math.max(...detail.fill);
  if (fullest > 0) {
    body.push(section(y, "How full the spools are"));
    detail.fill.forEach((spools, index) => {
      const x = 60 + index * 196;
      const height = (140 * spools) / fullest;
      body.push(
        rect(x, y + 190 - height, 172, height, ACCENT, 6),
        text(x + 86, y + 180 - height, spools.toLocaleString(), {
          size: 22,
          weight: 700,
          anchor: "middle",
        }),
        text(x + 86, y + 222, `${index * 20}–${(index + 1) * 20}%`, {
          size: 22,
          fill: MUTED,
          anchor: "middle",
        }),
      );
    });
    y += 270;
  }
  return { body: body.join(""), end: y };
}

export function describeStats(stats: InventoryShare, weight: FormatWeight): string {
  const totals = statTiles(stats, weight).map(([value, label]) => `${value} ${label}`);
  const materials = stats.detail?.materials.map((row) => `${row.label} ${weight(row.grams)}`) ?? [];
  return [
    `Filament inventory on ${stats.date}`,
    totals.join(", "),
    ...(materials.length ? [`By material: ${materials.join(", ")}`] : []),
  ].join(". ");
}

function statsSvg(stats: InventoryShare, weight: FormatWeight): CardSvg {
  const width = 1080;
  const tiles = statTiles(stats, weight);
  const tileRows = Math.ceil(tiles.length / 3);
  const header =
    text(60, 100, "My filament shelf", { size: 52, weight: 800 }) +
    text(1020, 100, stats.date, { size: 24, fill: MUTED, anchor: "end" }) +
    tiles
      .map(([value, label], index) =>
        tile(60 + (index % 3) * 326, 140 + Math.floor(index / 3) * 170, 308, value, label),
      )
      .join("");
  let y = 140 + tileRows * 170 + 50;
  let detail = "";
  if (stats.detail) {
    const sections = detailSections(stats, weight, y);
    detail = sections.body;
    y = sections.end;
  }
  const note = stats.unknownWeights
    ? text(60, y + 10, `${stats.unknownWeights.toLocaleString()} without a recorded weight`, {
        size: 20,
        fill: MUTED,
      })
    : "";
  const height = y + 60;
  return wrap(
    width,
    height,
    describeStats(stats, weight),
    rect(0, 0, width, height, PAPER) +
      header +
      detail +
      note +
      signature(1020, y + 10, MUTED, "end"),
  );
}

export function renderCard(data: ShareData, style: CardStyle, weight: FormatWeight): CardSvg {
  if (data.kind === "stats") return statsSvg(data, weight);
  return wrap(WIDTH, HEIGHT, describeFilament(data, weight), FILAMENT_STYLES[style](data, weight));
}
