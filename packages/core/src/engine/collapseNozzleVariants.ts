// SPDX-License-Identifier: MIT
import { VARIANT_PROCESS_KEYS } from "./applyHighFlowHotends.js";
import { lowestValue, readNozzleColumns } from "./nozzleColumns.js";
import type { JsonRecord } from "./types.js";

/**
 * Print settings a Bambu source may store per nozzle and nozzle type: the
 * ones the U1 stores per hotend type, plus the two it stores as one value.
 * An explicit list, because other project arrays (one entry per filament)
 * can have the same length by coincidence.
 */
export const NOZZLE_VARIANT_KEYS: ReadonlySet<string> = new Set([
  ...VARIANT_PROCESS_KEYS,
  "top_solid_infill_flow_ratio",
  "travel_short_distance_acceleration",
  "travel_speed_z",
]);

export interface CollapsedNozzleVariants {
  /** The source settings with each per-nozzle key reduced to `[standard, high flow]`. The input when it's stored that way already, or names no columns. */
  settings: JsonRecord;
  /** Keys whose nozzles disagreed, with the source's original values; the lower value was used. */
  conflicts: Map<string, unknown[]>;
  /** Which of the two values the project was sliced with (0 standard, 1 high flow), or null when its nozzles differ or it doesn't say. */
  variantIndex: number | null;
  /** Whether a nozzle it was sliced with was a high-flow one; null when it names no columns. */
  highFlowInstalled: boolean | null;
}

/**
 * Reduces the print settings a Bambu source stores per nozzle and nozzle
 * type to the `[standard, high flow]` pair the U1 has, finding each column
 * by its name (nozzleColumns.ts). An H3C's `outer_wall_speed` of
 * `["50","60","60"]` (Standard, High Flow, TPU285) becomes `["50","60"]`,
 * and so does an H2C's `["50","60","60","50","60"]`. A source with no
 * high-flow column gives one value.
 *
 * When a printer's nozzles disagree on a value, the lower number is used:
 * the U1's four toolheads don't map onto the source's two nozzles, and the
 * lower speed suits either. Values that aren't numbers take nozzle 1's.
 * Either way the key is reported in `conflicts`.
 */
export function collapseNozzleVariants(source: JsonRecord): CollapsedNozzleVariants {
  const columns = readNozzleColumns(source);
  if (!columns) return { settings: source, conflicts: new Map(), variantIndex: null, highFlowInstalled: null };
  const unchanged: CollapsedNozzleVariants = { settings: source, conflicts: new Map(), variantIndex: columns.installed, highFlowInstalled: columns.highFlowInstalled };
  const [standard, highFlow] = [columns.standard, columns.highFlow];
  if (columns.count === 2 && standard.length === 1 && standard[0] === 0 && highFlow[0] === 1) return unchanged;

  const settings: JsonRecord = { ...source };
  const conflicts = new Map<string, unknown[]>();
  for (const key of NOZZLE_VARIANT_KEYS) {
    const value = source[key];
    if (!Array.isArray(value) || value.length !== columns.count) continue;
    const groups = [standard, highFlow].filter((g) => g.length > 0).map((g) => g.map((column) => value[column]));
    settings[key] = groups.map(lowestValue);
    if (groups.some((g) => g.some((v) => String(v) !== String(g[0])))) conflicts.set(key, value);
  }
  return { settings, conflicts, variantIndex: columns.installed, highFlowInstalled: columns.highFlowInstalled };
}
