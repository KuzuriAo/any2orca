// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What the plate view says about the filaments a plate uses: a mark for a plate that needs more at the same height
 * than the U1 prints with, or more in all than it has toolheads, a compact swap plan when one exists, and a safe
 * color for each swatch.
 */
import { colorList, swapSheet, type ColorList, type FilamentSlotInfo, type FilamentSwap, type HiddenMark, type PlateFilaments, type SwapPlan, type SwapSheet } from "any2orca";

/** The U1 prints with four filaments at a time, one per toolhead. */
export const U1_TOOLHEADS = 4;

/** Shown when a filament's color in the file isn't a plain hex color: the file is untrusted, and the value goes into a style. */
export const NEUTRAL_SWATCH = "#808080";

/** A filament's color as a value that is safe in a style: "#RGB", "#RRGGBB" or "#RRGGBBAA", or a neutral gray. */
export function swatchColor(color: string | undefined): string {
  return typeof color === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color : NEUTRAL_SWATCH;
}

export interface PlateFilamentSummary {
  kind: "too-many-at-once" | "needs-changes";
  text: string;
}

/** The mark for a plate, or null when the U1 prints it with the filaments it has loaded. */
export function plateFilamentSummary(plate: Pick<PlateFilaments, "filaments" | "mostAtOnce">, toolheads: number): PlateFilamentSummary | null {
  if (plate.mostAtOnce > toolheads) {
    return { kind: "too-many-at-once", text: `Needs ${plate.mostAtOnce} filaments at the same height; the U1 prints with ${toolheads}` };
  }
  if (plate.filaments.length > toolheads) {
    return { kind: "needs-changes", text: `${plate.filaments.length} filaments, ${plate.mostAtOnce} at the same height: prints with filament changes at pauses` };
  }
  return null;
}

function formatMm(mm: number): string {
  return Number(mm.toFixed(2)).toString();
}

function formatList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Where a pause belongs for one shared-toolhead change, in layers when known or mm otherwise. */
export function formatSwapPauseRange(swap: Pick<FilamentSwap, "pauseLayers" | "after" | "before">): string {
  if (swap.pauseLayers) {
    const { first, last } = swap.pauseLayers;
    return first === last ? `pause on layer ${first}` : `pause on a layer from ${first} to ${last}`;
  }
  return `pause between ${formatMm(swap.after)} mm and ${formatMm(swap.before)} mm`;
}

/** Whether the file already has a pause in that range, or one needs to be added in Snapmaker Orca. */
export function formatSwapPauseStatus(swap: Pick<FilamentSwap, "pauses">): string {
  if (swap.pauses.length === 0) return "add a pause in Snapmaker Orca";
  const layers = swap.pauses
    .map((p) => p.layer)
    .filter((l): l is number => typeof l === "number");
  if (layers.length === swap.pauses.length) {
    const unique = [...new Set(layers)];
    return unique.length === 1
      ? `already at layer ${unique[0]}`
      : `already at layers ${formatList(unique.map(String))}`;
  }
  const heights = [...new Set(swap.pauses.map((p) => formatMm(p.height)))];
  return heights.length === 1
    ? `already at ${heights[0]} mm`
    : `already at ${formatList(heights)} mm`;
}

export interface FormattedSwapStep {
  swap: FilamentSwap;
  range?: string;
  status: string;
  text: string;
}

/** Formats every change in a swap plan in display order, noting shared pauses only once. */
export function formatSwapPlanSteps(plan: Pick<SwapPlan, "shared">): FormattedSwapStep[] {
  const seenSuggestedLayers = new Set<number>();
  const steps: FormattedSwapStep[] = [];
  for (const head of plan.shared) {
    for (const swap of head.swaps) {
      if (swap.pauses.length > 0) {
        const range = formatSwapPauseRange(swap);
        const status = formatSwapPauseStatus(swap);
        steps.push({ swap, range, status, text: `${range}; ${status}` });
      } else if (typeof swap.suggestedLayer === "number") {
        const alreadySuggested = seenSuggestedLayers.has(swap.suggestedLayer);
        seenSuggestedLayers.add(swap.suggestedLayer);
        const status = alreadySuggested
          ? `same pause, on layer ${swap.suggestedLayer}`
          : `add a pause on layer ${swap.suggestedLayer} in Snapmaker Orca`;
        steps.push({ swap, status, text: status });
      } else {
        const range = formatSwapPauseRange(swap);
        const status = formatSwapPauseStatus(swap);
        steps.push({ swap, range, status, text: `${range}; ${status}` });
      }
    }
  }
  return steps;
}

function formatLostMarks(marks: readonly HiddenMark[]): string {
  const pauses = marks.filter((m) => m.hidden.kind === "pause").map((m) => m.layer);
  const lost = marks.flatMap(({ layer, hidden }) =>
    hidden.kind === "color-change" ? [`the change to filament ${hidden.filament} at layer ${layer}`] : [],
  );
  if (pauses.length > 0) {
    lost.unshift(`the ${pauses.length === 1 ? "pause at layer" : "pauses at layers"} ${formatList(pauses.map(String))}`);
  }
  return formatList(lost);
}

/**
 * Message shown in place of a swap plan when any change has no free layer for a pause.
 * Returns null when every change either has a pause or can receive one.
 */
export function formatSwapPlanNoWay(
  plan: Pick<SwapPlan, "shared">,
  hiddenMarks: readonly HiddenMark[] = [],
): string | null {
  const hasNoFreeLayer = plan.shared.some((head) =>
    head.swaps.some((swap) => swap.suggestedLayer === null),
  );
  if (!hasNoFreeLayer) return null;
  const lost = formatLostMarks(hiddenMarks);
  const deletes = lost
    ? `: in Snapmaker Orca, adding one deletes ${lost}, which the layer slider doesn't show`
    : "";
  return `any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is${deletes}. To print it, use a version with fewer colors.`;
}

/**
 * Guidance shown below a swap plan when Snapmaker Orca's layer slider hides a pause or color change.
 * Ignores hidden custom G-code marks.
 */
export function formatSwapPlanHiddenMarks(
  plan: Pick<SwapPlan, "shared" | "savedPauses">,
  hiddenMarks: readonly HiddenMark[] = [],
): string[] {
  const relevant = hiddenMarks.filter(
    (m) => m.hidden.kind === "pause" || m.hidden.kind === "color-change",
  );
  if (relevant.length === 0) return [];

  const suggestedLayers = new Set<number>();
  for (const head of plan.shared) {
    for (const swap of head.swaps) {
      if (swap.pauses.length === 0 && typeof swap.suggestedLayer === "number") {
        suggestedLayers.add(swap.suggestedLayer);
      }
    }
  }

  if (suggestedLayers.size === 0) {
    const lost = formatLostMarks(relevant);
    const [are, them] = relevant.length === 1 ? ["is", "it"] : ["are", "them"];
    return [
      `Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show ${lost}, which ${are} still in the project, and any change there deletes ${them}.`,
    ];
  }

  const out: string[] = [];
  const pauses = relevant.filter((m) => m.hidden.kind === "pause").map((m) => m.layer);
  if (pauses.length > 0) {
    const several = suggestedLayers.size > 1;
    const [which, those, them] =
      pauses.length === 1 ? ["a pause at layer", "that one", "it"] : ["pauses at layers", "those", "them"];
    out.push(
      `Add ${several ? "all of these" : "it"} even though the project already has ${which} ${formatList(pauses.map(String))}: the layer slider doesn't show ${those}, and adding a pause deletes ${them}.`,
    );
  }
  for (const { layer, shown, hidden } of relevant) {
    if (hidden.kind !== "color-change") continue;
    const steps =
      shown.kind === "color-change"
        ? `on layer ${layer}, choose Change Filament, to filament ${hidden.filament}`
        : `delete the ${shown.kind === "pause" ? "pause" : "custom G-code"} on layer ${layer} and choose Change Filament there, to filament ${hidden.filament}`;
    out.push(
      `Then ${steps}: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it.`,
    );
  }
  return out;
}

/** Builds the printable/copyable swap sheet for one plate, or null when there are no steps to follow. */
export function buildPlateSwapSheet(
  plan: SwapPlan | null,
  plate: PlateFilaments | null,
  filaments: readonly FilamentSlotInfo[],
): SwapSheet | null {
  if (!plan || !plate) return null;
  return swapSheet(plan, plate, filaments);
}

/** Builds the layer-by-layer color list for one plate, or null when the plate has none or only one step. */
export function buildPlateColorList(
  plate: PlateFilaments | null,
  filaments: readonly FilamentSlotInfo[],
): ColorList | null {
  if (!plate) return null;
  const list = colorList(plate, filaments);
  return list && list.steps.length > 1 ? list : null;
}
