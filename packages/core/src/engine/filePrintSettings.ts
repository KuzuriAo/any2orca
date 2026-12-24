// SPDX-License-Identifier: MIT
/**
 * The print settings `printSettings: "file"` takes from a source file whether or not the file marks them as changed,
 * and how a note quotes one of them.
 *
 * A project saved again in a second slicer can carry the creator's choices without marking them as changed (OrcaSlicer
 * can make presets of a Bambu Studio file's settings, named after the file, and list only what is changed after that;
 * sources/resave.ts recognizes such a file). The customization gate (policy.ts) then replaces them with the U1
 * profile's values. These are the settings a user can ask to keep anyway, on such a file only: the creator's choices of how to print (walls, shells, infill, seams, supports, ironing,
 * fuzzy skin and the like), read from Snapmaker Orca's own settings pages so the list follows each release.
 *
 * Left out, whatever the page: speeds, accelerations and jerk (an unmarked one is most likely the source printer's
 * own default, and keeps today's rules), the layer height (it picks the profile), the G-code output section and the
 * timelapse type (the U1's firmware and Snapmaker Orca's own output), and every setting with a rule of its own in
 * policy.ts. Line widths carry only when the converted nozzle size is the file's.
 */
import { SETTINGS_CATALOG } from "../diff/settingsCatalog.js";
import { PRESET_KEYS } from "../presets/presetKeys.js";
import { ALWAYS_TRANSFER_KEYS, BLOCKLIST, MIN_COMPARISON_KEYS, U1_VALUE_KEYS } from "./policy.js";

/** The values `printSettings` takes: "changed" (the default) carries only what the file marks as changed. */
export const PRINT_SETTINGS_MODES = ["changed", "file"] as const;
/** Which of a file's print settings a conversion takes: "changed" (the default) or "file" (see `ConvertOptions.printSettings`). */
export type PrintSettingsMode = (typeof PRINT_SETTINGS_MODES)[number];

/** Snapmaker Orca's print settings pages that hold the creator's choices of how to print. */
const PAGES: ReadonlySet<string> = new Set(["Quality", "Strength", "Support", "Others"]);
const SECTIONS_LEFT_OUT: ReadonlySet<string> = new Set(["G-code output"]);
const KEYS_LEFT_OUT: ReadonlySet<string> = new Set(["layer_height", "timelapse_type"]);
const WITH_OWN_RULE: ReadonlySet<string> = new Set([...BLOCKLIST, ...U1_VALUE_KEYS, ...MIN_COMPARISON_KEYS, ...ALWAYS_TRANSFER_KEYS]);

/** A line width: carried only when the nozzle size stays the same, since a width in mm is made for its nozzle. */
export function isLineWidthKey(key: string): boolean {
  return key.endsWith("line_width");
}

/** Every setting `printSettings: "file"` may take from the file, sorted. Line widths included; see {@link isLineWidthKey}. */
export const FILE_PRINT_SETTING_KEYS: readonly string[] = Object.freeze(
  PRESET_KEYS.filter((key) => {
    const info = SETTINGS_CATALOG[key];
    if (!info || info.page === null || !PAGES.has(info.page)) return false;
    if (info.section !== null && SECTIONS_LEFT_OUT.has(info.section)) return false;
    if (KEYS_LEFT_OUT.has(key) || WITH_OWN_RULE.has(key)) return false;
    return !/(?:_speed|_acceleration|_jerk)$/.test(key);
  }),
);

/** The keys for one conversion: line widths only when the converted nozzle size is the file's. */
export function filePrintSettingKeys(sameNozzleSize: boolean): ReadonlySet<string> {
  return new Set(sameNozzleSize ? FILE_PRINT_SETTING_KEYS : FILE_PRINT_SETTING_KEYS.filter((key) => !isLineWidthKey(key)));
}

/** Types whose values a note may quote: numbers, percentages, on/off and Snapmaker Orca's own choices. */
const QUOTABLE_TYPES: ReadonlySet<string> = new Set(["coInt", "coInts", "coFloat", "coFloats", "coPercent", "coPercents", "coFloatOrPercent", "coFloatsOrPercents", "coBool", "coBools", "coEnum"]);

/**
 * A value as a note shows it, or null when it isn't a short plain number, percentage, on/off or one of Snapmaker
 * Orca's choices (a file can put anything in a value). A choice is shown by the name Snapmaker Orca's settings pages
 * give it ("Monotonic line" for "monotonicline"), or by its value where the catalog has no name for it.
 */
export function quotableValue(key: string, value: unknown): string | null {
  const info = Object.hasOwn(SETTINGS_CATALOG, key) ? SETTINGS_CATALOG[key] : undefined;
  if (!info || info.type === null || !QUOTABLE_TYPES.has(info.type)) return null;
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string" && typeof first !== "number") return null;
  const text = String(first);
  if (info.type === "coEnum") {
    const i = info.choices?.indexOf(text) ?? -1;
    return i === -1 ? null : (info.choiceLabels?.[i] ?? text);
  }
  if (info.type === "coBool" || info.type === "coBools") return text === "1" ? "on" : text === "0" ? "off" : null;
  return /^-?\d{1,6}(?:\.\d{1,4})?%?$/.test(text) ? text : null;
}

/** Whether a setting's value is one of a fixed set of choices, which a note quotes by its name. */
export function isChoiceSetting(key: string): boolean {
  return Object.hasOwn(SETTINGS_CATALOG, key) && SETTINGS_CATALOG[key].type === "coEnum";
}

/**
 * A setting's name as a note shows it: Snapmaker Orca's label in lowercase (acronyms kept), with "support" in front of
 * a Support page label that doesn't say it ("Type" is the support type there).
 */
export function settingName(key: string): string {
  const info = Object.hasOwn(SETTINGS_CATALOG, key) ? SETTINGS_CATALOG[key] : undefined;
  if (!info?.label) return key;
  const label = info.page === "Support" && !/support|raft/i.test(info.label) ? `Support ${info.label}` : info.label;
  // The overhang speeds are labeled by how much of the line hangs over ("75%"), which says nothing on its own.
  if (/^\d+%$/.test(label)) return `${label} overhang`;
  return label.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase());
}

/** The settings a note names first when they're among its examples: the ones most people set and recognize. */
const EXAMPLES_FIRST: readonly string[] = [
  "wall_loops",
  "top_surface_pattern",
  "sparse_infill_pattern",
  "top_shell_layers",
  "bottom_shell_layers",
  "bottom_surface_pattern",
  "enable_support",
  "support_type",
  "support_threshold_angle",
  "seam_position",
  "ironing_type",
  "brim_width",
  "fuzzy_skin",
  "wall_generator",
  "wall_sequence",
  "spiral_mode",
];

/** A note's examples in order: the well-known settings first, then the order Snapmaker Orca's pages show them. */
export function byNoteInterest(a: string, b: string): number {
  const first = (key: string) => {
    const i = EXAMPLES_FIRST.indexOf(key);
    return i === -1 ? EXAMPLES_FIRST.length : i;
  };
  const order = (key: string) => (Object.hasOwn(SETTINGS_CATALOG, key) ? (SETTINGS_CATALOG[key].order ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER);
  return first(a) - first(b) || order(a) - order(b) || a.localeCompare(b);
}
