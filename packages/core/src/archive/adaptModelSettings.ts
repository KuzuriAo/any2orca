// SPDX-License-Identifier: MIT
import { NOZZLE_VARIANT_KEYS } from "../engine/collapseNozzleVariants.js";
import { lowestValue, standardToolheadValue, type NozzleColumns } from "../engine/nozzleColumns.js";
import type { JsonRecord } from "../engine/types.js";

/**
 * Orca's per-object settings (model_settings.config) and height ranges
 * (layer_config_ranges.xml) match Bambu's schema except for two things:
 *
 * 1. Orca doesn't carry a `filament_volume_maps` metadata entry. Strip that
 *    line if present.
 * 2. Bambu stores some overrides (inner_wall_speed, sparse_infill_speed,
 *    ...) as one value per nozzle and nozzle type, with `nil` for "not
 *    set", e.g. `value="50,nil"` (Standard, High Flow). Snapmaker Orca 2.4.0
 *    can't read a `nil` there and refuses the whole file ("Deserializing nil
 *    into a non-nullable object"). The list becomes the U1's values, found
 *    by the project's column names (nozzleColumns.ts): `50`, or `50,60` when
 *    both a standard and a high-flow value are set. With no standard value
 *    set, there is no override and the line goes. Without column names, the
 *    first entry is the standard one.
 *
 * The values follow the same rule as the project's own (standardToolheadValue
 * and applyHighFlowHotends): one set on a high-flow nozzle reaches a standard
 * toolhead only where it's slower, and one set on a standard nozzle counts
 * for a toolhead with the Liber High Flow Hotend too.
 *
 * Everything else (plates, plate names, print sequence, thumbnail refs,
 * assemble block) is left untouched.
 *
 * Operates on already-decoded text rather than bytes: encoding and decoding
 * happen once, at the zip I/O boundary.
 */
const METADATA_LINE = /^(\s*<metadata\s+key="([^"]+)"\s+value=")([^"]*)("\s*\/>.*)$/s;
const RANGE_OPTION = /(<option\s+opt_key="([^"<>]+)"\s*>)([^<]*)(<\/option>(?:[ \t]*\r?\n)?)/g;
// Only numbers, percentages and `nil` count as an override list, so a
// free-text value (an object name containing a comma, say) is never touched.
const NUMBER_OR_NIL = /^(?:nil|-?\d+(?:\.\d+)?%?)$/;

const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);

/** An override's value for the U1, or null when it holds none for a nozzle the U1 follows. */
function overrideValue(key: string, value: string, columns: NozzleColumns | null, project: JsonRecord): string | null {
  const entries = value.split(",").map((entry) => entry.trim());
  if (!entries.every((entry) => NUMBER_OR_NIL.test(entry))) return value;
  const named = columns !== null && entries.length === columns.count && NOZZLE_VARIANT_KEYS.has(key) ? columns : null;
  if (named === null) return !entries.includes("nil") ? value : entries[0] === "nil" ? null : entries[0];

  const set = (group: readonly number[]) => group.map((column) => entries[column]).filter((entry) => entry !== "nil");
  // An override set only for a nozzle the U1 doesn't follow elsewhere (the X2D's Bowden one) is still the creator's.
  const standard = lowestValue([set(named.standard), set(named.otherStandard)].find((group) => group.length > 0) ?? []);
  const highFlow = lowestValue(set(named.highFlow));
  if (named.highFlowInstalled && highFlow !== null) {
    const outerWallSpeed = Number(first(project.outer_wall_speed)) || 100;
    const { value: slowest } = standardToolheadValue(key, { stock: first(project[key]), standard, highFlow, installed: named.installed, outerWallSpeed });
    if (slowest === undefined) return null;
    return String(slowest) === String(highFlow) ? String(slowest) : `${String(slowest)},${String(highFlow)}`;
  }
  if (standard === null) return null;
  const liber = Array.isArray(project.nozzle_volume_type) && project.nozzle_volume_type.includes("high_flow");
  return highFlow === null || (liber && named.installed === 0) ? String(standard) : `${String(standard)},${String(highFlow)}`;
}

/** @param project the converted project's own settings, which an override set on a high-flow nozzle is compared with. */
export function adaptModelSettings(bambuXmlText: string, columns: NozzleColumns | null = null, project: JsonRecord = {}): string {
  // Split on "\n" but re-append it to every piece except a trailing one with
  // no newline, keeping each line's own LF or CRLF ending.
  const parts = bambuXmlText.split("\n");
  const lines = parts.map((part, i) => (i < parts.length - 1 ? `${part}\n` : part));
  const adapted: string[] = [];
  for (const line of lines) {
    if (line.includes('key="filament_volume_maps"')) continue;
    const match = METADATA_LINE.exec(line);
    if (!match) {
      adapted.push(line);
      continue;
    }
    const value = overrideValue(match[2], match[3], columns, project);
    if (value !== null) adapted.push(value === match[3] ? line : `${match[1]}${value}${match[4]}`);
  }
  return adapted.join("");
}

/** The same for the settings a height range has (`Metadata/layer_config_ranges.xml`). */
export function adaptLayerRanges(xmlText: string, columns: NozzleColumns | null = null, project: JsonRecord = {}): string {
  return xmlText.replace(RANGE_OPTION, (option: string, open: string, key: string, value: string, close: string) => {
    const adapted = overrideValue(key, value, columns, project);
    if (adapted === null) return "";
    return adapted === value ? option : `${open}${adapted}${close}`;
  });
}
