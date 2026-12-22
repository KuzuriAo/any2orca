// SPDX-License-Identifier: MIT
/**
 * The colors a plate prints in, layer by layer, as a list to paste beside a shared model: for a print that changes
 * color at layers, such as a filament painting. It names no printer, since who reads it may use any.
 */
import type { PlateFilaments } from "../archive/plateFilaments.js";
import type { FilamentSlotInfo } from "../inspect.js";
import { filamentNames, heightOf } from "./plateText.js";

/** One line of a {@link ColorList}: a color that starts, or a pause the project has. */
export type ColorListStep =
  | {
      kind: "color";
      /** The layer it starts on, counting from 1 as slicers number them. */
      layer: number;
      /** The height that layer ends at, in mm, as a slicer's layer slider shows it. Absent when it can't be worked out. */
      height?: number;
      /** The filament's slot, from 1. */
      filament: number;
      /** Its name as the list says it. It comes from the file. */
      name: string;
      /** Its color as the file has it, such as "#8BD5EE". */
      color: string;
    }
  | {
      kind: "pause";
      /** The layer the print stops before, as the layer slider shows it. */
      layer: number;
      height?: number;
    };

/** The colors one plate prints in, from the first layer up. */
export interface ColorList {
  /** The plate's number, from 1. */
  plate: number;
  /** The color of the first layer, then each change and each pause. A color that comes back is there each time. */
  steps: ColorListStep[];
}

/** The uses that give whole layers one color. The rest color a part of a layer, or are only known roughly. */
const WHOLE_LAYERS: ReadonlySet<string> = new Set(["object", "height-range", "layer-change"]);

/**
 * The color list for one plate. Null when there is none to give: the plate is empty, prints object by object, has
 * layers that can't be numbered, or has a layer with more than one filament or with paint, a part or supports of its own
 * filament.
 *
 * @param plate one entry of `inspection.plateFilaments` or `report.plateFilaments`
 * @param filaments `inspection.filaments`: each is named by its product color where that is known, otherwise by its
 *   preset and color
 */
export function colorList(plate: PlateFilaments, filaments: readonly FilamentSlotInfo[]): ColorList | null {
  if (plate.byObject || plate.filaments.some((f) => f.firstLayer === undefined || f.lastLayer === undefined)) return null;
  if (plate.filaments.length > 1 && plate.filaments.some((f) => f.uses.some((use) => !WHOLE_LAYERS.has(use)))) return null;
  const runs = plate.filaments
    .flatMap((f) => (f.spans ?? [{ firstLayer: f.firstLayer!, lastLayer: f.lastLayer! }]).map(({ firstLayer, lastLayer }) => ({ slot: f.slot, firstLayer, lastLayer })))
    .sort((a, b) => a.firstLayer - b.firstLayer);
  if (runs.length === 0 || runs.some((run, i) => run.firstLayer !== (i === 0 ? 1 : runs[i - 1]!.lastLayer + 1))) return null;

  const names = filamentNames(plate, filaments);
  const uses = new Map<string, number>();
  for (const name of names.values()) uses.set(name, (uses.get(name) ?? 0) + 1);
  const nameOf = (slot: number): string => {
    const name = names.get(slot);
    if (!name) return `Filament ${slot}`;
    return uses.get(name)! > 1 ? `${name} (filament ${slot})` : name;
  };
  const height = (mm: number | undefined) => (mm === undefined ? {} : { height: Math.round(mm * 100) / 100 });

  const steps: ColorListStep[] = [];
  const pauses = new Map((plate.pauses ?? []).flatMap((p) => (p.layer !== undefined ? [[p.layer, p.height] as const] : [])));
  for (const [layer, mm] of pauses) steps.push({ kind: "pause", layer, ...height(mm) });
  for (const { slot, firstLayer } of runs) {
    steps.push({ kind: "color", layer: firstLayer, ...height(heightOf(plate, firstLayer)), filament: slot, name: nameOf(slot), color: filaments.find((f) => f.slot === slot)?.color ?? "" });
  }
  // On the same layer the print stops first, then changes color.
  steps.sort((a, b) => a.layer - b.layer || (a.kind === b.kind ? 0 : a.kind === "pause" ? -1 : 1));
  return { plate: plate.plate, steps };
}

/** A {@link ColorList} as plain text, one line per step: "Layer 10 (1.28 mm): Matte Terracotta". */
export function colorListText(list: ColorList): string {
  return list.steps.map((step) => `Layer ${step.layer}${step.layer > 1 && step.height !== undefined ? ` (${step.height} mm)` : ""}: ${step.kind === "pause" ? "Pause" : step.name}\n`).join("");
}
