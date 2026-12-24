// SPDX-License-Identifier: MIT
import type { JsonRecord } from "./types.js";

/**
 * Where a Bambu Studio project's per-nozzle print settings keep the two
 * values the U1 has (standard, high flow).
 *
 * Bambu Studio stores these settings once per nozzle and nozzle type, and
 * names each column: `print_extruder_id` says which nozzle ("1", "2") and
 * `print_extruder_variant` which type. The columns depend on the printer:
 *
 * - X1C: Standard, High Flow.
 * - P2S, H2S: the same plus E3D High Flow.
 * - H3C, P3C (one extruder that changes nozzles): the same plus TPU285.
 * - H2D, H2C: a set for each of two nozzles, and the two sets differ.
 * - X2D: a Direct Drive set, then a Bowden set.
 *
 * So a column is found by its name, never by its position or the count.
 */
export interface NozzleColumns {
  /** How many values a per-nozzle print setting has in this project. */
  count: number;
  /** The standard column of each nozzle the U1 follows: the direct-drive ones, or all of them when there are none. */
  standard: number[];
  /** The high-flow column of each of those nozzles that has one. */
  highFlow: number[];
  /** The standard columns of the nozzles left out above (the X2D's Bowden one). */
  otherStandard: number[];
  /** The nozzle type the project was sliced with: 0 standard, 1 high flow, null when it doesn't say or its nozzles differ. */
  installed: 0 | 1 | null;
}

/** More columns than any printer has (the H2D has 7); a longer list isn't a nozzle layout. */
const MAX_COLUMNS = 64;

const normalize = (name: string) => name.replace(/\s+/g, "").toLowerCase();
const strings = (value: unknown): string[] | null => (Array.isArray(value) ? value.map((v) => String(v)) : null);

/** The columns, or null when the project doesn't name them, or names one nozzle's type twice. */
export function readNozzleColumns(source: JsonRecord): NozzleColumns | null {
  const ids = strings(source.print_extruder_id);
  const variants = strings(source.print_extruder_variant)?.map(normalize);
  if (!ids || !variants || ids.length !== variants.length || ids.length < 2 || ids.length > MAX_COLUMNS) return null;

  const byNozzle = new Map<string, Map<string, number>>();
  for (const [column, id] of ids.entries()) {
    const own = byNozzle.get(id) ?? new Map<string, number>();
    if (own.has(variants[column])) return null;
    own.set(variants[column], column);
    byNozzle.set(id, own);
  }

  const types = strings(source.nozzle_volume_type ?? source.default_nozzle_volume_type)?.map(normalize) ?? [];
  const nozzles = [...byNozzle.values()].map((own, i) => {
    const names = [...own.keys()];
    const named = (type: string) => names.find((name) => name === type || name === `directdrive${type}` || name === `bowden${type}`);
    const type = types[i] ?? "";
    // A high-flow nozzle of another make (E3D) has a column of its own, which is the one its owner sets.
    const highFlow = (type.includes("highflow") ? named(type) : undefined) ?? named("highflow") ?? names.find((name) => name.endsWith("highflow"));
    return {
      bowden: names.every((name) => name.startsWith("bowden")),
      standard: own.get(named("standard") ?? names[0])!,
      highFlow: highFlow === undefined ? undefined : own.get(highFlow),
    };
  });
  const direct = nozzles.filter((n) => !n.bowden);
  const followed = direct.length > 0 ? direct : nozzles;

  const same = types.length > 0 && types.every((t) => t === types[0]);
  return {
    count: ids.length,
    standard: followed.map((n) => n.standard),
    highFlow: followed.flatMap((n) => n.highFlow ?? []),
    otherStandard: nozzles.filter((n) => !followed.includes(n)).map((n) => n.standard),
    installed: same ? (types[0].includes("highflow") ? 1 : 0) : null,
  };
}

/** The lowest of several values, or the first when one isn't a plain number; null for none. */
export function lowestValue(values: readonly unknown[]): unknown {
  if (values.length === 0) return null;
  const numbers = values.map((v) => Number(v));
  return numbers.every((n) => Number.isFinite(n)) ? values[numbers.indexOf(Math.min(...numbers))] : values[0];
}
