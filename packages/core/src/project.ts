// SPDX-License-Identifier: MIT
/**
 * The two-step API: open a file once, inspect it, convert it (as many
 * times as needed, e.g. with a different profile picked in a UI).
 *
 * `convert()` runs in the caller's own process: read the 3MF, match a
 * profile, merge settings, recenter objects, write the output. The request
 * and response pass through JSON, so numbers serialize the same way every
 * time (e.g. -0 becomes 0) and output is reproducible byte for byte.
 */
import { applyPolicyB, policyBFallbackNote, type PolicyBApplied } from "./sources/prusa/policyB.js";
import { applyConvertResponse, prepareConvertRequest } from "./archive/zip.js";
import { nameHybridNozzles } from "./archive/hybridNozzles.js";
import { MODEL_SETTINGS_PATH } from "./archive/paths.js";
import type { ParsedProject } from "./sources/index.js";
import { unwrapIfBundle, type BundleEntry } from "./archive/unwrapBundle.js";
import { DEFAULT_NOZZLE, detectNozzleDiameter, NOZZLE_CHOICES, sourceNozzleSizes, type NozzleChoice } from "./engine/detectNozzleDiameter.js";
import { parseTierName } from "./engine/parseTierName.js";
import { FILAMENT_COMPLIANCE_MODES, type FilamentComplianceMode } from "./engine/filamentComplianceNames.js";
import { PRINT_SETTINGS_MODES, type PrintSettingsMode } from "./engine/filePrintSettings.js";
import { pickProfile } from "./engine/pickProfile.js";
import { runConvertPipeline } from "./engine/runConvertPipeline.js";
import { diffSettings } from "./diff/diffSettings.js";
import { Any2orcaError } from "./errors.js";
import { toWhatChanged, type WhatChanged } from "./explain/whatChanged.js";
import { cleanWarnings, noteFrom, sortNotes, type ConvertNote } from "./explain/notes.js";
export { cleanWarnings };
import { filamentPresetNotes } from "./explain/filamentNotes.js";
import { inspectProject, type Inspection } from "./inspect.js";
import { filamentCountOf, readPartPaint, readPlateFilaments, type PartPaint, type PlateFilaments } from "./archive/plateFilaments.js";
import { flattenedNote, flattenLayers } from "./archive/flattenLayers.js";
import { layerHeightNotes, layerLimitsOf } from "./explain/layerNotes.js";
import { planFilamentSwaps, type SwapPlan } from "./swapPlan.js";
import { plateFilamentNotes, sharedLayerFilamentNote } from "./explain/plateNotes.js";
import { spaceReviewNotes } from "./explain/spaceNotes.js";
import { catalogEngine, loadCatalog, ProfileCatalog, type ProfileSource, type ProfileSummary, type RetiredProfile } from "./profiles.js";
import {
  ConvertRequestSchema,
  ConvertResponseSchema,
  HighFlowHotendsSchema,
  type ConvertRequest,
  type ConvertResponse,
  type ProfileMatch,
  type Shifts,
} from "./schema.js";
import { resolveAboveStockChoice, type AboveStockChoice } from "./engine/aboveStock.js";
import { presetFingerprint, resolvePreset, type Preset, type PresetChange } from "./presets/preset.js";
import { encodeStamp, STAMP_PATH, type OutputStamp } from "./stamp.js";
import { plainText } from "./plainText.js";
import { VERSION } from "./version.js";

/** Options for reading a .3mf. */
export interface OpenOptions {
  /**
   * The most the project may unpack to, in bytes: 2 GB by default, which a browser tab can hold, and at most
   * 16 GB. Raise it in Node for a larger project; a project over the limit throws `too_large`.
   */
  maxUnpackedBytes?: number;
}

/** The options of a conversion. Only `profiles` is required. */
export interface ConvertOptions {
  /** Where profiles come from. Pass the same catalog for every conversion so profiles load once. */
  profiles: ProfileSource | ProfileCatalog;
  /**
   * The Snapmaker Orca release to convert for, e.g. "2.4.0": its profiles,
   * its stock values and the `Application` line the file carries. Pick the
   * release the user has installed; Snapmaker Orca's command line refuses a
   * value an older release doesn't accept. Default: the newest release the
   * catalog holds. `ProfileCatalog.releases()` lists them; one it doesn't
   * hold throws {@link Any2orcaError} `release_not_found`.
   */
  snapmakerOrcaVersion?: string;
  /**
   * The nozzle size the user's U1 has, which the converted file is for: "0.2", "0.4", "0.6" or "0.8" (one size for
   * all four toolheads, as Snapmaker Orca allows), or "match" for the creator's own size. Default "0.4", the stock
   * nozzle most U1s run. A creator's size that differs gets a note and a What changed item; a project that mixes
   * sizes (Bambu Studio's multi-diameter mode) gets a note naming the filaments on other sizes. Can't contradict
   * `profileId` or a preset, whose profile names its own size.
   */
  nozzle?: NozzleChoice;
  /**
   * One layer height, in mm, for the whole project: the U1 profile for the nozzle that has it (the heights the
   * catalog's profiles for that nozzle size have: `catalog.list({ nozzleDiameter })` and each one's `layerHeight`).
   * It replaces the creator's variable layer heights, the layer heights set for ranges of an object's height and the
   * layer heights set on objects, which Snapmaker Orca otherwise slices as they are, even outside the range Snapmaker's
   * profiles use for the nozzle; a note says which were replaced. Left out, the creator's layers stay as they are, and
   * a note says where they fall outside that range. Can't be combined with `profileId` or a preset, which name
   * their own layer height.
   */
  layerHeight?: number;
  /** Use this profile instead of matching one. A retired id converts with its successor, with a warning. */
  profileId?: string;
  /**
   * Convert onto the preset's base profile and write its print settings over
   * the creator's. Can't be combined with `profileId`. Speeds above the U1's
   * machine limits are still capped; check `report.preset.changes` for
   * values above stock and show them to the user.
   */
  preset?: Preset;
  /**
   * For speeds, accelerations and filament max volumetric speed above
   * Snapmaker's stock values: settings to keep at the creator's value
   * (accelerations and travel speed above stock, uncapped max volumetric
   * speed) and settings to set to Snapmaker's stock value (print speeds).
   * A faster speed set for a high-flow nozzle isn't one of these choices:
   * `highFlowHotends` decides which toolheads get it.
   * The U1's machine limits still cap everything. Each "What changed?" item
   * that can be chosen differently has an `alternative`. Default: none.
   */
  aboveStock?: AboveStockChoice;
  /**
   * Which toolheads have the Liber High Flow Hotend: `true` for all, or one
   * entry per toolhead, T1 first (the U1 has four), e.g. `[true, false, false, false]`.
   * These toolheads get the speeds the creator changed too: the ones they set
   * for a high-flow nozzle, or their standard ones if they printed with that.
   * Default none: the file is for standard hotends, whatever the creator
   * printed with, and a speed they set for a high-flow nozzle is used only
   * where it's slower than Snapmaker's stock one. A note says when that
   * leaves out faster ones. From a project that prints with both kinds of
   * nozzle, each toolhead gets the speeds set for its own kind.
   * Ignored, with a warning, where the nozzle has no high-flow option.
   */
  highFlowHotends?: boolean | readonly boolean[];
  /**
   * The U1's nozzles are hardened steel rather than the stock stainless
   * steel. Changes the 0.4 nozzle profile only (Snapmaker makes the other
   * sizes only in hardened steel). Snapmaker Orca uses it to warn when a
   * filament is too abrasive for the nozzle. Default false.
   */
  hardenedNozzles?: boolean;
  /**
   * Set every filament to a preset Snapmaker Orca ships, with that preset's own settings: Snapmaker's, Polymaker's
   * (the PLA it has U1 presets for; the rest get what `"snapmaker"` gives them) or Generic. Colors and order stay.
   */
  filamentComplianceMode?: FilamentComplianceMode;
  /**
   * Which of the file's print settings to take. `"changed"` (the default): only those the file marks as changed from
   * its printer's own preset; the rest keep the U1 profile's tuned values. `"file"`: on a project saved again in a
   * second slicer that left the creator's choices unmarked (`Inspection.printSettingsUnmarked`), also those choices
   * (walls, shells, infill, seams, supports, ironing, fuzzy skin and the like); on any other file it changes nothing,
   * since what such a file doesn't mark is its printer's own preset, and a note says so. Speeds and accelerations keep
   * their own rules either way, and the U1's machine limits still apply. A note says what was kept; with `"changed"`,
   * such a project gets a note that names the values that were replaced.
   */
  printSettings?: PrintSettingsMode;
  /** Add the output stamp (Metadata/any2orca.json). Default true. */
  stamp?: boolean;
  /**
   * Also put every difference between the original and converted settings
   * in `report.whatChanged.diff` (for "What changed?" > all differences, and
   * its export). The grouped record is always in the report. Default false.
   */
  explain?: boolean;
  /** Called as the conversion moves through its steps, for a progress display. */
  onProgress?: (stage: ConvertStage) => void;
}

/** The steps of a conversion, in order. */
export const CONVERT_STAGES = ["matching", "loading-profile", "merging", "writing"] as const;
/** One of {@link CONVERT_STAGES}, the values this release knows; {@link ConvertStage} also allows ones a later release adds. */
export type KnownConvertStage = (typeof CONVERT_STAGES)[number];
/** One of {@link CONVERT_STAGES}, or a step a later any2orca release added: a progress display can show one it doesn't recognize as it is. */
export type ConvertStage = KnownConvertStage | (string & {});

/**
 * One filament slot of the converted file, in the file's own order. Every
 * filament is kept, however many: the U1 loads four at a time, but a project,
 * even one plate, can use many more, swapped in at pauses the user plans in
 * Snapmaker Orca; that planning depends on this order being the file's.
 */
export interface ReportFilament {
  /** 1-based slot number, as slicers show it. */
  slot: number;
  /** "#RRGGBB", unchanged from the source. */
  color: string;
  /** Material, e.g. "PLA", unchanged from the source. */
  type: string;
  /** The preset name the source file had, e.g. `"Bambu PLA Matte @BBL X1C"`. Empty if it had none. */
  sourceName: string;
  /** The preset name the converted file has: the same, or what `filamentComplianceMode` renamed it to. */
  outputName: string;
}

/** What a conversion did: the profile it used, the notes to show the user, and the file's filaments, plates and changes. */
export interface ConvertReport {
  /** The profile the file was converted with. */
  profile: ProfileSummary;
  /**
   * The nozzle size the file is for, how it was chosen, and the sizes the creator's project uses. Always set by
   * `convert()`; optional so code that builds a report itself (a test's mock) needn't.
   */
  nozzle?: NozzleUsed;
  /** How the profile was matched; absent when `profileId` was given. */
  profileMatch?: ProfileMatch;
  /**
   * Why the profile was chosen, in sentences for the user, when it was auto-matched and the match wasn't plain
   * (the source nozzle has no U1 profile, say). Empty for an exact match, a `profileId` or a preset. Each is also
   * in `warnings` and in `notes`: show one of the three lists, not two.
   */
  profileNotes: string[];
  /** Set when `profileId` named a retired profile and its successor was used. */
  retiredProfile?: RetiredProfile;
  /**
   * Notes worth showing the user, cleaned up for display, in the conversion's order; `notes` has the same sentences
   * sorted by topic, with the filaments each names. Their wording can change in any release: check whether there
   * are any, not what they say.
   */
  warnings: string[];
  /**
   * Every note for the user, once, in one list sorted by topic (the order of `NOTE_TOPICS`) with each topic's
   * headline first: the sentences of `warnings`, `profileNotes` and {@link filamentNotes}, in one style (a capital
   * at the start, a period at the end, "0.4 mm"), each with the filament slots it names. A UI that shows this list
   * in its order, grouped by topic if it likes, needs none of the other three.
   */
  notes: ConvertNote[];
  /** Every note the conversion produced, including routine ones, for logs and bug reports. */
  log: string[];
  /** Product lines that use Generic under `filamentComplianceMode: "snapmaker"`, because Snapmaker makes no preset for them at this nozzle size. */
  filamentComplianceFallback?: string[];
  /** Product lines (or materials) that got the Snapmaker option's preset under `filamentComplianceMode: "polymaker"`, because Polymaker makes no U1 preset for them at this nozzle size. */
  filamentComplianceBrandFallback?: string[];
  /**
   * Under `filamentComplianceMode: "polymaker"` on a nozzle size Snapmaker Orca ships no Polymaker preset for: the
   * sizes it ships them for (["0.4"]), so the note can say so once. Every filament then got the Snapmaker option's preset.
   */
  filamentComplianceBrandSizes?: string[];
  /** Product lines (or materials) whose names stayed as the creator had them under `filamentComplianceMode`, because no Snapmaker or Generic preset fits. */
  filamentComplianceUnchanged?: string[];
  /**
   * Under `filamentComplianceMode`: each filament slot (1-based) set to a preset Snapmaker Orca ships, with that
   * preset's own settings, and the creator's values it replaced (each setting's standard value, before and after).
   * {@link filamentNotes} says it in words.
   */
  filamentPresets?: ReportFilamentPreset[];
  /** How far each object was moved, by object id. */
  shifts: Shifts;
  /**
   * Where each plate sits on the U1's plate grid, in mm from plate 1, keyed by plate number, empty plates included:
   * subtract it from an object's moved position to draw the object on its own plate.
   */
  plateOrigins?: Record<number, [number, number]>;
  /** The plates in the converted file, empty ones included. */
  plates: number;
  /**
   * The filaments each plate of the converted file uses, one entry per plate in order, empty plates included: what
   * to load for it, and whether it needs more at the same height than the U1 has toolheads (`mostAtOnce`; `notes`
   * says so in words). As `inspection.plateFilaments`, read by the converted project's settings. Always set by
   * `convert()`; optional so code that builds a report itself (a test's mock) needn't.
   */
  plateFilaments?: PlateFilaments[];
  /**
   * The range Snapmaker's U1 profiles use for the nozzle, in mm, from the converted file: its minimum and maximum
   * layer height. Compare it with each plate's `layerHeights` to see whether the creator's layers fall outside it
   * (a `layers` note says so, and the `layerHeight` option sets one layer height instead). Layers outside it can
   * still print: filament paintings use 0.04 mm on the 0.4 mm nozzle.
   */
  layerLimits?: { min: number; max: number };
  /**
   * For each plate with more filaments than the U1 has toolheads but no more than that at the same height, how it
   * prints: which filaments share a toolhead, where the pause for each change belongs, which of the file's pauses are
   * already there, and what to load at the start ({@link planFilamentSwaps} with the U1's toolhead count). The notes
   * say the same in words. Absent when no plate needs one, and when the file prints object by object (no pauses apply).
   */
  swapPlans?: SwapPlan[];
  objects: number;
  filamentSlots: number;
  /**
   * Every filament slot of the source, in the file's order, with the name each has in the source and in the output.
   * The copies of the last filament that pad a project to one filament per toolhead aren't listed; What changed says
   * how many were added.
   */
  filaments: ReportFilament[];
  /** The stamp written into the output, or null if `stamp: false`. */
  stamp: OutputStamp | null;
  /** What the conversion changed, grouped by why. */
  whatChanged: WhatChanged;
  /** Set when a preset was used: the settings it set (with values above stock marked) and anything it left out. */
  preset?: { base: string; changes: PresetChange[]; notes: string[] };
}

/** A filament slot set to a preset Snapmaker Orca ships, and the creator's values the preset replaced. */
export interface ReportFilamentPreset {
  /** The slot, counting from 1 as slicers show them. */
  slot: number;
  /** The preset, e.g. "Snapmaker PLA SnapSpeed @U1 0.4 nozzle". */
  preset: string;
  /** Each setting whose standard value differs from the creator's: the key, the creator's value, the preset's. */
  changed: Array<{ key: string; before: string; after: string }>;
}

/** What `convert()` returns: the converted file, and the report on it. */
export interface ConvertResult {
  /** The converted .3mf. */
  output: Uint8Array;
  report: ConvertReport;
}

/** The nozzle size a conversion is for, and how it was chosen. */
export interface NozzleUsed {
  /** What was asked for: a size such as "0.4", or "match" for the creator's. */
  choice: NozzleChoice;
  /** The size the file is converted for, e.g. "0.4". */
  size: string;
  /** The nozzle sizes the creator's project uses, as written, smallest first; empty when the file gives none. */
  sourceSizes: string[];
}

/** The profile `matchProfile()` picks for a project, and how it was matched. */
export interface ProfileChoice {
  profileId: string;
  profileMatch: ProfileMatch;
  /** The nozzle size the choice is for. Always set by `matchProfile()`; optional so a mock built by hand needn't. */
  nozzle?: NozzleUsed;
  /** Keep the source file's own layer height (auto-matched to a tier that isn't an exact layer height match). */
  carrySourceLayerHeight: boolean;
  /** Why the match may not be what the file asked for (an unusable layer height or a nozzle size with no U1 profile), as sentences. */
  notes: string[];
}

function numericLayerHeight(projectSettings: Record<string, unknown>): number | null {
  const raw = projectSettings.layer_height;
  const value = typeof raw === "string" ? Number(raw.trim()) : typeof raw === "number" ? raw : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function rawNozzleDiameter(projectSettings: Record<string, unknown>): number | null {
  const raw = projectSettings.nozzle_diameter;
  const first = Array.isArray(raw) ? raw[0] : raw;
  const value = typeof first === "string" ? Number(first.trim()) : typeof first === "number" ? first : NaN;
  return Number.isFinite(value) ? value : null;
}

/** "0.2 and 0.4 mm" for ["0.2", "0.4"]; "0.4 mm" for one. */
function sizesText(sizes: readonly string[]): string {
  return sizes.length <= 1 ? `${sizes[0] ?? "?"} mm` : `${sizes.slice(0, -1).join(", ")} and ${sizes[sizes.length - 1]} mm`;
}

/** {@link matchProfile}, with each note's topic for `convert()`'s `report.notes`. */
async function matchProfileDetailed(
  projectSettings: Record<string, unknown>,
  profiles: ProfileSource | ProfileCatalog,
  options: { nozzle?: NozzleChoice; layerHeight?: number } = {},
): Promise<ProfileChoice & { topics: ConvertNote[] }> {
  const catalog = await loadCatalog(profiles);
  const choice: NozzleChoice = options.nozzle ?? DEFAULT_NOZZLE;
  const detectedDiameter = detectNozzleDiameter(projectSettings);
  const source = sourceNozzleSizes(projectSettings);
  const size = choice === "match" ? detectedDiameter : choice;
  if (size !== null && catalog.list({ nozzleDiameter: size }).length === 0) {
    const sizes = [...new Set(catalog.list().map((s) => s.nozzleDiameter))].sort((a, b) => Number(a) - Number(b));
    throw new Any2orcaError("profile_not_found", `There is no U1 profile for a ${size} mm nozzle; the catalog has ${sizesText(sizes)}.`);
  }
  const sourceLayerHeight = numericLayerHeight(projectSettings);
  const printSettingsId = projectSettings.print_settings_id;
  // A layer height the user chose is the profile's own, so the match is exact and the creator's name doesn't steer it.
  const chosen = options.layerHeight;
  if (chosen !== undefined) {
    const heights = size ? [...new Set(catalog.list({ nozzleDiameter: size }).map((s) => s.layerHeight))].sort((a, b) => a - b) : [];
    if (size === null || !heights.some((h) => Math.abs(h - chosen) < 1e-6)) {
      throw new Any2orcaError(
        "profile_not_found",
        size === null
          ? `There is no U1 profile with a ${chosen} mm layer height: the project doesn't give a nozzle size, so choose one with the nozzle option.`
          : `There is no U1 profile with a ${chosen} mm layer height for a ${size} mm nozzle; its profiles have ${heights.map((h) => `${Number(h.toFixed(3))}`).join(", ")} mm.`,
      );
    }
  }
  const picked = size
    ? pickProfile(catalog.list({ nozzleDiameter: size }), {
        layerHeight: chosen ?? sourceLayerHeight,
        tierName: chosen === undefined && typeof printSettingsId === "string" ? parseTierName(printSettingsId) : null,
      })
    : null;
  const profileId = picked?.profileId ?? catalog.index.defaultProfileId;
  const used = catalog.get(profileId)?.nozzleDiameter ?? size ?? "";
  const topics: ConvertNote[] = [];
  const notes = { push: (text: string, topic: "nozzle" | "profile" = "nozzle") => topics.push({ topic, text }) };
  const sourceNozzle = rawNozzleDiameter(projectSettings);
  if (choice === "match") {
    if (sourceNozzle === null) {
      notes.push("the source file doesn't give a usable nozzle size, so the default profile is used");
    } else if (detectedDiameter && Math.abs(sourceNozzle - Number(detectedDiameter)) > 1e-6) {
      notes.push(`the source file is set up for a ${sourceNozzle} mm nozzle, which has no U1 profile; the ${detectedDiameter} mm profile is used`);
    }
    if (source.mixed) {
      notes.push(`the creator's project uses ${sizesText(source.sizes)} nozzles; Snapmaker Orca allows one size for all four toolheads, so the whole file is for ${used} mm`);
    }
  } else if (source.mixed) {
    const others = source.filamentSizes.flatMap((s, i) => (s !== null && s !== used ? [`filament ${i + 1} on ${s} mm`] : []));
    notes.push(
      `the creator's project uses ${sizesText(source.sizes)} nozzles${others.length > 0 ? ` (${others.join(", ")})` : ""}; converted for your ${used} mm nozzles, since Snapmaker Orca allows one size for all four toolheads`,
    );
  } else if (sourceNozzle === null) {
    notes.push(`the source file doesn't give a usable nozzle size; converted for your ${used} mm nozzles`);
  } else if (Math.abs(sourceNozzle - Number(used)) > 1e-6) {
    notes.push(`the creator's project is set up for a ${sourceNozzle} mm nozzle; converted for your ${used} mm nozzles (choose ${sourceNozzle} mm if your U1 has them)`);
  }
  if (Object.hasOwn(projectSettings, "layer_height") && sourceLayerHeight === null) {
    notes.push(`the source file's layer height (${plainText(String(projectSettings.layer_height)).slice(0, 40)}) isn't a usable number, so it isn't used to choose the profile`, "profile");
  }
  return {
    profileId,
    nozzle: { choice, size: used, sourceSizes: source.sizes },
    profileMatch: {
      profileId,
      nozzleDiameter: used,
      exact: picked?.exact ?? false,
      matchedByTierName: picked?.matchedByTierName ?? false,
      matchSource: picked ? (picked.matchedByTierName ? "auto-tier-name" : picked.exact ? "auto-exact" : "auto-nearest") : "default-fallback",
    },
    carrySourceLayerHeight: Boolean(picked && !picked.exact && sourceLayerHeight !== null),
    notes: topics.map((note) => note.text),
    topics,
  };
}

/**
 * Picks a profile for a file's settings, the same way every UI should (never
 * re-implement this): among the profiles for the nozzle size the user's U1
 * has (`options.nozzle`, default 0.4; "match" for the creator's own size),
 * the source's own tier name first (from its print_settings_id, e.g. "Extra
 * Fine"), then the nearest layer height, then the catalog default.
 */
export async function matchProfile(
  projectSettings: Record<string, unknown>,
  profiles: ProfileSource | ProfileCatalog,
  options: { nozzle?: NozzleChoice } = {},
): Promise<ProfileChoice> {
  const { topics: _topics, ...choice } = await matchProfileDetailed(projectSettings, profiles, options);
  return choice;
}

/** JSON round trip, as the request and response took over HTTP. */
function viaJson<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value));
}

const BOOLEAN_OPTIONS = ["hardenedNozzles", "stamp", "explain"] as const;

/**
 * Checks what a caller passed before anything uses it. These are programming
 * mistakes rather than problems with a file, so they're a TypeError with a
 * sentence (the worker forwards whatever a page posts, so this is where they're caught).
 */
function checkConvertOptions(options: ConvertOptions | undefined): void {
  const o = (options ?? {}) as unknown as Record<string, unknown>;
  const profiles = o.profiles as { readIndex?: unknown; readProfile?: unknown } | undefined;
  if (!(profiles instanceof ProfileCatalog) && (typeof profiles !== "object" || profiles === null || typeof profiles.readIndex !== "function" || typeof profiles.readProfile !== "function")) {
    throw new TypeError("convert() needs a `profiles` option: a ProfileSource or a ProfileCatalog.");
  }
  if (o.filamentComplianceMode !== undefined && !(FILAMENT_COMPLIANCE_MODES as readonly unknown[]).includes(o.filamentComplianceMode)) {
    throw new TypeError('The `filamentComplianceMode` option must be "snapmaker", "polymaker" or "generic", or left out.');
  }
  if (o.printSettings !== undefined && !(PRINT_SETTINGS_MODES as readonly unknown[]).includes(o.printSettings)) {
    throw new TypeError('The `printSettings` option must be "changed" or "file", or left out.');
  }
  for (const key of BOOLEAN_OPTIONS) {
    if (o[key] !== undefined && typeof o[key] !== "boolean") throw new TypeError(`The \`${key}\` option must be true or false.`);
  }
  if (o.nozzle !== undefined && (typeof o.nozzle !== "string" || !/^(\d{1,2}(\.\d{1,3})?|match)$/.test(o.nozzle))) {
    throw new TypeError(`The \`nozzle\` option must be a nozzle size such as "0.4", or "match" for the creator's size (${NOZZLE_CHOICES.join(", ")}).`);
  }
  if (o.layerHeight !== undefined) {
    if (typeof o.layerHeight !== "number" || !Number.isFinite(o.layerHeight) || o.layerHeight <= 0 || o.layerHeight > 10) {
      throw new TypeError("The `layerHeight` option must be a layer height in mm, such as 0.2, or left out.");
    }
    if (o.profileId !== undefined || o.preset !== undefined) {
      throw new TypeError("The `layerHeight` option can't be combined with `profileId` or `preset`, which name their own layer height. Pass one or the other.");
    }
  }
  if (o.profileId !== undefined && typeof o.profileId !== "string") throw new TypeError("The `profileId` option must be a string.");
  if (o.snapmakerOrcaVersion !== undefined && typeof o.snapmakerOrcaVersion !== "string") {
    throw new TypeError('The `snapmakerOrcaVersion` option must be a version string, for example "2.4.0", or left out.');
  }
  const hf = o.highFlowHotends;
  // A list's length and entries are checked where it's read (normalizeHighFlowOption).
  if (hf !== undefined && typeof hf !== "boolean" && !Array.isArray(hf)) {
    throw new TypeError("The `highFlowHotends` option must be true, false or a list of true/false, one per toolhead.");
  }
  const above = o.aboveStock as { keep?: unknown; stock?: unknown } | undefined;
  const stringList = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));
  if (above !== undefined && (typeof above !== "object" || above === null || !stringList(above.keep) || !stringList(above.stock))) {
    throw new TypeError("The `aboveStock` option must be { keep?: string[], stock?: string[] }.");
  }
  if (o.onProgress !== undefined && typeof o.onProgress !== "function") throw new TypeError("The `onProgress` option must be a function.");
}

function describeIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  return issues
    .slice(0, 3)
    .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

/** An opened source file. Reading it again is the expensive part, so keep one per file. */
export class Project {
  private readonly parsed: ParsedProject;
  private readonly request: ConvertRequest;
  private partPaint?: PartPaint;
  private sourcePlateFilaments?: PlateFilaments[];

  private constructor(parsed: ParsedProject, request: ConvertRequest) {
    this.parsed = parsed;
    this.request = request;
  }

  /** Reads a .3mf. Throws {@link Any2orcaError} (`invalid_file`, `too_large` or `invalid_project`) if it can't be used. */
  static open(bytes: Uint8Array, options: OpenOptions = {}): Project {
    let parsed: ParsedProject;
    try {
      parsed = prepareConvertRequest(bytes, options.maxUnpackedBytes);
    } catch (err) {
      if (err instanceof Any2orcaError) throw err;
      const reason = err instanceof Error ? err.message : String(err);
      // The zip reader's own errors ("invalid zip data", "unexpected EOF") mean a damaged or partial download.
      const damaged = /invalid zip data|unexpected EOF|invalid (block type|length|distance)|unknown compression/i.test(reason);
      const text = damaged ? "it isn't a complete zip archive (a .3mf is one). It may be damaged or only partly downloaded; download it again." : reason;
      throw new Any2orcaError("invalid_file", `This file can't be read as a 3MF project: ${text}`, {
        cause: err,
      });
    }
    const checked = ConvertRequestSchema.safeParse(viaJson(parsed.request));
    if (!checked.success) {
      throw new Any2orcaError("invalid_project", `This project's settings can't be converted: ${describeIssues(checked.error.issues)}`);
    }
    return new Project(parsed, checked.data);
  }

  /** The project's own settings (Metadata/project_settings.config), as a copy: for a settings diff. */
  settings(): Record<string, unknown> {
    return structuredClone(this.request.projectSettings);
  }

  inspect(): Inspection {
    this.sourcePlateFilaments ??= this.plateFilaments(this.request.projectSettings);
    return {
      ...inspectProject(this.request.projectSettings, this.request.objects, this.parsed.warnings, this.parsed.unpackedBytes, this.parsed.sourcePlateOrigins, this.request.plateCount, this.sourcePlateFilaments),
      printSettingsUnmarked: this.parsed.printSettingsUnmarked === true,
    };
  }

  /** The source's settings as the rules read them: a nozzle that changes tips named by what its filaments print on. */
  private printedSettings(): ConvertRequest["projectSettings"] {
    const modelSettings = () => {
      const bytes = this.parsed.zipEntries[MODEL_SETTINGS_PATH];
      return bytes ? new TextDecoder("utf-8").decode(bytes) : "";
    };
    return nameHybridNozzles(this.request.projectSettings, modelSettings, () => (this.sourcePlateFilaments ??= this.plateFilaments(this.request.projectSettings)));
  }

  /**
   * The filaments each plate uses, read by `projectSettings`: the source's for what the creator's file says, a
   * converted project's for what the U1 prints. The meshes' paint is scanned once, on first use.
   */
  private plateFilaments(projectSettings: Readonly<Record<string, unknown>>, zipEntries: Record<string, Uint8Array> = this.parsed.zipEntries): PlateFilaments[] {
    this.partPaint ??= readPartPaint(this.parsed.zipEntries, this.request.objects, this.parsed.partPlacements, filamentCountOf(this.request.projectSettings));
    return readPlateFilaments({
      zipEntries,
      projectSettings,
      objects: this.request.objects,
      partPlacements: this.parsed.partPlacements,
      plateCount: Math.max(1, this.request.plateCount ?? 0),
      paint: this.partPaint,
    });
  }

  /** The profile auto-matching would pick for this file, for the user's nozzle size (`options.nozzle`, default 0.4). */
  matchProfile(profiles: ProfileSource | ProfileCatalog, options: { nozzle?: NozzleChoice } = {}): Promise<ProfileChoice> {
    return matchProfile(this.request.projectSettings, profiles, options);
  }

  async convert(options: ConvertOptions): Promise<ConvertResult> {
    checkConvertOptions(options);
    const progress = options.onProgress ?? (() => {});
    progress("matching");
    const top = await loadCatalog(options.profiles);
    const catalog = options.snapmakerOrcaVersion === undefined ? top : await top.forRelease(options.snapmakerOrcaVersion);
    const routeWarnings: string[] = [];
    const routeNotes: ConvertNote[] = [];
    const route = (topic: ConvertNote["topic"], text: string) => {
      routeWarnings.push(text);
      const note = noteFrom(topic, text);
      if (note) routeNotes.push(note);
    };

    // A PrusaSlicer project records no list of what its creator changed; with the vendor's presets at hand, the
    // list is the diff against the project's print preset (policy B), as a Bambu Studio family project's own list is.
    let policyB: PolicyBApplied | null = null;
    if (this.parsed.prusa) {
      policyB = await applyPolicyB(this.parsed.prusa, top, this.request.projectSettings);
      for (const note of policyB ? policyB.notes : [policyBFallbackNote(this.parsed.prusa, top)]) route("source", note);
    }

    let profileId: string;
    let profileMatch: ProfileMatch | undefined;
    let profileNotes: string[] = [];
    let carrySourceLayerHeight = false;
    let retiredProfile: RetiredProfile | undefined;
    let matchedNozzle: NozzleUsed | undefined;
    if (options.preset && options.profileId) {
      throw new Any2orcaError("invalid_preset", "A preset sets its own profile, so it can't be combined with a profile id.");
    }
    const preset = options.preset ? await resolvePreset(options.preset, catalog) : null;
    const aboveStock = resolveAboveStockChoice(options.aboveStock);
    if (preset) {
      profileId = preset.profileId;
      for (const note of preset.notes) route("profile", `  WARN: ${note}`);
    } else if (options.profileId) {
      profileId = options.profileId;
      retiredProfile = catalog.retiredSuccessor(profileId);
      if (retiredProfile) {
        route("profile", `  WARN: profile "${profileId}" (${retiredProfile.displayName}) has been retired; converted with "${retiredProfile.successorId}" instead.`);
        profileId = retiredProfile.successorId;
      }
    } else {
      const choice = await matchProfileDetailed(this.request.projectSettings, catalog, { nozzle: options.nozzle, ...(options.layerHeight !== undefined ? { layerHeight: options.layerHeight } : {}) });
      profileId = choice.profileId;
      profileMatch = choice.profileMatch;
      profileNotes = [...choice.notes];
      carrySourceLayerHeight = choice.carrySourceLayerHeight;
      matchedNozzle = choice.nozzle;
      for (const note of choice.topics) route(note.topic, `  WARN: ${note.text}`);
    }
    progress("loading-profile");
    const loaded = await catalogEngine(catalog).load(profileId);
    // A given profile or preset names its own nozzle size; a `nozzle` that says otherwise is a contradiction, not a choice.
    if (options.nozzle !== undefined && options.nozzle !== "match" && options.nozzle !== loaded.summary.nozzleDiameter) {
      const message = `"${loaded.summary.id}" is a ${loaded.summary.nozzleDiameter} mm nozzle profile, but the nozzle option says ${options.nozzle} mm.`;
      if (preset) throw new Any2orcaError("invalid_preset", `This preset was made for ${loaded.summary.nozzleDiameter} mm nozzles: ${message} Convert with that size, or without a nozzle option.`);
      throw new TypeError(`${message} Pass one or the other.`);
    }
    const nozzle: NozzleUsed = matchedNozzle ?? {
      choice: options.nozzle ?? loaded.summary.nozzleDiameter,
      size: loaded.summary.nozzleDiameter,
      sourceSizes: sourceNozzleSizes(this.request.projectSettings).sizes,
    };
    // The Snapmaker and Generic filament options write the chosen presets' own settings; every option compares each
    // filament with the preset Snapmaker Orca resets it to.
    const filamentPresets = (await catalogEngine(catalog).filamentPresets())?.[loaded.convertProfile.printer.id];
    progress("merging");
    if (preset) {
      const sourceNozzle = detectNozzleDiameter(this.request.projectSettings);
      if (sourceNozzle && sourceNozzle !== loaded.summary.nozzleDiameter) {
        route("nozzle", `  WARN: converted with your ${loaded.summary.nozzleDiameter} mm nozzle preset; the original project was set up for a ${sourceNozzle} mm nozzle.`);
      }
    }

    const highFlowHotends = normalizeHighFlowOption(options.highFlowHotends);
    const request: ConvertRequest = {
      ...this.request,
      projectSettings: policyB ? policyB.projectSettings : this.printedSettings(),
      ...(options.filamentComplianceMode ? { filamentComplianceMode: options.filamentComplianceMode } : {}),
      ...(highFlowHotends !== false ? { highFlowHotends } : {}),
      ...(options.hardenedNozzles === true ? { hardenedNozzles: true } : {}),
    };
    const convertProfile = filamentPresets ? { ...loaded.convertProfile, printer: { ...loaded.convertProfile.printer, filamentPresets } } : loaded.convertProfile;
    const pipeline = runConvertPipeline(convertProfile, request, catalog.index.slicer.application, {
      carrySourceLayerHeight,
      targetNozzleDiameter: loaded.summary.nozzleDiameter,
      ...(matchedNozzle ? { nozzle: { choice: matchedNozzle.choice, size: matchedNozzle.size, sourceSizes: matchedNozzle.sourceSizes } } : {}),
      ...(preset ? { presetChanges: preset.changes } : {}),
      ...(aboveStock.keep.size + aboveStock.stock.size > 0 ? { aboveStock } : {}),
      ...(options.printSettings === "file" ? { printSettings: "file" } : {}),
      ...(this.parsed.printSettingsUnmarked === true ? { printSettingsUnmarked: true } : {}),
    });
    const checked = ConvertResponseSchema.safeParse(
      viaJson({
        ...pipeline.response,
        ...(routeWarnings.length > 0 ? { warnings: [...routeWarnings, ...(pipeline.response.warnings ?? [])] } : {}),
        ...(profileMatch ? { profileMatch } : {}),
      }),
    );
    // Numbers that don't survive JSON (an object placed absurdly far away, say) end up here.
    if (!checked.success) {
      throw new Any2orcaError("invalid_project", `This project can't be converted: ${describeIssues(checked.error.issues)}.`);
    }
    const response: ConvertResponse = checked.data;

    // The slicer version the source file names, when it's one plain line; the stamp takes nothing else from the file.
    const rawSourceVersion = this.request.projectSettings.version;
    const sourceVersion = typeof rawSourceVersion === "string" && /^[\x20-\x7e]{1,64}$/.test(rawSourceVersion) ? rawSourceVersion : null;
    const stamp: OutputStamp | null =
      options.stamp === false
        ? null
        : {
            stamp: 1,
            generator: "any2orca",
            version: VERSION,
            profiles: { version: catalog.index.dataVersion, tracks: `${catalog.index.slicer.name} ${catalog.index.slicer.version}` },
            profileId,
            source: { format: this.parsed.source, ...(sourceVersion !== null ? { slicerVersion: sourceVersion } : {}) },
            options: {
              nozzle: { choice: nozzle.choice, size: nozzle.size },
              ...(options.layerHeight !== undefined ? { layerHeight: Number(options.layerHeight.toFixed(3)) } : {}),
              highFlowHotends,
              hardenedNozzles: options.hardenedNozzles === true,
              filamentComplianceMode: options.filamentComplianceMode ?? null,
              ...(preset ? { preset: { base: preset.profileId, keys: Object.keys(preset.changes).sort(), sha256: await presetFingerprint(preset.changes) } } : {}),
              ...(aboveStock.keep.size + aboveStock.stock.size > 0 ? { aboveStock: { keep: [...aboveStock.keep].sort(), stock: [...aboveStock.stock].sort() } } : {}),
              ...(options.printSettings === "file" ? { printSettings: "file" } : {}),
            },
          };

    // applyConvertResponse appends its own notes to the project's warning
    // list; give it a copy so converting twice doesn't repeat them.
    progress("writing");
    const applyWarnings: string[] = [];
    // One layer height for the whole project, when the user chose one: the profile's own, whatever the creator set.
    const flattened = options.layerHeight !== undefined ? flattenLayers(this.parsed.zipEntries) : null;
    if (options.layerHeight !== undefined) response.projectSettings.layer_height = `${Number(options.layerHeight.toFixed(3))}`;
    const sourceEntries = flattened?.entries ?? this.parsed.zipEntries;
    const output = applyConvertResponse({ ...this.parsed, request, zipEntries: sourceEntries, warnings: applyWarnings }, response, stamp ? { [STAMP_PATH]: encodeStamp(stamp) } : {});

    // One list of every note, by topic, each topic's headline first (explain/notes.ts): the profile's own note, then
    // the pipeline's lead note, then each filament's preset detail, which goes with whatever explains why it has one.
    const leadSlots = (topic: string) => new Set(pipeline.leadNotes.filter((n) => n.topic === topic).flatMap((n) => n.slots ?? []));
    const diameterSlots = leadSlots("filament-diameter");
    const nozzleSlots = leadSlots("nozzle");
    const presetTopic = (slot: number): ConvertNote["topic"] => (diameterSlots.has(slot) ? "filament-diameter" : nozzleSlots.has(slot) ? "nozzle" : "filament-presets");
    const presetNotes = filamentPresetNotes(response, presetTopic).map(
      (n): ConvertNote => ({ topic: n.slots.length > 0 ? presetTopic(n.slots[0]!) : "filament-presets", ...(n.slots.length > 0 ? { slots: n.slots } : {}), text: n.text }),
    );
    const from = (topic: ConvertNote["topic"], lines: readonly string[]) => lines.flatMap((line) => noteFrom(topic, line) ?? []);
    // Which filaments each plate uses, read by the converted project's settings: what the U1 prints. The printer's
    // nozzle list has one entry per toolhead.
    const plateFilaments = this.plateFilaments(response.projectSettings, sourceEntries);
    const nozzles = response.projectSettings.nozzle_diameter;
    const toolheads = Array.isArray(nozzles) && nozzles.length > 0 ? nozzles.length : 4;
    // First the release's own limit, where a plate runs into it: a filament can go missing from the print with no message.
    const sharedLayerNote = sharedLayerFilamentNote(plateFilaments, catalog.sharedLayerFilamentLimit, `${catalog.index.slicer.name} ${catalog.index.slicer.version}`);
    // A plate with more filaments than toolheads but no more at once: which share a toolhead, and where the pauses go
    // (none for a plate printed object by object, where the slicer applies no pauses).
    const outputLayerHeight = Number(response.projectSettings.layer_height);
    const swapPlans = plateFilaments.flatMap((p) => planFilamentSwaps(p, toolheads, outputLayerHeight > 0 ? outputLayerHeight : 0.2) ?? []);
    const plateNotes = [
      ...(sharedLayerNote ? [sharedLayerNote] : []),
      ...plateFilamentNotes(plateFilaments, filamentCountOf(this.request.projectSettings), toolheads, new Map(swapPlans.map((p) => [p.plate, p]))),
    ];
    const plateFilamentWarnings = plateNotes.filter((n) => n.warning).map((n) => `  WARN: ${n.text}`);
    // With a filament naming option on, the file is being made ready for Snapmaker Space: say what else its review rules look at.
    const spaceNotes = options.filamentComplianceMode ? spaceReviewNotes(plateFilaments, swapPlans) : [];
    const spaceWarnings = spaceNotes.map((n) => `  WARN: ${n.text}`);
    // The creator's layers against the range the nozzle's profiles use: Snapmaker Orca slices them as they are, with no warning.
    const layerLimits = layerLimitsOf(response.projectSettings);
    const layerNotes = layerLimits ? layerHeightNotes(plateFilaments, nozzle.size, layerLimits, new Map(this.request.objects.flatMap((o) => (o.name ? [[o.id, o.name] as const] : [])))) : [];
    const plateWarnings = new Set(pipeline.plateWarnings);
    const notes = sortNotes([
      ...routeNotes,
      ...pipeline.leadNotes,
      ...layerNotes.flatMap((text) => noteFrom("layers", text) ?? []),
      ...(flattened && options.layerHeight !== undefined ? [noteFrom("layers", flattenedNote(options.layerHeight, flattened.removed))].flatMap((n) => n ?? []) : []),
      ...presetNotes,
      ...spaceNotes.flatMap((n) => noteFrom("filament-presets", n.text, n.slots) ?? []),
      ...from("source", this.parsed.warnings),
      ...from("settings", (pipeline.response.warnings ?? []).filter((w) => !plateWarnings.has(w))),
      // What a plate's filaments mean for printing it is something to act on, so it has its own topic near the top;
      // the plain lines of what each plate uses stay with the plates.
      ...plateNotes.flatMap((n) => noteFrom(n.warning ? "plate-filaments" : "plates", n.text, n.slots) ?? []),
      ...from("plates", [...pipeline.plateWarnings, ...applyWarnings.filter((w) => w.includes("WARN"))]),
    ]);

    const inspection = this.inspect();
    const outputNames = Array.isArray(response.projectSettings.filament_settings_id) ? response.projectSettings.filament_settings_id : [];
    const filaments = inspection.filaments.map(
      (f): ReportFilament => ({
        slot: f.slot,
        color: f.color,
        type: f.type,
        sourceName: f.presetName,
        outputName: typeof outputNames[f.slot - 1] === "string" ? (outputNames[f.slot - 1] as string) : f.presetName,
      }),
    );
    return {
      output,
      report: {
        profile: loaded.summary,
        nozzle,
        ...(profileMatch ? { profileMatch } : {}),
        profileNotes,
        ...(retiredProfile ? { retiredProfile } : {}),
        // A filament set to a U1 preset because of its diameter comes first: the user has to load other filament.
        // Then what a plate's filaments mean for printing it, ahead of the notes about settings.
        warnings: cleanWarnings([...pipeline.leadWarnings, ...plateFilamentWarnings, ...this.parsed.warnings, ...(response.warnings ?? []), ...spaceWarnings, ...applyWarnings.filter((w) => w.includes("WARN"))]),
        notes,
        log: [...this.parsed.warnings, ...routeWarnings, ...pipeline.warnings, ...plateFilamentWarnings, ...spaceWarnings, ...applyWarnings].map((w) => w.trim()).filter(Boolean),
        ...(response.filamentComplianceFallback ? { filamentComplianceFallback: response.filamentComplianceFallback } : {}),
        ...(response.filamentComplianceBrandFallback ? { filamentComplianceBrandFallback: response.filamentComplianceBrandFallback } : {}),
        ...(response.filamentComplianceBrandSizes ? { filamentComplianceBrandSizes: response.filamentComplianceBrandSizes } : {}),
        ...(response.filamentComplianceUnchanged ? { filamentComplianceUnchanged: response.filamentComplianceUnchanged } : {}),
        ...(response.filamentPresets ? { filamentPresets: response.filamentPresets } : {}),
        shifts: response.shifts,
        ...(response.plateOrigins ? { plateOrigins: Object.fromEntries(Object.entries(response.plateOrigins).map(([plate, origin]) => [Number(plate), origin])) } : {}),
        plates: Math.max(1, this.request.plateCount ?? 0, ...inspection.plates),
        plateFilaments,
        ...(swapPlans.length > 0 ? { swapPlans } : {}),
        ...(layerLimits ? { layerLimits } : {}),
        objects: inspection.objects.length,
        filamentSlots: inspection.filaments.length,
        filaments,
        stamp,
        whatChanged: toWhatChanged(
          { id: loaded.summary.id, displayName: loaded.summary.displayName, chosenBy: preset ? "preset" : options.profileId ? "you" : "matched" },
          pipeline.changes,
          options.explain
            ? diffSettings({ label: "Original file", settings: this.request.projectSettings }, { label: "Converted file", settings: response.projectSettings })
            : undefined,
        ),
        ...(preset ? { preset: { base: preset.profileId, changes: preset.described, notes: preset.notes } } : {}),
      },
    };
  }
}

/** Opens a .3mf; see {@link Project}. */
export function openProject(bytes: Uint8Array, options: OpenOptions = {}): Project {
  return Project.open(bytes, options);
}

/** Reads a .3mf and describes it, without converting. */
export function inspect(bytes: Uint8Array, options: OpenOptions = {}): Inspection {
  return Project.open(bytes, options).inspect();
}

/** Reads and converts a .3mf in one step. `maxUnpackedBytes` applies to reading it. */
export function convert(bytes: Uint8Array, options: ConvertOptions & OpenOptions): Promise<ConvertResult> {
  const { maxUnpackedBytes, ...convertOptions } = options;
  return Project.open(bytes, { maxUnpackedBytes }).convert(convertOptions);
}

/**
 * A zip bundling several .3mf files (e.g. a "download all variants"
 * archive) returns each one; a plain .3mf, or anything else, returns null.
 */
export function unwrapBundle(bytes: Uint8Array, options: OpenOptions = {}): BundleEntry[] | null {
  return unwrapIfBundle(bytes, options.maxUnpackedBytes);
}

/**
 * The high-flow option as recorded in the request and the stamp: `false`
 * for none, or one entry per toolhead. `true` becomes all four. Rejects any
 * other shape instead of guessing, since a wrong hotend choice changes the
 * speeds a toolhead prints at.
 */
function normalizeHighFlowOption(value: boolean | readonly boolean[] | undefined): false | boolean[] {
  if (value === undefined || value === false) return false;
  if (value === true) return [true, true, true, true];
  const parsed = HighFlowHotendsSchema.safeParse(value);
  if (!parsed.success || typeof parsed.data === "boolean") {
    throw new TypeError("highFlowHotends must be true, false, or a list of exactly 4 booleans (one per toolhead, T1 first).");
  }
  return parsed.data.some(Boolean) ? [...parsed.data] : false;
}
