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
  /** The nozzle type the project was sliced with: 0 standard, 1 high flow, null when it doesn't say or it printed with both. */
  installed: 0 | 1 | null;
  /** Whether any of those nozzles was a high-flow one. */
  highFlowInstalled: boolean;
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
    // One type for several nozzles counts for all of them.
    const typeName = types[i] ?? (types.length === 1 ? types[0] : "");
    // "Hybrid" is one nozzle that printed with both types (archive/hybridNozzles.ts).
    const type: 0 | 1 | "both" | null = typeName === "" ? null : typeName === "hybrid" ? "both" : typeName.includes("highflow") ? 1 : 0;
    // A high-flow nozzle of another make (E3D) has a column of its own, which is the one its owner sets.
    const highFlow = (type === 1 ? named(typeName) : undefined) ?? named("highflow") ?? names.find((name) => name.endsWith("highflow"));
    return {
      type,
      bowden: names.every((name) => name.startsWith("bowden")),
      standard: own.get(named("standard") ?? names[0])!,
      highFlow: highFlow === undefined ? undefined : own.get(highFlow),
    };
  });
  const direct = nozzles.filter((n) => !n.bowden);
  const followed = direct.length > 0 ? direct : nozzles;

  // With a standard and a high-flow nozzle installed, each one's own column is the one it printed with.
  const printing = (type: 0 | 1) => {
    const own = followed.filter((n) => n.type === type || n.type === "both");
    return own.length > 0 ? own : followed;
  };
  const installed = followed[0].type;
  return {
    count: ids.length,
    standard: printing(0).map((n) => n.standard),
    highFlow: printing(1).flatMap((n) => n.highFlow ?? []),
    otherStandard: nozzles.filter((n) => !followed.includes(n)).map((n) => n.standard),
    installed: installed !== "both" && followed.every((n) => n.type === installed) ? installed : null,
    highFlowInstalled: followed.some((n) => n.type === 1 || n.type === "both"),
  };
}

/** The lowest of several values, or the first when one isn't a plain number; null for none. */
export function lowestValue(values: readonly unknown[]): unknown {
  if (values.length === 0) return null;
  const numbers = values.map((v) => Number(v));
  return numbers.every((n) => Number.isFinite(n)) ? values[numbers.indexOf(Math.min(...numbers))] : values[0];
}

/** A setting whose value is a speed or an acceleration, where the lower one is the safe one. */
const isSpeed = (key: string): boolean => /_(?:speed|acceleration)(?:_z)?$/.test(key);

/**
 * How fast a speed setting's value prints, for comparing two of them, or NaN when it isn't a number. 0 means no limit
 * (an overhang speed of 0 doesn't slow down), and turning the overhang slowdown off is the faster choice.
 */
function speedOf(key: string, value: unknown, outerWallSpeed: number): number {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  const n = text.endsWith("%") ? (Number(text.slice(0, -1)) / 100) * outerWallSpeed : text === "" ? NaN : Number(text);
  if (key === "enable_overhang_speed") return n > 0 ? 0 : Infinity;
  return n === 0 ? Infinity : n > 0 ? n : NaN;
}

export interface CreatorValues {
  /** What a standard toolhead prints with when the creator changes nothing. */
  stock: unknown;
  /** The project's standard-nozzle value, or null for none. */
  standard: unknown;
  /** The value the creator printed with on a high-flow nozzle, or null for none. */
  highFlow: unknown;
  installed: NozzleColumns["installed"];
  /** The outer wall speed of the standard toolheads, which a percentage is taken of. */
  outerWallSpeed: number;
}

/**
 * What a standard toolhead uses for a setting changed by a creator who
 * printed with a high-flow nozzle. A speed is the slowest of the stock one
 * and the project's own two, so a wall slowed down on the high-flow nozzle
 * is slow here too, and a speed only that nozzle can melt for stays off a
 * standard one (`tooFast`). Any other setting is the creator's value.
 *
 * With both kinds of nozzle in use, the standard value is one the creator
 * printed with too, so it carries as from any standard nozzle. The other
 * value may be the source printer's own default: a project says which
 * settings were changed, not for which nozzle type.
 */
export function standardToolheadValue(key: string, { stock, standard, highFlow, installed, outerWallSpeed }: CreatorValues): { value: unknown; tooFast: boolean } {
  const printedBoth = installed === null && standard !== null;
  if (!isSpeed(key)) return { value: printedBoth ? standard : (highFlow ?? standard), tooFast: false };
  const speed = (value: unknown) => speedOf(key, value, outerWallSpeed);
  const tooFast = speed(highFlow) > speed(stock);
  if (printedBoth && !Number.isNaN(speed(standard))) return { value: standard, tooFast };
  const choices = [stock, standard, ...(tooFast ? [] : [highFlow])].filter((value) => !Number.isNaN(speed(value)));
  return { value: choices.length > 0 ? choices.reduce((a, b) => (speed(b) < speed(a) ? b : a)) : stock, tooFast };
}
