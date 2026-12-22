// SPDX-License-Identifier: MIT
/**
 * The steps for printing a plate that changes filaments at pauses, to copy or print and follow at the printer: what to
 * set in Snapmaker Orca, what to load, and what to take out and load at each pause. Taken from the same plan and the
 * same stops as the plate's note, so the two agree.
 *
 * Filaments go by name, with their number beside it. Which toolhead one is on isn't said: what matters is that a
 * filament goes in where the one it replaces came out.
 */
import type { PlateFilaments, PlatePause } from "../archive/plateFilaments.js";
import type { FilamentSlotInfo } from "../inspect.js";
import { plainText } from "../plainText.js";
import { lostPauseLayers, swapStops, type SwapPlan, type SwapStop } from "../swapPlan.js";
import { hiddenText, unseenText } from "./plateNotes.js";

/** One line of a {@link SwapSheet}. */
export interface SwapSheetStep {
  /** What to do, or a remark, as plain text. Filament names in it come from the file. */
  text: string;
  /** The filaments it is about, in the order it names them, by slot number: for a color swatch beside it. */
  filaments: number[];
  /** Whether it is something to do and tick off; a remark isn't. */
  todo: boolean;
}

/** A part of a {@link SwapSheet}: what to set up, what to load, or one pause. */
export interface SwapSheetSection {
  /** "Load before you start", "Pause 1: layer 60 (12 mm)". */
  title: string;
  /** Its steps and remarks, in order. */
  steps: SwapSheetStep[];
}

/** The steps for one plate, in the order they are done. */
export interface SwapSheet {
  /** The plate's number, from 1. */
  plate: number;
  /** "Filament changes for plate 2". */
  title: string;
  /** What to set up, what to load, what to set when sending, then each pause the print stops at. */
  sections: SwapSheetSection[];
}

/** A name from the file on one line, and no longer than a sheet has room for. */
function nameText(text: string): string {
  const line = plainText(text).replace(/\s+/g, " ").trim();
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/** "Bambu PLA Basic" for "Bambu PLA Basic @BBL X1C"; the material when the file names no preset. */
function productText(filament: FilamentSlotInfo): string {
  return nameText(filament.presetName.split("@")[0]!) || nameText(filament.type);
}

/** "layer 7 (0.64 mm)", "layer 7", "0.64 mm". */
function placeText(layer: number | undefined, height: number | undefined): string {
  const mm = height === undefined ? "" : `${Number(height.toFixed(2))} mm`;
  if (layer === undefined) return mm;
  return `layer ${layer}${mm ? ` (${mm})` : ""}`;
}

/**
 * How high a layer ends, as the layer slider shows it: known where every layer is as thick as the next and some color
 * change on the plate says how high one of them starts.
 */
function layerHeights(plate: PlateFilaments): (layer: number) => number | undefined {
  const heights = plate.layerHeights;
  const change = plate.filaments.find((f) => f.firstLayer !== undefined && f.firstLayer > 1 && f.uses.every((use) => use === "layer-change"));
  if (!heights || heights.thinnest !== heights.thickest || !change) return () => undefined;
  return (layer) => (layer > 1 ? change.from + (layer - change.firstLayer! + 1) * heights.thinnest : undefined);
}

/**
 * The swap sheet for one plate. Null when there are no steps to follow: no way was found to print the plate, or a
 * pause is missing and the file doesn't say which layer it can go on.
 *
 * @param plan the plate's plan, from `planFilamentSwaps()` or `report.swapPlans`
 * @param plate the same plate's entry in `inspection.plateFilaments` or `report.plateFilaments`
 * @param filaments `inspection.filaments`: the sheet names each by its product color where that is known, otherwise by
 *   its preset and color. A color name is never guessed from the color
 */
export function swapSheet(plan: SwapPlan, plate: PlateFilaments, filaments: readonly FilamentSlotInfo[]): SwapSheet | null {
  const changes = plan.shared.flatMap((h) => h.swaps);
  if (changes.length === 0 || changes.some((s) => s.pauses.length === 0 && !s.suggestedLayer)) return null;

  const bySlot = new Map(filaments.map((f) => [f.slot, f]));
  const used = plate.filaments.flatMap((f) => bySlot.get(f.slot) ?? []);
  const shortName = (f: FilamentSlotInfo) => (f.colorName ? nameText(f.colorName.name) : `${productText(f)} ${nameText(f.color)}`.trim());
  const sameName = new Map<string, number>();
  for (const f of used) sameName.set(shortName(f), (sameName.get(shortName(f)) ?? 0) + 1);
  const name = (slot: number): string => {
    const filament = bySlot.get(slot);
    if (!filament) return `filament ${slot}`;
    const short = shortName(filament);
    // Two blacks on a plate need more than "Black" to tell the spools apart.
    return `${filament.colorName && sameName.get(short)! > 1 ? `${short}, ${productText(filament)}` : short} (${slot})`;
  };

  // Every stop, also one where nothing changes: the printer waits there too.
  const adds = changes.some((s) => s.pauses.length === 0);
  const lost = adds ? lostPauseLayers(plate) : new Set<number>();
  const heightOf = layerHeights(plate);
  const stopAt = (stop: { pause?: PlatePause; layer?: number }) => stop.layer ?? stop.pause!.height;
  const stops = new Map<number, SwapStop>(swapStops(plan).map((stop) => [stopAt(stop), stop]));
  for (const pause of plate.pauses ?? []) {
    const stop: SwapStop = { pause, ...(pause.layer !== undefined ? { layer: pause.layer } : {}), swaps: [] };
    if (!stops.has(stopAt(stop)) && !(pause.layer !== undefined && lost.has(pause.layer))) stops.set(stopAt(stop), stop);
  }
  const pauses = [...stops].sort((a, b) => a[0] - b[0]).map(([, stop]) => ({ ...stop, place: placeText(stop.layer, stop.pause?.height ?? heightOf(stop.layer!)) }));

  const todo = (text: string, slots: number[] = []): SwapSheetStep => ({ text, filaments: slots, todo: true });
  const remark = (text: string): SwapSheetStep => ({ text, filaments: [], todo: false });
  const hiddenMarks = plate.hiddenMarks ?? [];
  const setUp: SwapSheetStep[] = [];
  const added = pauses.filter((p) => !p.pause);
  for (const { place } of added) setUp.push(todo(`Add a pause on ${place}.`));
  if (adds) for (const text of hiddenText(hiddenMarks, added.length > 1)) setUp.push(text.startsWith("Then ") ? todo(text) : remark(text));
  else {
    setUp.push(remark("The project already has every pause it needs."));
    setUp.push(...unseenText(hiddenMarks).map(remark));
  }
  setUp.push(todo("Slice the plate and look through the preview: between one pause and the next, only the filaments loaded then should print."));
  // The filaments that come in at a pause: the send screen matches by the loaded spools' colors, so not these.
  const send: SwapSheetStep[] = [];
  for (const head of plan.shared) {
    const first = head.filaments[0]!;
    const later = [...new Set(head.filaments)].filter((slot) => slot !== first);
    const names = later.map(name);
    const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    send.push(todo(`Put ${list} on the same toolhead as ${name(first)}.`, [...later, first]));
  }

  const sections: SwapSheetSection[] = [
    { title: "In Snapmaker Orca", steps: setUp },
    {
      title: "Load before you start",
      steps: plan.load.map((slot) => {
        const filament = bySlot.get(slot);
        const named = name(slot);
        const product = filament ? productText(filament) : "";
        return todo(product && !named.includes(product) ? `${named}: ${product}` : named, [slot]);
      }),
    },
    { title: "When you send the print", steps: send },
  ];
  // From the last pause down: the next pause each filament goes in at, for one that is taken out and comes back.
  const nextIn = new Map<number, number>();
  const comesBack = pauses.map(() => new Map<number, number>());
  for (let i = pauses.length - 1; i >= 0; i--) {
    for (const { outgoing } of pauses[i]!.swaps) if (nextIn.has(outgoing)) comesBack[i]!.set(outgoing, nextIn.get(outgoing)!);
    for (const { incoming } of pauses[i]!.swaps) nextIn.set(incoming, i + 1);
  }
  pauses.forEach(({ swaps, place }, i) => {
    const steps = swaps.map(({ outgoing, incoming, back }) => {
      const later = comesBack[i]!.get(outgoing);
      const keep = later === undefined ? "" : ` Keep ${name(outgoing)}: it comes back at pause ${later}.`;
      return todo(`Take out ${name(outgoing)} and ${back ? `put ${name(incoming)} back` : `load ${name(incoming)}`} in its place.${keep}`, [outgoing, incoming]);
    });
    if (steps.length === 0) steps.push(remark("Nothing to change here."));
    sections.push({ title: `Pause ${i + 1}: ${place}`, steps: [...steps, todo("Resume the print.")] });
  });
  return { plate: plan.plate, title: `Filament changes for plate ${plan.plate}`, sections };
}

/** A {@link SwapSheet} as plain text, to copy or print: a box to tick before each step. */
export function swapSheetText(sheet: SwapSheet): string {
  return [
    `${sheet.title}\nThe number after a filament's name is its number in Snapmaker Orca.`,
    ...sheet.sections.map(({ title, steps }) => [title, ...steps.map((step) => `${step.todo ? "[ ] " : ""}${step.text}`)].join("\n")),
  ].join("\n\n") + "\n";
}
