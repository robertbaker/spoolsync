import {
  ASSISTANT_APP_ROUTES,
  normalizeAssistantSettingChanges,
  SPOOLSYNC_ASSISTANT_SETTINGS,
  type AssistantAppRoute,
  type AssistantToolCall,
  type AssistantToolResult,
} from "@spoolsync/core/assistant";
import { pairKey, type MatchDecisions } from "@spoolsync/core/core/match";
import { SOURCE_LABELS, type CommonSpool, type LoadResult } from "@spoolsync/core/core/model";
import { isRunningLow } from "@spoolsync/core/core/stock";
import {
  ARRANGE_STRATEGIES,
  arrangeOrganizeSpools,
  checkInventoryHealth,
  combinedInventoryCsv,
  decideOrganizeCard,
  defaultOrganizeState,
  findDuplicateSpools,
  findOrganizeCards,
  HEALTH_ISSUES,
  HEALTH_LABELS,
  isOrganizeMove,
  moveOrganizeSpool,
  organizeCards,
  organizeShelves,
  organizeSummary,
  parseOrganizeState,
  remainingBy,
  remainingByMaterial,
  reorderItems,
  reviewCounts,
  serializeOrganizeState,
  shelfStats,
  spoolKey,
  summarizeInventory,
  type ArrangeStrategy,
  type HealthCorrection,
  type HealthIssue,
  type OrganizeCard,
  type OrganizeState,
  type Shelf,
} from "@spoolsync/core/workflow";

import { local, read, write } from "~/lib/browser/storage/access";
import { getLocale, setLocale, type Locale } from "~/lib/i18n";
import { currentLowStockRule, loadLowStockPercent, saveLowStockPercent } from "~/lib/low-stock";
import { readPreferences, updatePreferences } from "~/lib/preferences";
import { sampleInventories, saveSampleInventories } from "~/lib/sample-data";
import {
  readDisplaySettings,
  updateDisplaySettings,
  type CurrencyCode,
  type WeightUnit,
} from "~/lib/units";
import { announceChange } from "~/scripts/load/state";
import type { SyncSession } from "~/scripts/sync/session";

import { readAssistantPrefs, saveAssistantPrefs } from "./ai-settings";
import { ORGANIZE_CHANGED } from "./organize-events";
import { applyTheme, readTheme, saveTheme, type ThemeMode } from "./theme-settings";

export interface AssistantRuntimeContext {
  route: string;
  session: SyncSession | null;
  inventories: readonly LoadResult[];
  stagedFixCount: number;
  stageHealthCorrection(correction: HealthCorrection, editingId: number | null): boolean;
  onSyncChanged(): void;
  onSettingsChanged(): void;
  navigate(hash: string): void;
  openOverlay(overlay: "palette" | "shortcuts" | "setup" | "tour", query?: string): void;
}

const EMPTY_DECISIONS: MatchDecisions = { confirmed: [], rejected: [] };

function allSpoolsWithSource(inventories: readonly LoadResult[]) {
  const rows: Array<{ source: string; sourceLabel: string; spool: CommonSpool }> = [];
  for (const inv of inventories) {
    const sourceLabel = SOURCE_LABELS[inv.source] ?? inv.source;
    for (const spool of inv.spools) {
      rows.push({ source: inv.source, sourceLabel, spool });
    }
  }
  return rows;
}

function clampLimit(raw: unknown, fallback: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(Math.trunc(num), max);
}

const ORGANIZE_KEY = "spoolsync:organize";
const ORGANIZE_STATUS_FILTERS = [
  "all",
  "pending",
  "placed",
  "missing",
  "moves",
  "unplaced",
] as const;

function saveOrganizeState(state: OrganizeState): boolean {
  try {
    const saved = write(local, ORGANIZE_KEY, serializeOrganizeState(state));
    if (saved && typeof document !== "undefined")
      document.dispatchEvent(new CustomEvent(ORGANIZE_CHANGED));
    return saved;
  } catch {
    return false;
  }
}

function loadOrganizeContext(inventories: readonly LoadResult[]): {
  state: OrganizeState;
  hasSavedState: boolean;
  spools: CommonSpool[];
  cards: OrganizeCard[];
  shelves: Shelf[];
} {
  let state = defaultOrganizeState();
  let hasSavedState = false;
  try {
    const saved = read(local, ORGANIZE_KEY);
    if (saved) {
      state = parseOrganizeState(saved);
      hasSavedState = true;
    }
  } catch {
    state = defaultOrganizeState();
  }
  const spools = inventories.flatMap((inv) => inv.spools);
  const cards = organizeCards(spools, state);
  const shelves = organizeShelves(cards, state.layout, state.lockedSlots);
  return { state, hasSavedState, spools, cards, shelves };
}

function listOpenShelfSlots(shelves: readonly Shelf[], limit: number) {
  const open: Array<{
    location: string;
    unit: string;
    tier: string;
    slot: number;
    tierMaterials: string[];
  }> = [];
  for (const shelf of shelves) {
    for (const tier of shelf.tiers) {
      const tierMaterials = [
        ...new Set(
          tier.slots
            .flatMap((slot) => slot.cards.map((card) => card.spool.material?.trim() ?? ""))
            .filter(Boolean),
        ),
      ];
      if (tier.capacity > 0) {
        const used = tier.slots[0]?.cards.length ?? 0;
        if (used < tier.capacity) {
          open.push({
            location: tier.slots[0]?.location || shelf.unit,
            unit: shelf.unit,
            tier: tier.tier,
            slot: 0,
            tierMaterials,
          });
        }
        if (open.length >= limit) return open;
        continue;
      }
      for (const slot of tier.slots) {
        if (slot.slot <= 0 || slot.locked || slot.cards.length > 0) continue;
        open.push({
          location: slot.location,
          unit: shelf.unit,
          tier: tier.tier,
          slot: slot.slot,
          tierMaterials,
        });
        if (open.length >= limit) return open;
      }
    }
  }
  return open;
}

export async function runSpoolSyncAssistantTool(
  call: AssistantToolCall,
  ctx: AssistantRuntimeContext,
): Promise<AssistantToolResult> {
  const args = call.arguments;
  const lowStockPercent = loadLowStockPercent();
  const lowStockRule = currentLowStockRule();

  switch (call.name) {
    case "get_status": {
      const summaries = ctx.inventories.map((inv) => summarizeInventory(inv, lowStockRule));
      const health = checkInventoryHealth(ctx.inventories);
      const sync = ctx.session && ctx.session.loaded.size >= 2 ? reviewCounts(ctx.session) : null;
      return {
        ok: true,
        content: {
          route: ctx.route,
          loadedSources: summaries.map((s) => ({
            source: s.source,
            label: SOURCE_LABELS[s.source] ?? s.source,
            spools: s.spools,
            remainingGrams: s.remainingGrams,
            runningLow: s.runningLow,
          })),
          totalSpools: summaries.reduce((sum, s) => sum + s.spools, 0),
          totalRemainingG: summaries.reduce((sum, s) => sum + s.remainingGrams, 0),
          healthAffectedSpools: health.affected,
          stagedHealthFixes: ctx.stagedFixCount,
          pendingSyncSuggestions: sync?.suggestionCount ?? 0,
          syncConflicts: sync?.conflictCount ?? 0,
        },
      };
    }

    case "list_spools": {
      const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
      const sourceFilter = typeof args.source === "string" ? args.source.trim().toLowerCase() : "";
      const materialFilter =
        typeof args.material === "string" ? args.material.trim().toLowerCase() : "";
      const brandFilter = typeof args.brand === "string" ? args.brand.trim().toLowerCase() : "";
      const lowOnly = args.lowStockOnly === true;
      const limit = clampLimit(args.limit, 30, 100);

      const all = allSpoolsWithSource(ctx.inventories);
      const matched = all.filter(({ source, spool }) => {
        if (sourceFilter && source.toLowerCase() !== sourceFilter) return false;
        if (materialFilter && (spool.material ?? "").toLowerCase() !== materialFilter) return false;
        if (brandFilter && (spool.vendor ?? "").toLowerCase() !== brandFilter) return false;
        if (lowOnly && !isRunningLow(spool, lowStockRule)) return false;
        if (query) {
          const hay = [
            spool.sourceId,
            spool.vendor,
            spool.material,
            spool.name,
            ...spool.colors,
            spool.location,
            spool.comment,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      return {
        ok: true,
        content: {
          totalMatched: matched.length,
          returned: Math.min(matched.length, limit),
          spools: matched.slice(0, limit).map(({ source, spool }) => ({
            key: `${source}:${spool.sourceId}`,
            source,
            brand: spool.vendor,
            material: spool.material,
            name: spool.name,
            colors: spool.colors,
            remainingG: spool.remainingWeight,
            initialG: spool.initialWeight,
            location: spool.location,
          })),
        },
      };
    }

    case "inventory_stats": {
      const decisions = ctx.session?.matchDecisions() ?? EMPTY_DECISIONS;
      const summaries = ctx.inventories.map((inv) => summarizeInventory(inv, lowStockRule));
      const groupBy =
        args.groupBy === "brand" ||
        args.groupBy === "source" ||
        args.groupBy === "location" ||
        args.groupBy === "material"
          ? args.groupBy
          : "material";

      let breakdown: Array<{ name: string; spools: number; remainingG: number }>;
      let totalRemainingG: number;
      if (groupBy === "source") {
        breakdown = summaries.map((s) => ({
          name: SOURCE_LABELS[s.source] ?? s.source,
          spools: s.spools,
          remainingG: s.remainingGrams,
        }));
        totalRemainingG = summaries.reduce((sum, s) => sum + s.remainingGrams, 0);
      } else {
        const field = groupBy === "brand" ? "vendor" : groupBy;
        const result =
          field === "material"
            ? remainingByMaterial(ctx.inventories, decisions, 20)
            : remainingBy(field, ctx.inventories, decisions, 20);
        breakdown = result.rows.map((row) => ({
          name: row.material,
          spools: row.spools,
          remainingG: row.grams,
        }));
        totalRemainingG = result.totalGrams;
      }

      return {
        ok: true,
        content: {
          totalSpools: summaries.reduce((sum, s) => sum + s.spools, 0),
          totalRemainingG,
          groupBy,
          breakdown,
        },
      };
    }

    case "health_report": {
      const report = checkInventoryHealth(ctx.inventories);
      const issueFilter = HEALTH_ISSUES.find((issue) => issue === args.issue);
      const limit = clampLimit(args.limit, 25, 100);
      const byKey = new Map<string, CommonSpool>();
      for (const inv of ctx.inventories) {
        for (const spool of inv.spools) {
          byKey.set(`${inv.source}:${spool.sourceId}`, spool);
        }
      }
      const findings: Array<{
        spoolKey: string;
        issues: string[];
        brand: string | null;
        material: string | null;
        name: string | null;
      }> = [];
      for (const [key, issues] of report.byKey) {
        if (issueFilter && !issues.includes(issueFilter)) continue;
        const spool = byKey.get(key);
        findings.push({
          spoolKey: key,
          issues: issues.map((issue) => HEALTH_LABELS[issue] ?? issue),
          brand: spool?.vendor ?? null,
          material: spool?.material ?? null,
          name: spool?.name ?? null,
        });
        if (findings.length >= limit) break;
      }
      return {
        ok: true,
        content: {
          spoolsChecked: report.spools,
          affectedSpools: report.affected,
          issueCounts: Object.entries(report.counts)
            .filter(([, count]) => count > 0)
            .map(([issue, count]) => ({
              issue,
              label: HEALTH_LABELS[issue as HealthIssue] ?? issue,
              count,
            })),
          findings,
        },
      };
    }

    case "reorder_list": {
      const limit = clampLimit(args.limit, 30, 100);
      const decisions = ctx.session?.matchDecisions() ?? EMPTY_DECISIONS;
      const items = reorderItems(ctx.inventories, decisions, lowStockRule);
      return {
        ok: true,
        content: {
          lowStockPercent,
          totalItems: items.length,
          items: items.slice(0, limit).map(({ spool, fraction }) => ({
            spoolKey: `${spool.source}:${spool.sourceId}`,
            brand: spool.vendor,
            material: spool.material,
            name: spool.name,
            remainingG: spool.remainingWeight,
            initialG: spool.initialWeight,
            percentLeft: fraction === null ? null : Math.round(fraction * 100),
          })),
        },
      };
    }

    case "find_duplicates": {
      const limit = clampLimit(args.limit, 20, 50);
      const rejected = new Set((ctx.session?.matchDecisions() ?? EMPTY_DECISIONS).rejected);
      const groups = findDuplicateSpools(ctx.inventories, {
        isDifferent: (a, b) => rejected.has(pairKey(spoolKey(a), spoolKey(b))),
      });
      return {
        ok: true,
        content: {
          totalGroups: groups.length,
          groups: groups.slice(0, limit).map((group) => ({
            id: group.id,
            source: group.source,
            reasons: group.reasons,
            spools: group.spools.map((spool) => ({
              spoolKey: `${spool.source}:${spool.sourceId}`,
              brand: spool.vendor,
              material: spool.material,
              name: spool.name,
              remainingG: spool.remainingWeight,
            })),
          })),
        },
      };
    }

    case "sync_review_status": {
      if (!ctx.session || ctx.session.loaded.size < 2) {
        return {
          ok: true,
          content: {
            ready: false,
            reason: "Load at least two inventory sources to compare and sync.",
          },
        };
      }
      const counts = reviewCounts(ctx.session);
      return {
        ok: true,
        content: {
          ready: true,
          sources: [...ctx.session.loaded.keys()],
          ...counts,
        },
      };
    }

    case "get_organize_summary": {
      const { state, hasSavedState, cards, shelves } = loadOrganizeContext(ctx.inventories);
      const summary = organizeSummary(cards);
      const stats = shelfStats(shelves, cards);
      return {
        ok: true,
        content: {
          hasSavedState,
          ...summary,
          unplaced: cards.filter((card) => !card.target).length,
          moves: cards.filter((card) => isOrganizeMove(card)).length,
          shelfStats: stats,
          units: shelves.map((shelf) => ({
            unit: shelf.unit,
            unitType: state.unitTypes[shelf.unit] ?? null,
            tiers: shelf.tiers.length,
          })),
        },
      };
    }

    case "list_organize_spools": {
      const { cards } = loadOrganizeContext(ctx.inventories);
      const query = typeof args.query === "string" ? args.query.trim() : "";
      const rawStatus = typeof args.status === "string" ? args.status.trim().toLowerCase() : "all";
      const status = ORGANIZE_STATUS_FILTERS.includes(
        rawStatus as (typeof ORGANIZE_STATUS_FILTERS)[number],
      )
        ? (rawStatus as (typeof ORGANIZE_STATUS_FILTERS)[number])
        : "all";
      const limit = clampLimit(args.limit, 30, 100);

      const searched = query ? findOrganizeCards(cards, query) : cards;
      const matched =
        status === "all"
          ? searched
          : status === "unplaced"
            ? searched.filter((card) => !card.target)
            : status === "moves"
              ? searched.filter((card) => isOrganizeMove(card))
              : searched.filter((card) => card.status === status);

      return {
        ok: true,
        content: {
          statusFilter: status,
          totalMatched: matched.length,
          returned: Math.min(matched.length, limit),
          spools: matched.slice(0, limit).map((card) => ({
            key: card.key,
            source: card.spool.source,
            brand: card.spool.vendor,
            material: card.spool.material,
            name: card.spool.name,
            colors: card.spool.colors,
            remainingG: card.spool.remainingWeight,
            currentLocation: card.spool.location?.trim() || null,
            targetLocation: card.target || null,
            status: card.status,
            isMove: isOrganizeMove(card),
          })),
        },
      };
    }

    case "suggest_organize_spot": {
      const { state, spools, cards, shelves } = loadOrganizeContext(ctx.inventories);
      const limit = clampLimit(args.limit, 10, 30);
      const key = typeof args.spoolKey === "string" ? args.spoolKey.trim() : "";
      const openSlots = listOpenShelfSlots(shelves, limit);

      if (!key) {
        return {
          ok: true,
          content: {
            shelfStats: shelfStats(shelves, cards),
            openSlots,
          },
        };
      }

      const card = cards.find((item) => item.key === key);
      if (!card) {
        return {
          ok: false,
          error: `Spool "${key}" was not found in loaded unarchived spools.`,
        };
      }

      const { [key]: _removedDecision, ...decisions } = state.decisions;
      const { [key]: _removedPlan, [card.spool.sourceId]: _removedBarePlan, ...plan } = state.plan;
      const tempState: OrganizeState = { ...state, decisions, plan };
      const tempCards = organizeCards(spools, tempState);
      const arranged = arrangeOrganizeSpools(tempState, tempCards, { keepPlaced: true });
      const suggestedLocation = arranged.state.plan[key] || null;

      return {
        ok: true,
        content: {
          spoolKey: key,
          brand: card.spool.vendor,
          material: card.spool.material,
          name: card.spool.name,
          currentLocation: card.spool.location?.trim() || null,
          currentTarget: card.target || null,
          suggestedLocation,
          openSlots,
        },
      };
    }

    case "move_organize_spool": {
      const key = typeof args.spoolKey === "string" ? args.spoolKey.trim() : "";
      if (!key) {
        return { ok: false, error: "spoolKey is required." };
      }
      if (typeof args.location !== "string") {
        return { ok: false, error: "location must be a string." };
      }
      const location = args.location.trim();
      const { state, cards } = loadOrganizeContext(ctx.inventories);
      const card = cards.find((item) => item.key === key);
      if (!card) {
        return {
          ok: false,
          error: `Spool "${key}" was not found in loaded unarchived spools.`,
        };
      }
      const nextState = moveOrganizeSpool(state, key, location);
      if (!saveOrganizeState(nextState)) {
        return { ok: false, error: "Could not save Organize state to local storage." };
      }
      return {
        ok: true,
        content: {
          spoolKey: key,
          previousTarget: card.target || null,
          targetLocation: location || null,
          saved: true,
        },
      };
    }

    case "decide_organize_spool": {
      const key = typeof args.spoolKey === "string" ? args.spoolKey.trim() : "";
      if (!key) {
        return { ok: false, error: "spoolKey is required." };
      }
      const status = args.status;
      if (status !== "placed" && status !== "missing") {
        return { ok: false, error: "status must be 'placed' or 'missing'." };
      }
      const { state, spools, cards } = loadOrganizeContext(ctx.inventories);
      const card = cards.find((item) => item.key === key);
      if (!card) {
        return {
          ok: false,
          error: `Spool "${key}" was not found in loaded unarchived spools.`,
        };
      }
      const nextState = decideOrganizeCard(state, card, status, new Date());
      if (!saveOrganizeState(nextState)) {
        return { ok: false, error: "Could not save Organize state to local storage." };
      }
      const summary = organizeSummary(organizeCards(spools, nextState));
      return {
        ok: true,
        content: {
          spoolKey: key,
          status,
          targetLocation: card.target || null,
          saved: true,
          summary,
        },
      };
    }

    case "arrange_organize_spools": {
      let strategy: ArrangeStrategy = "material-color";
      if (args.strategy !== undefined) {
        if (
          typeof args.strategy !== "string" ||
          !(ARRANGE_STRATEGIES as readonly string[]).includes(args.strategy)
        ) {
          return {
            ok: false,
            error: `strategy must be one of: ${ARRANGE_STRATEGIES.join(", ")}.`,
          };
        }
        strategy = args.strategy as ArrangeStrategy;
      }
      const keepPlaced = typeof args.keepPlaced === "boolean" ? args.keepPlaced : true;
      const skipEmpty = typeof args.skipEmpty === "boolean" ? args.skipEmpty : false;
      const { state, spools, cards } = loadOrganizeContext(ctx.inventories);
      const arranged = arrangeOrganizeSpools(state, cards, {
        strategy,
        keepPlaced,
        skipEmpty,
      });
      if (!saveOrganizeState(arranged.state)) {
        return { ok: false, error: "Could not save Organize state to local storage." };
      }
      const nextCards = organizeCards(spools, arranged.state);
      const summary = organizeSummary(nextCards);
      return {
        ok: true,
        content: {
          strategy,
          keepPlaced,
          skipEmpty,
          unplaced: arranged.unplaced,
          unplacedBreakdown: arranged.unplacedBreakdown,
          ...summary,
          moves: nextCards.filter((card) => isOrganizeMove(card)).length,
          saved: true,
        },
      };
    }

    case "export_inventory_csv": {
      if (!ctx.inventories.length) {
        return { ok: false, error: "No inventories are loaded to export." };
      }
      const { csv, rows } = combinedInventoryCsv(ctx.inventories);
      return {
        ok: true,
        content: { exported: true, filename: "spoolsync-inventory.csv", rows, bytes: csv.length },
        download: {
          filename: "spoolsync-inventory.csv",
          content: csv,
          mimeType: "text/csv;charset=utf-8",
        },
      };
    }

    case "navigate_app": {
      const route = String(args.route ?? "") as AssistantAppRoute;
      if (!ASSISTANT_APP_ROUTES.includes(route)) {
        return { ok: false, error: `Unknown route "${route}".` };
      }
      const search = new URLSearchParams();
      if (typeof args.spool === "string" && args.spool.trim())
        search.set("spool", args.spool.trim());
      if (typeof args.issue === "string" && args.issue.trim())
        search.set("issue", args.issue.trim());
      const query = search.toString();
      ctx.navigate(`#/${route}${query ? `?${query}` : ""}`);
      return { ok: true, content: { navigatedTo: route, query: query || null } };
    }

    case "open_ui_overlay": {
      const overlay = String(args.overlay ?? "");
      if (
        overlay !== "palette" &&
        overlay !== "shortcuts" &&
        overlay !== "setup" &&
        overlay !== "tour"
      ) {
        return { ok: false, error: `Unknown overlay "${overlay}".` };
      }
      ctx.openOverlay(overlay, typeof args.query === "string" ? args.query : "");
      return { ok: true, content: { opened: overlay } };
    }

    case "list_settings": {
      const display = readDisplaySettings();
      const prefs = readPreferences();
      const assistantPrefs = readAssistantPrefs();
      const theme = readTheme();
      const values: Record<string, unknown> = {
        "display.weightUnit": display.weightUnit,
        "display.currency": display.currency || "none",
        "display.language": getLocale(),
        "inventory.lowStockPercent": loadLowStockPercent(),
        "sync.autoFetch": prefs.autoFetch === true,
        "appearance.mode": theme,
        "assistant.showFab": assistantPrefs.showFab,
      };
      return {
        ok: true,
        content: SPOOLSYNC_ASSISTANT_SETTINGS.map((spec) => ({
          ...spec,
          value: values[spec.id],
        })),
      };
    }

    case "update_settings": {
      const parsed = normalizeAssistantSettingChanges(SPOOLSYNC_ASSISTANT_SETTINGS, args);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      for (const { spec, value } of parsed.changes) {
        if (spec.id === "display.weightUnit") {
          updateDisplaySettings({ weightUnit: value as WeightUnit });
        } else if (spec.id === "display.currency") {
          updateDisplaySettings({ currency: value === "none" ? "" : (value as CurrencyCode) });
        } else if (spec.id === "display.language") {
          setLocale(value as Locale);
        } else if (spec.id === "inventory.lowStockPercent") {
          saveLowStockPercent(Number(value));
        } else if (spec.id === "sync.autoFetch") {
          updatePreferences({ autoFetch: value === true ? true : undefined });
        } else if (spec.id === "appearance.mode") {
          const mode = value as ThemeMode;
          saveTheme(mode);
          if (typeof document !== "undefined") applyTheme(mode, document.documentElement);
        } else if (spec.id === "assistant.showFab") {
          saveAssistantPrefs({ showFab: value === true });
        }
      }
      ctx.onSettingsChanged();
      return {
        ok: true,
        content: {
          updated: parsed.changes.map(({ spec, value }) => ({ id: spec.id, value })),
        },
      };
    }

    case "load_sample_data": {
      if (ctx.inventories.length > 0) {
        return {
          ok: false,
          error:
            "Inventories are already loaded. Clear them in Settings before loading sample data.",
        };
      }
      const samples = await sampleInventories();
      const saved = saveSampleInventories(samples);
      if (!saved) {
        return { ok: false, error: "Could not save sample inventories to session storage." };
      }
      announceChange();
      return {
        ok: true,
        content: {
          loaded: samples.map((inv) => ({ source: inv.source, spools: inv.spools.length })),
        },
      };
    }

    case "stage_health_fix": {
      const spoolKey = typeof args.spoolKey === "string" ? args.spoolKey.trim() : "";
      const [source, ...rest] = spoolKey.split(":");
      const sourceId = rest.join(":");
      const inv = ctx.inventories.find((item) => item.source === source);
      const spool = inv?.spools.find((item) => item.sourceId === sourceId);
      if (!inv || !spool) {
        return { ok: false, error: `Spool "${spoolKey}" was not found in loaded inventories.` };
      }
      const field = args.field;
      if (field !== "remainingWeight" && field !== "location") {
        return { ok: false, error: "Field must be 'remainingWeight' or 'location'." };
      }
      const correction: HealthCorrection =
        field === "remainingWeight"
          ? {
              issue: "missing-weight",
              spoolKeys: new Set([spoolKey]),
              value: Number(args.value),
            }
          : {
              issue: "missing-location",
              spoolKeys: new Set([spoolKey]),
              value: String(args.value ?? "").trim(),
            };
      if (
        field === "remainingWeight" &&
        (typeof correction.value !== "number" ||
          !Number.isFinite(correction.value) ||
          correction.value < 0)
      ) {
        return { ok: false, error: "remainingWeight must be a non-negative number." };
      }
      if (field === "location" && !correction.value) {
        return { ok: false, error: "location must be a non-empty string." };
      }
      const staged = ctx.stageHealthCorrection(correction, null);
      if (!staged) {
        return { ok: false, error: "Could not stage that health fix (check value bounds)." };
      }
      return {
        ok: true,
        content: { staged: { spoolKey, field, value: correction.value } },
      };
    }

    case "accept_all_suggestions": {
      if (!ctx.session || ctx.session.loaded.size < 2) {
        return { ok: false, error: "Load at least two sources before accepting sync suggestions." };
      }
      const accepted = ctx.session.decideAll(true);
      ctx.onSyncChanged();
      const after = reviewCounts(ctx.session);
      return {
        ok: true,
        content: {
          accepted,
          remainingSuggestions: after.suggestionCount,
          conflicts: after.conflictCount,
        },
      };
    }

    case "clear_inventories": {
      const count = ctx.inventories.length;
      if (count === 0) {
        return { ok: true, content: { cleared: 0, message: "No inventories were loaded." } };
      }
      try {
        for (const key of Object.keys(window.sessionStorage)) {
          if (key.startsWith("spoolsync:load:")) window.sessionStorage.removeItem(key);
        }
        announceChange();
      } catch {
        return { ok: false, error: "Could not access session storage to clear inventories." };
      }
      return { ok: true, content: { clearedSources: count } };
    }

    default:
      return { ok: false, error: `Unsupported tool "${call.name}".` };
  }
}
