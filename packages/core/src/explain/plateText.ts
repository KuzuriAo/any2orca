// SPDX-License-Identifier: MIT
/** How the swap sheet and the color list name a plate's filaments, and the heights they give its layers. */
import type { PlateFilaments } from "../archive/plateFilaments.js";
import type { FilamentSlotInfo } from "../inspect.js";
import { plainText } from "../plainText.js";

/** A name from the file on one line, and no longer than a sheet has room for. */
function nameText(text: string): string {
  const line = plainText(text).replace(/\s+/g, " ").trim();
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/** "Bambu PLA Basic" for "Bambu PLA Basic @BBL X1C"; the material when the file names no preset. */
export function productText(filament: FilamentSlotInfo): string {
  return nameText(filament.presetName.split("@")[0]!) || nameText(filament.type);
}

/**
 * The plate's filaments by slot: each one's product color name where that is known, otherwise its preset and color. A
 * color name is never guessed from the color. The preset is added where two have the same color name.
 */
export function filamentNames(plate: PlateFilaments, filaments: readonly FilamentSlotInfo[]): Map<number, string> {
  const slots = new Set(plate.filaments.map((f) => f.slot));
  const used = filaments.filter((f) => slots.has(f.slot));
  const shortName = (f: FilamentSlotInfo) => (f.colorName ? nameText(f.colorName.name) : `${productText(f)} ${nameText(f.color)}`.trim());
  const sameName = new Map<string, number>();
  for (const f of used) sameName.set(shortName(f), (sameName.get(shortName(f)) ?? 0) + 1);
  // Two blacks on a plate need more than "Black" to tell the spools apart.
  return new Map(used.map((f) => [f.slot, f.colorName && sameName.get(shortName(f))! > 1 ? `${shortName(f)}, ${productText(f)}` : shortName(f)]));
}

/** How high a layer ends, as the layer slider shows it, where the plate's layers are known. */
export function heightOf(plate: PlateFilaments, layer: number): number | undefined {
  const run = plate.layerRuns?.find((r) => layer >= r.firstLayer && layer <= r.lastLayer);
  return run && run.from + ((run.to - run.from) * (layer - run.firstLayer + 1)) / (run.lastLayer - run.firstLayer + 1);
}
