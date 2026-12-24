// SPDX-License-Identifier: MIT
import { FLOW_LAYOUT_KEYS } from "./applyFilamentFlowVariants.js";
import { settingLimits } from "../diff/settingLimits.js";
import { SETTINGS_CATALOG } from "../diff/settingsCatalog.js";
import { coerceValue } from "./coerceValue.js";
import { collapseNozzleVariants, NOZZLE_VARIANT_KEYS } from "./collapseNozzleVariants.js";
import { activeNozzleVolumeType, detectVariantIndex } from "./detectVariantIndex.js";
import { byNoteInterest, isChoiceSetting, quotableValue, settingName } from "./filePrintSettings.js";
import { jsonEqual } from "./internal/jsonEqual.js";
import { standardToolheadValue } from "./nozzleColumns.js";
import { PRINTER_KEYS_KEPT } from "./policy.js";
import { resolveMinIfLower } from "./resolveMinIfLower.js";
import { stripBambuOnlyNozzleVariantKeys } from "./stripBambuOnlyNozzleVariantKeys.js";
import type { JsonRecord } from "./types.js";

export type ChangedTriple = [key: string, oldValue: unknown, newValue: unknown];

const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);

/** Bambu/Orca both store this as an array whose first element is a `;`-joined key list (remaining elements are unused padding). */
function parseDifferentSettingsToSystem(value: unknown): Set<string> {
  if (!Array.isArray(value) || value.length === 0) return new Set();
  return new Set(
    String(value[0])
      .split(";")
      .filter((k) => k.length > 0),
  );
}

// Older option names Snapmaker Orca still reads and translates itself (Bambu Studio's infill and ironing "zig-zag").
const LEGACY_CHOICES: ReadonlySet<string> = new Set(["zig-zag"]);

/** For a setting with a fixed set of choices, the first value that isn't one Snapmaker Orca offers, if any. */
function unknownChoice(key: string, value: unknown, release: string | undefined): string | null {
  const info = Object.hasOwn(SETTINGS_CATALOG, key) ? SETTINGS_CATALOG[key] : undefined;
  const choices = settingLimits(key, release)?.choices;
  if (!info || info.type !== "coEnum" || !choices) return null;
  for (const entry of Array.isArray(value) ? value : [value]) {
    const text = String(entry);
    if (!choices.includes(text) && !LEGACY_CHOICES.has(text)) return text;
  }
  return null;
}

export interface BuildProjectSettingsResult {
  newSettings: JsonRecord;
  changedKeys: ChangedTriple[];
  filamentChanged: ChangedTriple[];
  transferableCount: number;
  /** Keys the creator changed whose values couldn't be fitted to the U1's layout, so the U1's stock value was kept (each with a warning). */
  notCarried: string[];
  /** Under `fileSettings.carry`: settings taken from the file that it didn't mark as changed, with the U1's value and the file's. */
  keptFromFile: ChangedTriple[];
  /**
   * For each setting the creator changed that their printer stores per nozzle type, the value for a toolhead with the
   * Liber High Flow Hotend: the one they printed with on a high-flow nozzle, or null when they printed with a standard
   * one, whose value then counts for both (applyHighFlowHotends).
   */
  creatorHighFlow: Map<string, unknown>;
  /** The creator's speeds for a high-flow nozzle that are above Snapmaker's stock, so standard toolheads don't get them, with the stock value. */
  tooFastForStandard: ChangedTriple[];
}

/** The print settings `printSettings: "file"` may take, and whether it's on (filePrintSettings.ts). */
export interface FilePrintSettingsChoice {
  keys: ReadonlySet<string>;
  /** Take them whether or not the file marks them as changed (only on an `unmarked` file). */
  carry: boolean;
  /** The file was saved again in a second slicer that left the creator's print settings unmarked (sources/resave.ts). */
  unmarked: boolean;
}

const NO_CHANGES_MARKED =
  "  WARN: No changed print settings were marked in this file. If the printer profile was switched in the slicer without re-applying the settings afterward, they may not have carried over.";

/**
 * Under `printSettings: "file"` on any other file: what it doesn't mark is its printer's own preset, not the creator's
 * choice, so the U1's tuned values stay.
 */
const NOTHING_TO_KEEP =
  "  WARN: \"Keep this file's print settings\" changed nothing: it applies only to a project saved again in a second slicer that left the creator's print settings unmarked, and this one wasn't.";

/** "a, b and c", or "a, b, and 4 more". */
function listed(items: readonly string[], more: number): string {
  if (more > 0) return `${items.join(", ")}, and ${more} more`;
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Up to `max` settings a note can quote, the well-known ones first: only plain numbers, percentages and Snapmaker Orca's own choices. */
function quoted(triples: readonly ChangedTriple[], max: number, show: (key: string, u1: string, file: string) => string): string[] {
  const out: string[] = [];
  for (const [key, u1, file] of [...triples].sort(([a], [b]) => byNoteInterest(a, b))) {
    const shownU1 = quotableValue(key, u1);
    const shownFile = quotableValue(key, file);
    if (shownU1 === null || shownFile === null) continue;
    out.push(show(key, shownU1, shownFile));
    if (out.length === max) break;
  }
  return out;
}

/** The note for a project saved again in a second slicer that left the creator's print settings unmarked, where some differ from the U1's. */
function unmarkedNote(unmarked: readonly ChangedTriple[]): string {
  // A choice is quoted, since its name can be several words ("No ironing" → "Top surfaces").
  const q = (key: string, value: string) => (isChoiceSetting(key) ? `"${value}"` : value);
  const examples = quoted(unmarked, 3, (key, u1, file) => `${settingName(key)} ${q(key, file)} → ${q(key, u1)}`);
  const what =
    examples.length > 0
      ? `so Snapmaker's tuned values were used for them: ${listed(examples, unmarked.length - examples.length)}.`
      : `so Snapmaker's tuned values were used for ${unmarked.length} of them.`;
  return `  WARN: This project was saved again in a second slicer that doesn't mark the creator's print settings as changed, ${what} To keep the file's own values, convert with "Keep this file's print settings" on.`;
}

/** The note for settings kept from the file under `printSettings: "file"`. */
function keptNote(kept: readonly ChangedTriple[]): string {
  const examples = quoted(kept, 2, (key, _u1, file) => `${settingName(key)} (${file})`);
  const n = kept.length;
  const head = `Kept ${n} of this file's print settings that ${n === 1 ? "wasn't" : "weren't"} marked as changed`;
  if (examples.length === 0) return `  WARN: ${head}.`;
  return `  WARN: ${head}${n === 1 ? ": " : ", such as "}${listed(examples, 0)}.`;
}

/** The note for a creator's high-flow speeds that no toolhead gets, because none was marked as having the hotend for them. */
export function highFlowSpeedsNote(tooFast: readonly ChangedTriple[]): string {
  const examples = quoted(tooFast, 3, (key, _stock, file) => `${settingName(key)} (${file})`);
  const which = examples.length > 0 ? `: ${listed(examples, tooFast.length - examples.length)}` : "";
  return `  WARN: If your U1 has the Liber High Flow Hotend, choose its toolheads and convert again to use the speeds the creator set for a high-flow nozzle${which}. They're faster than Snapmaker's stock speeds for a standard hotend, so standard toolheads don't get them.`;
}

/**
 * The core project_settings.config merge: transfer whatever's eligible
 * from the Bambu source onto the Orca baseline template, overlay the
 * per-project filament arrays, and rebuild `different_settings_to_system`
 * so Orca doesn't silently fall back to the system preset for anything we
 * changed. Settings that must keep the U1 profile's value are simply never
 * transferred (they're in `blocklist`), so the baseline's stock value stays.
 *
 * @param filamentKeyArrays from `extractFilamentSlots`'s result (`null` when extraction failed -- treated as no overlay).
 * @param blocklist keys that must never transfer from Bambu: physical-hardware/machine-identity keys (`BLOCKLIST`) and keys that keep the U1 profile's own value (`U1_VALUE_KEYS`).
 * @param minComparisonKeys travel_speed/`*_acceleration`-style motion-safety keys: honored only when Bambu's value is LOWER than the U1 profile's own default, unconditionally (not gated on customization) -- see that constant's own doc comment.
 * @param alwaysTransferKeys keys that always track Bambu's real value, unconditionally (not gated on customization, no min-comparison either) -- e.g. print_sequence (layout-coupled) and the infill-density family (Bambu's customization flag doesn't reliably cover them) -- see that constant's own doc comment.
 */
export function buildProjectSettings(
  baselineSettings: JsonRecord,
  bambuSettings: JsonRecord,
  filamentKeyArrays: Record<string, unknown[]> | null,
  blocklist: ReadonlySet<string>,
  minComparisonKeys: ReadonlySet<string>,
  alwaysTransferKeys: ReadonlySet<string>,
  warnings: string[],
  /** The Snapmaker Orca release the file is for: a choice is checked against what it offers. Absent: the newest. */
  release?: string,
  /**
   * The settings `printSettings: "file"` may take. With `carry`, they're taken whether or not the file marks them as
   * changed; without it, they're only compared, for the note on a file that marks none of its print settings.
   */
  fileSettings?: FilePrintSettingsChoice,
): BuildProjectSettingsResult {
  // Bambu's OWN customized-keys signal (from the source file, before any
  // of our merging) -- the creator explicitly touched these in Bambu
  // Studio, as opposed to Bambu's file just incidentally reporting its
  // printer/preset's own unmodified default for a key.
  const bambuCustomizedKeys = parseDifferentSettingsToSystem(bambuSettings.different_settings_to_system);

  // The source's per-nozzle values, reduced to the [standard, high flow] pair every step below expects. Its own
  // columns say which was used; the filament columns only stand in for them when a file names no print columns.
  const { settings: source, conflicts, variantIndex: usedVariant, highFlowInstalled } = collapseNozzleVariants(bambuSettings);
  const variantIndex = usedVariant ?? detectVariantIndex(bambuSettings);
  const printedHighFlow = highFlowInstalled ?? activeNozzleVolumeType(bambuSettings)?.includes("highflow") === true;
  const sharedKeys = Object.keys(bambuSettings).filter((k) => Object.hasOwn(baselineSettings, k));

  // Ordinary transfer: only keys the creator explicitly customized in
  // Bambu Studio. Everything else keeps the selected U1 tier's own tuned
  // value (see the customization gate's comment in policy.ts), unless the
  // user asked to keep the file's print settings (filePrintSettings.ts).
  const candidates = sharedKeys
    .filter((k) => !blocklist.has(k) && !minComparisonKeys.has(k) && !alwaysTransferKeys.has(k))
    // Filament arrays and flush volumes are overlaid as a whole below, sized to the project's filaments.
    .filter((k) => !(filamentKeyArrays && Object.hasOwn(filamentKeyArrays, k)) && !k.startsWith("flush_volumes_"))
    // The flow layout is written for the U1's nozzles afterwards (applyFilamentFlowVariants); a file already set up
    // for the U1 lists it as changed, which isn't the creator's doing.
    .filter((k) => !FLOW_LAYOUT_KEYS.has(k));
  // Only a file whose marks a second slicer lost: on any other, what it doesn't mark is its printer's own preset.
  const takeFromFile = (k: string) => fileSettings?.carry === true && fileSettings.unmarked && fileSettings.keys.has(k);
  const transferable = candidates.filter((k) => bambuCustomizedKeys.has(k) || takeFromFile(k)).sort();

  const newSettings: JsonRecord = { ...baselineSettings };
  const changedKeys: ChangedTriple[] = [];
  const notCarried: string[] = [];
  const creatorHighFlow = new Map<string, unknown>();
  const tooFastForStandard: ChangedTriple[] = [];
  // A file is set up for standard toolheads whatever the creator printed with, so their values follow standardToolheadValue.
  const creatorValue = (key: string): unknown => {
    const pair = source[key];
    if (!NOZZLE_VARIANT_KEYS.has(key) || !Array.isArray(pair) || pair.length !== 2) return pair;
    if (!printedHighFlow) {
      if (variantIndex !== null) creatorHighFlow.set(key, null);
      return pair;
    }
    const [standard, highFlow] = pair as unknown[];
    const stockValue = baselineSettings[key];
    const stock = first(stockValue);
    // Read after outer_wall_speed itself: the keys are sorted, and only small_perimeter_speed is a percentage of it.
    const outerWallSpeed = Number(first(newSettings.outer_wall_speed)) || 100;
    const { value, tooFast } = standardToolheadValue(key, { stock, standard, highFlow, installed: variantIndex === null ? null : 1, outerWallSpeed });
    creatorHighFlow.set(key, highFlow);
    if (tooFast) tooFastForStandard.push([key, stock, highFlow]);
    // Where the U1 has a place for each hotend type, the creator's high-flow value stays in the high-flow one.
    return Array.isArray(stockValue) && stockValue.length === 2 ? [value, highFlow] : value;
  };
  for (const key of transferable) {
    const [newVal, changed, didNotFit] = coerceValue(baselineSettings[key], creatorValue(key), key, warnings, variantIndex);
    const unknown = didNotFit ? null : unknownChoice(key, newVal, release);
    if (unknown !== null) {
      notCarried.push(key);
      warnings.push(`  WARN: the creator's ${key} ("${unknown.slice(0, 40)}") isn't one of Snapmaker Orca's choices, so Snapmaker's stock value is used.`);
      continue;
    }
    if (didNotFit) {
      notCarried.push(key);
      const shown = String(source[key]);
      warnings.push(`  WARN: the creator changed ${key}, but its values${shown ? ` (${shown})` : ""} don't fit the U1's layout, so Snapmaker's stock value is used.`);
    }
    if (changed) {
      changedKeys.push([key, baselineSettings[key], newVal]);
      newSettings[key] = newVal;
    }
  }

  // What the ordinary transfer took only because the user asked to keep the file's print settings.
  const keptFromFile = changedKeys.filter(([key]) => !bambuCustomizedKeys.has(key));

  // Motion-safety keys: unconditional (not gated on the customization
  // flag above) -- Bambu's value is honored only when it's lower/more
  // conservative than the U1 tier's own default. See minComparisonKeys.
  const minCompareApplicable = sharedKeys.filter((k) => minComparisonKeys.has(k) && !blocklist.has(k)).sort();
  for (const key of minCompareApplicable) {
    const [newVal, changed] = resolveMinIfLower(baselineSettings[key], source[key], variantIndex);
    if (changed) {
      changedKeys.push([key, baselineSettings[key], newVal]);
      newSettings[key] = newVal;
    }
  }

  // Layout-coupled keys: unconditional (not gated on the customization
  // flag) -- always track Bambu's real value. See alwaysTransferKeys.
  const alwaysTransferApplicable = sharedKeys.filter((k) => alwaysTransferKeys.has(k) && !blocklist.has(k)).sort();
  for (const key of alwaysTransferApplicable) {
    const [newVal, changed] = coerceValue(baselineSettings[key], source[key], key, warnings, variantIndex);
    const unknown = unknownChoice(key, newVal, release);
    if (unknown !== null) {
      notCarried.push(key);
      warnings.push(`  WARN: the source file's ${key} ("${unknown.slice(0, 40)}") isn't one of Snapmaker Orca's choices, so Snapmaker's stock value is used.`);
      continue;
    }
    if (changed) {
      changedKeys.push([key, baselineSettings[key], newVal]);
      newSettings[key] = newVal;
    }
  }

  // A project saved again in a second slicer that left the creator's print settings unmarked (sources/resave.ts) still
  // holds the creator's values; the note says which were replaced and that the option keeps them. On any other file,
  // what it doesn't mark is its printer's own preset, and a file that marks nothing and carries nothing may be an export
  // after a printer profile switch (Anycubic Slicer Next), whose tuning was lost before it was saved.
  if (keptFromFile.length > 0) {
    warnings.push(keptNote(keptFromFile));
  } else if (fileSettings?.unmarked) {
    const unmarked: ChangedTriple[] = [];
    if (!fileSettings.carry) {
      for (const key of candidates.filter((k) => fileSettings.keys.has(k) && !bambuCustomizedKeys.has(k)).sort()) {
        const [fileValue, differs, didNotFit] = coerceValue(baselineSettings[key], source[key], key, [], variantIndex);
        if (differs && !didNotFit && unknownChoice(key, fileValue, release) === null) unmarked.push([key, baselineSettings[key], fileValue]);
      }
    }
    if (unmarked.length > 0) warnings.push(unmarkedNote(unmarked));
  } else {
    if (fileSettings?.carry) warnings.push(NOTHING_TO_KEEP);
    if (bambuCustomizedKeys.size === 0 && changedKeys.length === 0) warnings.push(NO_CHANGES_MARKED);
  }

  // Only for keys that were actually carried over: a disagreement in a setting the U1 doesn't take from the source isn't news.
  const carried = new Set([...transferable, ...minCompareApplicable, ...alwaysTransferApplicable]);
  for (const [key, values] of conflicts) {
    if (!carried.has(key) || notCarried.includes(key)) continue;
    warnings.push(`  WARN: ${key} differs between the source printer's two nozzles (${values.join(", ")}); the lower value is used for every toolhead.`);
  }

  // Overlay filament identity/color/property arrays (full replacement).
  const filamentChanged: ChangedTriple[] = [];
  for (const [key, arr] of Object.entries(filamentKeyArrays ?? {})) {
    const old = newSettings[key];
    if (!jsonEqual(old, arr)) {
      filamentChanged.push([key, old, arr]);
    }
    newSettings[key] = arr;
  }

  // Unconditional safety net, not gated on anything above -- see this
  // function's own doc comment for why a Bambu-only nozzle-variant field
  // must never survive into U1 output regardless of how it got here.
  stripBambuOnlyNozzleVariantKeys(newSettings, baselineSettings);

  // Flag EVERY key we actually write in different_settings_to_system,
  // unconditionally -- not just the ones that changed this merge. Orca
  // doesn't just read project_settings.config at face value -- for any
  // key not listed here, it falls back to whatever LOCAL system preset
  // matches print_settings_id, silently ignoring the value we wrote even
  // though it's correct on disk. Every key is listed: a value equal to the
  // system preset's is harmless to list, while a differing one left
  // unlisted would be silently reverted when the file is opened.
  //
  // A stock baseline has no list of its own (Snapmaker Orca writes none
  // for an unmodified project), so one is created with Orca's layout: the
  // print entry, one entry per filament, then the printer entry, which
  // names the printer settings the file keeps (PRINTER_KEYS_KEPT).
  const allKeys = Object.keys(newSettings)
    .filter((k) => k !== "different_settings_to_system")
    .sort();
  const diffs = newSettings.different_settings_to_system;
  const filamentCount = Array.isArray(newSettings.filament_colour) ? newSettings.filament_colour.length : 1;
  newSettings.different_settings_to_system = Array.isArray(diffs)
    ? [allKeys.join(";"), ...diffs.slice(1)]
    : [allKeys.join(";"), ...Array.from({ length: filamentCount }, () => ""), PRINTER_KEYS_KEPT.join(";")];

  return {
    newSettings,
    changedKeys,
    filamentChanged,
    transferableCount: transferable.length + minCompareApplicable.length + alwaysTransferApplicable.length,
    notCarried,
    keptFromFile,
    creatorHighFlow,
    tooFastForStandard,
  };
}
