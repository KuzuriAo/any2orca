// SPDX-License-Identifier: MIT
import type { JsonRecord } from "../engine/types.js";
import type { PlateFilaments } from "./plateFilaments.js";
import { xmlBlocks, xmlTags } from "./xmlBlocks.js";

/**
 * Bambu Studio's numbers for a filament's nozzle type (`filament_volume_map`), for the types whose print settings
 * the U1 has a place for. The others are 2, for a filament the plate doesn't use, and 4, the TPU285 nozzle.
 */
const NOZZLE_TYPES: ReadonlyMap<string, string> = new Map([
  ["0", "Standard"],
  ["1", "High Flow"],
  ["3", "TPU High Flow"],
  ["5", "E3D High Flow"],
]);
const HYBRID = "Hybrid";

/** Far past any real project; bounds the work one file can cause. */
const MAX_NOZZLES = 64;
const MAX_PLATES = 1000;

const texts = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v)) : []);
const isHighFlow = (number: string) => NOZZLE_TYPES.get(number)?.endsWith("High Flow") === true;

/** A plate's own list of one number per filament ("0 1 1"), or null when it has none. */
function plateList(plate: string, key: string): string[] | null {
  for (const { attrs } of xmlTags(plate, "metadata")) {
    if (!attrs.includes(`key="${key}"`)) continue;
    const value = /(?:^|\s)value="([\d ]{1,8000})"/.exec(attrs)?.[1].trim();
    if (value) return value.split(/ +/);
  }
  return null;
}

/**
 * The settings with each "Hybrid" nozzle named by the type its filaments print on.
 *
 * A nozzle that changes tips (the H3C's, the P3C's, the H2C's right one) is
 * "Hybrid" in `nozzle_volume_type` as soon as its rack holds two types, and
 * an H3C's always does: one of its nine is for TPU. Bambu Studio then prints
 * each filament with the values of the type in the plate's
 * `filament_volume_maps`, or in the project's `filament_volume_map` for a
 * plate with no list of its own. "Hybrid" is left only for a nozzle that
 * prints with both a standard and a high-flow type.
 *
 * @param platesOf which filaments each plate uses; asked for only when a filament is on a high-flow nozzle.
 */
export function nameHybridNozzles(settings: JsonRecord, modelSettings: () => string, platesOf: () => readonly PlateFilaments[]): JsonRecord {
  const types = texts(settings.nozzle_volume_type);
  if (types.length > MAX_NOZZLES || !types.includes(HYBRID)) return settings;

  const plates: Array<{ nozzleOf: string[]; typeOf: string[] }> = [];
  const project = { nozzleOf: texts(settings.filament_map), typeOf: texts(settings.filament_volume_map) };
  for (const { body } of xmlBlocks(modelSettings(), "plate")) {
    if (plates.length >= MAX_PLATES) break;
    plates.push({ nozzleOf: plateList(body, "filament_maps") ?? project.nozzleOf, typeOf: plateList(body, "filament_volume_maps") ?? project.typeOf });
  }

  const printed = types.map(() => new Set<string>());
  if (plates.some(({ typeOf }) => typeOf.some(isHighFlow))) {
    for (const { plate, filaments } of platesOf()) {
      const lists = plates[plate - 1];
      for (const { slot } of lists ? filaments : []) {
        const type = NOZZLE_TYPES.get(lists!.typeOf[slot - 1] ?? "");
        if (type !== undefined) printed[Number(lists!.nozzleOf[slot - 1] ?? 1) - 1]?.add(type);
      }
    }
  }
  const named = types.map((type, i) => {
    if (type !== HYBRID) return type;
    const [first = "Standard", ...others] = printed[i]!;
    return others.length > 0 && printed[i]!.has("Standard") ? HYBRID : first;
  });
  return { ...settings, nozzle_volume_type: named };
}
