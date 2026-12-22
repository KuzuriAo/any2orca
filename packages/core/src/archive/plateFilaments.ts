// SPDX-License-Identifier: MIT
/**
 * Which filaments each plate of a project uses, how, and between which heights.
 *
 * It follows the slicer's own rule for the filaments a print uses (Snapmaker Orca's `Print::object_extruders` and
 * `support_material_extruders`, and the condition under which `ToolOrdering` applies layer tool changes): each part's
 * filament, or its object's when the part sets none; the filaments painted on it; a filament set for a range of
 * heights; the support and raft filaments where an object has supports; and a tool change at a layer, on a plate
 * that otherwise prints with one filament.
 *
 * The heights are read from the model, not from a slice, so "the most filaments at the same height" is an estimate:
 * a filament counts for the whole span between the lowest and the highest point it is used at.
 *
 * Everything read here comes from the file, which is untrusted: numbers are range-checked, lists are capped, and a
 * file that names more than the caps allow is read up to them.
 */
import { MODEL_SETTINGS_PATH, TOP_MODEL_PATH } from "./paths.js";
import { hasPaintAttribute, scanMeshPaint, type MeshPaint, type PaintRequest } from "./meshPaint.js";
import type { PartPlacement } from "./objectWorldBboxXY.js";
import { xmlBlocks, xmlTags } from "./xmlBlocks.js";
import { layerEndingAt, layerStartingAt, mergeLayerTops, MAX_PLATE_LAYERS, objectLayerTops, pauseLayerAt, profileApplies, readLayerProfiles, type LayerProfile } from "./plateLayers.js";

/** How a plate uses a filament, in the order `uses` lists them. */
export const FILAMENT_USES = ["object", "part", "paint", "height-range", "support", "layer-change"] as const;
/** The uses this release of the library reports. */
export type KnownFilamentUse = (typeof FILAMENT_USES)[number];
/**
 * One of {@link FILAMENT_USES}, or a use a later any2orca release added: "object" is an object's own filament,
 * "part" a filament set on one of its parts, "paint" a painted color, "height-range" a filament set for a range of
 * an object's height, "support" its supports or raft, "layer-change" a tool change at a layer.
 */
export type FilamentUse = KnownFilamentUse | (string & {});

/** One filament a plate uses. */
export interface PlateFilamentUse {
  /** The filament's slot, counting from 1 as slicers show them. */
  slot: number;
  /** Every way the plate uses it, in the order of {@link FILAMENT_USES}. */
  uses: FilamentUse[];
  /** The lowest height it is used at, in mm above the plate. */
  from: number;
  /** The highest height it is used at, in mm above the plate. */
  to: number;
  /**
   * The first layer it can print on, counting from 1 as Snapmaker Orca's layer slider does: the layer its lowest
   * point is in, so never later than the slice. Set only when the plate's layers can be worked out from the file,
   * which they can't for a plate with a raft, supports with their own layer heights, a range's layer height that
   * isn't a number, Snapmaker's mixed-filament layer modes, precise Z height, or printing object by object.
   */
  firstLayer?: number;
  /** The last layer it can print on, from 1: the layer its highest point is in, so never earlier than the slice. */
  lastLayer?: number;
  /**
   * The separate runs of layers it prints on, lowest first, for a filament that is done and comes back later on the
   * plate. Absent when it prints in one run (`firstLayer` to `lastLayer`) and when the layers aren't known.
   */
  spans?: FilamentSpan[];
}

/** A run of layers: one a filament prints on without a break, or one of equally thick layers. */
export interface FilamentSpan {
  from: number;
  to: number;
  firstLayer: number;
  lastLayer: number;
}

/** A pause a plate's print stops at, from the file's pauses and custom G-code at a layer. */
export interface PlatePause {
  /** The height the file stores it at, in mm above the plate. */
  height: number;
  /**
   * The layer Snapmaker Orca's layer slider shows it on, counting from 1: the first layer whose top is at or above
   * its height. Set only when the plate's layers can be worked out (see {@link PlateFilamentUse.firstLayer}).
   */
  layer?: number;
  /**
   * The layer the print stops before: the slicer writes the pause at the start of the layer nearest its height. The
   * same as `layer` for a pause set on a layer; one lower for one stored between two layers' tops nearer the lower.
   */
  stopsBefore?: number;
  /** "pause" for a pause, "custom" for custom G-code with a pause command in it. */
  kind: "pause" | "custom";
}

/** Something the file sets on a layer: a pause, a change to a filament, or other custom G-code. */
export interface LayerMark {
  kind: "pause" | "color-change" | "custom";
  /** The filament a color change brings in, from 1. */
  filament?: number;
}

/**
 * A mark Snapmaker Orca's layer slider doesn't show, because an earlier one in the file is on the same layer. The
 * slicer still applies it, but adding or deleting anything on the slider saves only the marks it shows.
 */
export interface HiddenMark {
  layer: number;
  shown: LayerMark;
  hidden: LayerMark;
}

/** The filaments one plate uses. */
export interface PlateFilaments {
  /** The plate's number, counting from 1. */
  plate: number;
  /** Each filament the plate uses, by slot. Empty for a plate with no objects. */
  filaments: PlateFilamentUse[];
  /**
   * The most filaments the plate needs at the same height: an estimate from the model's geometry, in which a
   * filament counts for the whole span between the lowest and highest point it is used at, or for each of its
   * separate runs where the plate's layers are known ({@link PlateFilamentUse.spans}).
   */
  mostAtOnce: number;
  /**
   * The most any one of the plate's objects needs at the same height, on a plate with two or more objects. Moving
   * objects to other plates can only help a plate with too many filaments when this is within the toolheads.
   */
  mostAtOnceInOneObject?: number;
  /** The plate's pauses, lowest first; absent when it has none, and when it prints object by object. */
  pauses?: PlatePause[];
  /**
   * The layers the file already sets something on (a color change, a pause, custom G-code), counting from 1, lowest
   * first. Snapmaker Orca's layer slider holds one mark per layer, so a pause can't be added on these. Absent when
   * there are none, when the plate's layers can't be worked out (see {@link PlateFilamentUse.firstLayer}), and when it
   * prints object by object.
   */
  markedLayers?: number[];
  /**
   * The marks the layer slider hides, lowest first; any edit on the slider deletes them. One that deleting doesn't
   * matter for isn't listed: a second pause on a layer, or a color change a later one on the layer replaces. Absent
   * when there are none.
   */
  hiddenMarks?: HiddenMark[];
  /**
   * The thinnest and thickest layer the plate's objects print, in mm, the first layer aside: from the layers
   * themselves where they can be worked out from the file (variable layer heights included), otherwise from the layer
   * heights the file sets (the process's, an object's, a height range's). Absent for a plate with no objects.
   */
  layerHeights?: {
    thinnest: number;
    thickest: number;
    /**
     * The objects whose layers vary by height (variable layer heights, as a layer height tool makes them), each with
     * its own thinnest and thickest layer, by the object's id. Set only where the plate's layers can be worked out;
     * at most 50.
     */
    variable?: Array<{ object: string; thinnest: number; thickest: number }>;
  };
  /**
   * The plate's layers from the bottom up, as runs of equally thick ones, so a layer's height can be worked out: layer
   * `n` of a run ends at `from + (to - from) * (n - firstLayer + 1) / (lastLayer - firstLayer + 1)`. Absent when the
   * layers can't be worked out (see {@link PlateFilamentUse.firstLayer}), and when there would be more than
   * 100 runs, as variable layer heights can make it.
   */
  layerRuns?: FilamentSpan[];
  /**
   * Set when the plate prints object by object (its own setting or the project's): the slicer then applies no
   * pauses at a layer, so the plate has no `pauses`, no layer numbers and no swap plan.
   */
  byObject?: true;
}

const utf8Decoder = new TextDecoder("utf-8");

const LAYER_RANGES_PATH = "Metadata/layer_config_ranges.xml";
const LAYER_PROFILES_PATH = "Metadata/layer_heights_profile.txt";
const CUSTOM_GCODE_PATH = "Metadata/custom_gcode_per_layer.xml";
/** Small settings files; a larger one isn't read. */
const MAX_AUX_BYTES = 16 * 1024 * 1024;
/** The most objects with variable layer heights a plate lists. */
const MAX_VARIABLE_OBJECTS = 50;
/** The most runs of equally thick layers a plate lists. */
const MAX_LAYER_RUNS = 100;
/** Far past any real project; bounds the lists a crafted file can make this read. */
const MAX_BLOCKS = 20_000;
const MAX_RANGES = 10_000;
/** Pieces height ranges cut a project's parts into; past it a part counts for its whole height, ranges included. */
const MAX_RANGE_CUTS = 100_000;
const MAX_TOOL_CHANGES = 10_000;
const MAX_PAUSES = 1_000;
/** A G-code line that stops a print for the user (Snapmaker's, Marlin's, Klipper's, Bambu's), its comment removed. */
const PAUSE_LINE = /^(?:M600|M601|M0|M1|M25|PAUSE)(?:\s|$)|^M400\s+U1(?:\s|$)/i;

/** Whether custom G-code, as the file stores it in an attribute, has a line that pauses the print. */
function hasPauseCommand(stored: string): boolean {
  const lines = stored.replace(/&#(?:10|13|x0?[aAdD]);|\r/g, "\n").split("\n", 200);
  return lines.some((line) => PAUSE_LINE.test(line.split(";", 1)[0]!.trim()));
}
/** Two heights closer than this are the same one, as in the slicer (libslic3r `EPSILON`). */
const SAME_HEIGHT = 1e-4;
/** A height in mm that a printer could have; anything else in the file isn't a height. */
const MAX_HEIGHT = 100_000;

/** The parts of a model that print with a filament: a negative part cuts, and a blocker or enforcer only steers supports. */
const PRINTING_SUBTYPES: ReadonlySet<string> = new Set(["normal_part", "modifier_part"]);

interface PartSettings {
  id: string;
  subtype: string;
  values: Map<string, string>;
}

interface ObjectSettings {
  values: Map<string, string>;
  parts: PartSettings[];
}

/** The `key="..." value="..."` pairs of the `<metadata>` tags in `text`. */
function metadataValues(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const { attrs } of xmlTags(text, "metadata")) {
    const key = /(?:^|\s)key="([^"]{1,80})"/.exec(attrs)?.[1];
    const value = /(?:^|\s)value="([^"]{0,200})"/.exec(attrs)?.[1];
    if (key !== undefined && value !== undefined && !values.has(key)) values.set(key, value);
  }
  return values;
}

/** Each wanted object's own settings and its parts', from `model_settings.config`. */
function readObjectSettings(modelSettings: string, wanted: ReadonlySet<string>): Map<string, ObjectSettings> {
  const byId = new Map<string, ObjectSettings>();
  let seen = 0;
  for (const { attrs, body } of xmlBlocks(modelSettings, "object")) {
    if (++seen > MAX_BLOCKS) break;
    const id = /(?:^|\s)id="(\d{1,9})"/.exec(attrs)?.[1];
    if (id === undefined || !wanted.has(id) || byId.has(id)) continue;
    const parts: PartSettings[] = [];
    // The object's own settings are the metadata outside its parts.
    const outside: string[] = [];
    let copiedTo = 0;
    for (const part of xmlBlocks(body, "part")) {
      if (parts.length >= MAX_BLOCKS) break;
      outside.push(body.slice(copiedTo, part.bodyStart));
      copiedTo = part.bodyEnd;
      const partId = /(?:^|\s)id="(\d{1,9})"/.exec(part.attrs)?.[1];
      if (partId === undefined) continue;
      parts.push({ id: partId, subtype: /(?:^|\s)subtype="([a-z_]{1,40})"/.exec(part.attrs)?.[1] ?? "normal_part", values: metadataValues(part.body) });
    }
    outside.push(body.slice(copiedTo));
    byId.set(id, { values: metadataValues(outside.join("")), parts });
  }
  return byId;
}

/**
 * The project's objects in the order the model builds them (its `<item>` list): the order the height ranges file
 * numbers them in, from 1, as the slicer does when it loads one.
 */
function buildOrder(topModel: string): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  for (const { attrs } of xmlTags(topModel, "item")) {
    const id = /(?:^|\s)objectid="(\d{1,9})"/.exec(attrs)?.[1];
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
    if (order.length >= MAX_BLOCKS) break;
  }
  return order;
}

/** A filament number from a setting: a whole number from 0 (none set) up; anything else is 0. */
function filamentNumber(value: unknown): number {
  const text = Array.isArray(value) ? value[0] : value;
  const n = typeof text === "number" ? text : typeof text === "string" && /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : 0;
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function isOn(value: unknown): boolean {
  const text = typeof value === "string" ? value.trim().toLowerCase() : value;
  return text === "1" || text === "true" || text === 1 || text === true;
}

function positiveNumber(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function height(value: string | undefined): number | null {
  // The slicer writes a height with all the digits a float has ("29.399999618530273").
  if (value === undefined || !/^-?\d{1,7}(\.\d{1,25})?(e-?\d{1,3})?$/i.test(value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= MAX_HEIGHT ? n : null;
}

/**
 * Filament ranges set for a span of an object's height, by the object's position in the project (from 1), and the
 * positions of the objects with a layer height set for a range (their layers are built another way).
 */
function readHeightRanges(xml: string, ownLayerHeights: Map<number, Array<{ from: number; to: number; layerHeight: number }>>): Map<number, Array<{ filament: number; from: number; to: number }>> {
  const ranges = new Map<number, Array<{ filament: number; from: number; to: number }>>();
  let count = 0;
  for (const object of xmlBlocks(xml, "object")) {
    const index = Number(/(?:^|\s)id="(\d{1,9})"/.exec(object.attrs)?.[1] ?? NaN);
    if (!Number.isInteger(index)) continue;
    for (const range of xmlBlocks(object.body, "range")) {
      if (++count > MAX_RANGES) return ranges;
      const from = height(/(?:^|\s)min_z="([^"]{1,40})"/.exec(range.attrs)?.[1]);
      const to = height(/(?:^|\s)max_z="([^"]{1,40})"/.exec(range.attrs)?.[1]);
      if (from === null || to === null || to < from) continue;
      for (const option of xmlBlocks(range.body, "option")) {
        if (/(?:^|\s)opt_key="layer_height"/.test(option.attrs)) {
          const layerHeight = height(option.body.trim());
          const known = ownLayerHeights.get(index);
          // A layer height that isn't one makes the object's layers unknown, which an empty list says.
          if (layerHeight === null || !(layerHeight > 0)) ownLayerHeights.set(index, []);
          else if (!known) ownLayerHeights.set(index, [{ from, to, layerHeight }]);
          else if (known.length > 0) known.push({ from, to, layerHeight });
        }
        if (!/(?:^|\s)opt_key="extruder"/.test(option.attrs)) continue;
        const filament = filamentNumber(option.body);
        if (filament > 0) ranges.set(index, [...(ranges.get(index) ?? []), { filament, from, to }]);
      }
    }
  }
  return ranges;
}

/**
 * Each plate's tool changes at a layer, lowest first, where the plate's changes are in the mode that applies them,
 * and each plate's pauses, which the slicer applies in every mode: a pause (type 1), and custom G-code (type 4)
 * whose text holds a pause command. A color change (type 0) writes nothing in Snapmaker Orca, so it is neither.
 */
function readCustomGcodes(xml: string): {
  toolChanges: Map<number, Array<{ filament: number; z: number }>>;
  pauses: Map<number, Array<{ z: number; kind: PlatePause["kind"] }>>;
  /** The height of every entry, whatever its kind. */
  marks: Map<number, Array<{ z: number; mark: LayerMark }>>;
} {
  const byPlate = new Map<number, Array<{ filament: number; z: number }>>();
  const pausesByPlate = new Map<number, Array<{ z: number; kind: PlatePause["kind"] }>>();
  const marksByPlate = new Map<number, Array<{ z: number; mark: LayerMark }>>();
  let pauseCount = 0;
  let markCount = 0;
  for (const plate of xmlBlocks(xml, "plate")) {
    const id = Number(/<plate_info\s[^>]*?id="(\d{1,6})"/.exec(plate.body)?.[1] ?? NaN);
    if (!Number.isInteger(id) || id < 1) continue;
    const marks = marksByPlate.get(id) ?? [];
    marksByPlate.set(id, marks);
    for (const { attrs } of xmlTags(plate.body, "layer")) {
      if (++markCount > MAX_TOOL_CHANGES) break;
      const z = height(/(?:^|\s)top_z="([^"]{1,40})"/.exec(attrs)?.[1]);
      if (z === null || z < 0) continue;
      const type = /(?:^|\s)type="([^"]{1,10})"/.exec(attrs)?.[1];
      const pausing = type === "1" || (type === "4" && hasPauseCommand(/(?:^|\s)extra="([^"]{0,4000})"/.exec(attrs)?.[1] ?? ""));
      marks.push({ z, mark: pausing ? { kind: "pause" } : type === "2" ? { kind: "color-change", filament: Number(/(?:^|\s)extruder="(\d{1,4})"/.exec(attrs)?.[1] ?? 1) } : { kind: "custom" } });
      if (type !== "1" && type !== "4") continue;
      if (type === "4" && !hasPauseCommand(/(?:^|\s)extra="([^"]{0,4000})"/.exec(attrs)?.[1] ?? "")) continue;
      if (++pauseCount > MAX_PAUSES) break;
      pausesByPlate.set(id, [...(pausesByPlate.get(id) ?? []), { z, kind: type === "1" ? "pause" : "custom" }]);
    }
  }
  for (const list of pausesByPlate.values()) list.sort((a, b) => a.z - b.z);
  return { toolChanges: readToolChanges(xml, byPlate), pauses: pausesByPlate, marks: marksByPlate };
}

/** Each plate's tool changes at a layer, lowest first, where the plate's changes are in the mode that applies them. */
function readToolChanges(xml: string, byPlate: Map<number, Array<{ filament: number; z: number }>>): Map<number, Array<{ filament: number; z: number }>> {
  let count = 0;
  for (const plate of xmlBlocks(xml, "plate")) {
    const id = Number(/<plate_info\s[^>]*?id="(\d{1,6})"/.exec(plate.body)?.[1] ?? NaN);
    if (!Number.isInteger(id) || id < 1) continue;
    // The slicer applies them only in this mode (a plate that prints with one filament on a printer with several).
    if (/<mode\s[^>]*?value="([^"]{1,40})"/.exec(plate.body)?.[1] !== "MultiAsSingle") continue;
    const changes: Array<{ filament: number; z: number }> = [];
    for (const { attrs } of xmlTags(plate.body, "layer")) {
      if (++count > MAX_TOOL_CHANGES) break;
      // Type 2 is a tool change; 0 is a color change by hand and 1 a pause, neither of which is a filament slot.
      if (/(?:^|\s)type="([^"]{1,10})"/.exec(attrs)?.[1] !== "2") continue;
      const z = height(/(?:^|\s)top_z="([^"]{1,40})"/.exec(attrs)?.[1]);
      const filament = filamentNumber(/(?:^|\s)extruder="([^"]{1,10})"/.exec(attrs)?.[1]);
      if (z !== null && z >= 0 && filament > 0) changes.push({ filament, z });
    }
    if (changes.length > 0) byPlate.set(id, changes.sort((a, b) => a.z - b.z));
  }
  return byPlate;
}

/** What {@link readPlateFilaments} reads a project from. */
export interface PlateFilamentsInput {
  zipEntries: Readonly<Record<string, Uint8Array>>;
  /** The settings to read by: the source project's for what the creator's file says, the converted project's for what the U1 prints. */
  projectSettings: Readonly<Record<string, unknown>>;
  /** The project's objects with the plate each is on. */
  objects: ReadonlyArray<{ id: string; plate?: number }>;
  /** Each object's parts as the model places them (the readers' vertex pass). */
  partPlacements?: ReadonlyMap<string, readonly PartPlacement[]>;
  /** How many plates the project has, empty ones included. */
  plateCount: number;
  /** The parts' paint, from {@link readPartPaint}: read once per project, since it scans the meshes. */
  paint: PartPaint;
}

/** Each painted part's paint, by its placement. */
export type PartPaint = ReadonlyMap<PartPlacement, MeshPaint>;

/** How many filaments a project's settings have. */
export function filamentCountOf(projectSettings: Readonly<Record<string, unknown>>): number {
  const colors = projectSettings.filament_colour;
  const names = projectSettings.filament_settings_id;
  return Math.max(1, Array.isArray(colors) ? colors.length : 0, Array.isArray(names) ? names.length : 0);
}

/**
 * The paint of every part whose model file has any: one pass over each such file. A painted filament number above
 * `filamentCount` counts as no paint, as the slicer treats it.
 */
export function readPartPaint(
  zipEntries: Readonly<Record<string, Uint8Array>>,
  objects: ReadonlyArray<{ id: string }>,
  partPlacements: ReadonlyMap<string, readonly PartPlacement[]> | undefined,
  filamentCount: number,
): PartPaint {
  const paintOf = new Map<PartPlacement, MeshPaint>();
  const requestsByFile = new Map<string, Map<string, PaintRequest[]>>();
  const paintedFile = new Map<string, boolean>();
  for (const object of objects) {
    for (const part of partPlacements?.get(object.id) ?? []) {
      const file = part.path ?? TOP_MODEL_PATH;
      const bytes = zipEntries[file];
      if (!bytes) continue;
      if (!paintedFile.has(file)) paintedFile.set(file, hasPaintAttribute(bytes));
      if (!paintedFile.get(file)) continue;
      const result: MeshPaint = { painted: new Map(), unpainted: false, triangles: 0 };
      paintOf.set(part, result);
      const { R, T } = part;
      // The z row of `v * R + T` (transform.ts).
      const request: PaintRequest = { zOf: (x, y, z) => R[0][2] * x + R[1][2] * y + R[2][2] * z + T[2], result };
      const byMesh = requestsByFile.get(file) ?? new Map<string, PaintRequest[]>();
      byMesh.set(part.id, [...(byMesh.get(part.id) ?? []), request]);
      requestsByFile.set(file, byMesh);
    }
  }
  for (const [file, byMesh] of requestsByFile) scanMeshPaint(zipEntries[file]!, byMesh, filamentCount);
  return paintOf;
}

interface Use {
  slot: number;
  use: KnownFilamentUse;
  from: number;
  to: number;
  /** The ends of a use that a height range sets, not the model: they move to the layer the slicer changes filaments at. */
  cut?: { from: boolean; to: boolean; layers: string };
}

/** What is left of `from` to `to` outside the ranges (lowest first), and which ends of each piece a range made. */
function outsideRanges(from: number, to: number, ranges: ReadonlyArray<{ from: number; to: number }>): Array<{ from: number; to: number; cut: { from: boolean; to: boolean } }> {
  const pieces: Array<{ from: number; to: number; cut: { from: boolean; to: boolean } }> = [];
  let start = from;
  let cut = false;
  for (const range of ranges) {
    if (range.to <= start || range.from >= to) continue;
    if (range.from > start) pieces.push({ from: start, to: range.from, cut: { from: cut, to: true } });
    start = range.to;
    cut = true;
  }
  if (start < to || !cut) pieces.push({ from: start, to, cut: { from: cut, to: false } });
  return pieces;
}

/** Where a filament set from the height `z` up starts: the slicer gives a layer the filament set at its middle. */
function rangeEdge(tops: readonly number[], z: number): number {
  const layer = layerEndingAt(tops, z);
  const top = tops[layer - 1]!;
  const bottom = tops[layer - 2] ?? 0;
  return z <= (bottom + top) / 2 + SAME_HEIGHT ? bottom : top;
}

/** One filament's runs of layers: ranges that touch or overlap are one. */
function separateSpans(tops: readonly number[], ranges: ReadonlyArray<{ from: number; to: number }>): FilamentSpan[] {
  const spans = ranges
    .map(({ from, to }): FilamentSpan => {
      const lastLayer = layerEndingAt(tops, to);
      return { from: round(from), to: round(to), firstLayer: Math.min(layerStartingAt(tops, from), lastLayer), lastLayer };
    })
    .sort((a, b) => a.firstLayer - b.firstLayer);
  const merged: FilamentSpan[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span.firstLayer <= last.lastLayer + 1) {
      last.lastLayer = Math.max(last.lastLayer, span.lastLayer);
      last.to = Math.max(last.to, span.to);
    } else merged.push(span);
  }
  return merged;
}

/**
 * The most ranges that share a layer, with layers `layerHeight` thick from the plate up. A range counts for every
 * layer it reaches into, so two that meet inside a layer share that layer, and two that meet exactly between layers
 * (one part on top of another) don't; a range with no thickness, a painted top face, say, counts for the layer under it.
 */
function mostAtOnce(ranges: ReadonlyArray<{ from: number; to: number }>, layerHeight: number): number {
  /** A height in layers, snapped to a whole number when it is one but for rounding. */
  const layers = (mm: number) => {
    const q = mm / layerHeight;
    return Math.abs(q - Math.round(q)) < 1e-6 ? Math.round(q) : q;
  };
  const events: Array<[number, number]> = [];
  for (const { from, to } of ranges) {
    let first = Math.floor(layers(from));
    const end = Math.max(1, Math.ceil(layers(to)));
    if (first >= end) first = end - 1;
    events.push([first, 1], [end, -1]);
  }
  // At the same layer an end comes before a start.
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0;
  let most = 0;
  for (const [, change] of events) {
    open += change;
    if (open > most) most = open;
  }
  return most;
}

/** The most filaments these uses need at the same height, counted in layers where the plate's are known. */
function mostAtOnceOf(uses: ReadonlyArray<{ slot: number; from: number; to: number }>, tops: readonly number[] | null, layerHeight: number): number {
  const bySlot = new Map<number, Array<{ from: number; to: number }>>();
  for (const { slot, from, to } of uses) {
    const ranges = bySlot.get(slot);
    if (ranges) ranges.push({ from, to });
    else bySlot.set(slot, [{ from, to }]);
  }
  if (tops) return mostAtOnce([...bySlot.values()].flatMap((ranges) => separateSpans(tops, ranges)).map((r) => ({ from: r.firstLayer - 1, to: r.lastLayer })), 1);
  return mostAtOnce([...bySlot.values()].map((ranges) => ranges.reduce((a, b) => ({ from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) }))), layerHeight);
}

const round = (mm: number) => Math.round(mm * 1000) / 1000;

/** Every plate's filaments; see the module comment for what counts and how the heights are read. */
export function readPlateFilaments(input: PlateFilamentsInput): PlateFilaments[] {
  const { zipEntries, projectSettings, objects, paint: paintOf } = input;
  const filamentCount = filamentCountOf(projectSettings);
  /** The slicer prints a filament number the project doesn't have with filament 1. */
  const existing = (filament: number) => (filament > filamentCount ? 1 : filament);
  const layerHeight = positiveNumber(projectSettings.layer_height) || 0.2;

  const modelSettingsBytes = zipEntries[MODEL_SETTINGS_PATH];
  const modelSettings = modelSettingsBytes ? utf8Decoder.decode(modelSettingsBytes) : "";
  const settingsById = readObjectSettings(modelSettings, new Set(objects.map((o) => o.id)));

  const rangesBytes = zipEntries[LAYER_RANGES_PATH];
  /** Objects, by position, with a layer height set for a range of heights: the ranges (empty for one that can't be read). */
  const rangeLayerHeights = new Map<number, Array<{ from: number; to: number; layerHeight: number }>>();
  const heightRanges = rangesBytes && rangesBytes.length <= MAX_AUX_BYTES ? readHeightRanges(utf8Decoder.decode(rangesBytes), rangeLayerHeights) : new Map<number, Array<{ filament: number; from: number; to: number }>>();
  const profileBytes = zipEntries[LAYER_PROFILES_PATH];
  const profileText = profileBytes && profileBytes.length <= MAX_AUX_BYTES ? utf8Decoder.decode(profileBytes) : "";
  // Read only for a project that numbers its objects by position: the main model file can be large.
  const needsOrder = heightRanges.size > 0 || rangeLayerHeights.size > 0 || (profileText !== "" && !/^layer_heights_profile_format_version=([2-9]|\d{2,4})\s*$/m.test(profileText.slice(0, 64)));
  const topModelBytes = needsOrder ? zipEntries[TOP_MODEL_PATH] : undefined;
  const order = topModelBytes ? buildOrder(utf8Decoder.decode(topModelBytes)) : [];
  const layerProfiles = profileText ? readLayerProfiles(profileText, order) : new Map<string, LayerProfile>();
  const customGcodeBytes = zipEntries[CUSTOM_GCODE_PATH];
  const customGcodes = customGcodeBytes && customGcodeBytes.length <= MAX_AUX_BYTES ? readCustomGcodes(utf8Decoder.decode(customGcodeBytes)) : null;
  const toolChanges = customGcodes?.toolChanges ?? new Map<number, Array<{ filament: number; z: number }>>();

  // What each plate's layers are built from, or why they can't be worked out.
  const firstLayer = positiveNumber(projectSettings.initial_layer_print_height) || layerHeight;
  const minLayer = Math.max(0, ...(Array.isArray(projectSettings.min_layer_height) ? projectSettings.min_layer_height : [projectSettings.min_layer_height]).map(positiveNumber));
  const printWide = (key: string) => projectSettings[key];
  // Settings that make the slicer build layers its own way, for the whole print.
  const projectByObject = typeof printWide("print_sequence") === "string" && (printWide("print_sequence") as string).trim().toLowerCase() === "by object";
  const byObjectPlates = plateSequences(modelSettings, projectByObject);
  const layersOwnWay =
    isOn(printWide("precise_z_height")) ||
    isOn(printWide("mixed_filament_gradient_mode")) ||
    isOn(printWide("dithering_local_z_mode")) ||
    positiveNumber(printWide("dithering_z_step_size")) > 0;
  /** The layer heights the file sets for a plate's objects, for a plate whose layers can't be worked out. */
  const declaredByPlate = new Map<number, number[]>();
  const layerInputsByPlate = new Map<number, Array<{ key: string; id: string; height: number; layerHeight: number; profile?: LayerProfile; ranges?: ReadonlyArray<{ from: number; to: number; layerHeight: number }> }> | null>();

  const usesByPlate = new Map<number, Use[]>();
  /** The same uses, one list per object. */
  const objectUsesByPlate = new Map<number, Use[][]>();
  const topByPlate = new Map<number, number>();
  let rangeCuts = MAX_RANGE_CUTS;
  /** The filaments a plate's objects print with, supports aside: what decides whether its tool changes apply. */
  const objectFilamentsByPlate = new Map<number, Set<number>>();

  for (const object of objects) {
    const plate = object.plate ?? 1;
    const uses = usesByPlate.get(plate) ?? [];
    usesByPlate.set(plate, uses);
    const own: Use[] = [];
    const perObject = objectUsesByPlate.get(plate) ?? [];
    perObject.push(own);
    objectUsesByPlate.set(plate, perObject);
    const objectFilaments = objectFilamentsByPlate.get(plate) ?? new Set<number>();
    objectFilamentsByPlate.set(plate, objectFilaments);
    /** Which of the plate's layer lists is this object's. */
    let layersKey = "";
    const add = (slot: number, use: KnownFilamentUse, from: number, to: number, cut?: { from: boolean; to: boolean }) => {
      // A height that isn't known (no mesh found) counts from the plate up to where the object is known to end.
      const low = Number.isFinite(from) ? Math.max(0, from) : 0;
      const high = Number.isFinite(to) ? Math.max(low, to) : low;
      const used: Use = { slot, use, from: low, to: high, ...(cut ? { cut: { ...cut, layers: layersKey } } : {}) };
      uses.push(used);
      own.push(used);
      if (use !== "support") objectFilaments.add(slot);
    };

    const settings = settingsById.get(object.id);
    const placements = input.partPlacements?.get(object.id) ?? [];
    const objectFilament = filamentNumber(settings?.values.get("extruder"));
    let objectTop = 0;
    for (const p of placements) if (Number.isFinite(p.zMax) && p.zMax > objectTop) objectTop = p.zMax;

    const setting = (key: string): unknown => settings?.values.get(key) ?? projectSettings[key];

    // The object's layers: from its own layer height or variable layer heights, unless the slicer builds them another way.
    const position = order.indexOf(object.id) + 1;
    {
      const declared = declaredByPlate.get(plate) ?? [];
      declared.push(positiveNumber(setting("layer_height")) || layerHeight);
      if (position > 0) for (const r of rangeLayerHeights.get(position) ?? []) declared.push(r.layerHeight);
      declaredByPlate.set(plate, declared);
    }
    if (byObjectPlates.has(plate)) layerInputsByPlate.set(plate, null);
    if (layerInputsByPlate.get(plate) !== null) {
      // The object's height is its model parts' top; a modifier, negative part or support blocker doesn't raise it.
      const subtypes = new Map((settings?.parts ?? []).map((q) => [q.id, q.subtype]));
      let objectHeight = 0;
      for (const p of placements) {
        const subtype = subtypes.get(p.id) ?? "normal_part";
        if (subtype === "normal_part" && Number.isFinite(p.zMax) && p.zMax > objectHeight) objectHeight = p.zMax;
      }
      const ownLayers =
        layersOwnWay ||
        positiveNumber(setting("raft_layers")) > 0 ||
        ((isOn(setting("enable_support")) || positiveNumber(setting("enforce_support_layers")) > 0) && isOn(setting("independent_support_layer_height"))) ||
        (position > 0 && rangeLayerHeights.get(position)?.length === 0) ||
        !(objectHeight > 0);
      if (ownLayers) {
        layerInputsByPlate.set(plate, null);
      } else {
        const objectLayerHeight = positiveNumber(setting("layer_height")) || layerHeight;
        const profile = layerProfiles.get(object.id);
        const ranges = position > 0 ? rangeLayerHeights.get(position) : undefined;
        const list = layerInputsByPlate.get(plate) ?? [];
        layersKey = `${objectHeight}|${objectLayerHeight}|${profile || ranges ? object.id : ""}`;
        list.push({
          key: layersKey,
          id: object.id,
          height: objectHeight,
          layerHeight: objectLayerHeight,
          ...(profile ? { profile } : {}),
          ...(ranges ? { ranges } : {}),
        });
        layerInputsByPlate.set(plate, list);
      }
    }

    // Paint reaches all the way into a part unless a depth is set; with one, the inside prints with the part's own filament.
    const paintDepthSet = positiveNumber(setting("mmu_segmented_region_max_width")) > 0;

    // Parts: the settings file's list, or, for a part it doesn't name, the model's own.
    const partSettings = new Map((settings?.parts ?? []).map((p) => [p.id, p]));
    const placementById = new Map<string, PartPlacement>();
    for (const p of placements) if (!placementById.has(p.id)) placementById.set(p.id, p);
    // A filament set for a range of the object's height prints there instead of its parts' own, but not a modifier's own.
    const ranges = (position > 0 ? (heightRanges.get(position) ?? []) : []).filter((range) => !(objectTop > 0) || range.from < objectTop).sort((a, b) => a.from - b.from);
    const partIds = settings && settings.parts.length > 0 ? settings.parts.map((p) => p.id) : placements.map((p) => p.id);
    if (partIds.length === 0) add(existing(objectFilament || 1), "object", 0, 0);
    for (const partId of partIds) {
      const part = partSettings.get(partId);
      if (part && !PRINTING_SUBTYPES.has(part.subtype)) continue;
      const placement = placementById.get(partId) ?? (placements.length === 1 && partIds.length === 1 ? placements[0] : undefined);
      const from = placement ? placement.zMin : NaN;
      const to = placement ? placement.zMax : objectTop;
      const own = filamentNumber(part?.values.get("extruder"));
      const paint = placement ? paintOf.get(placement) : undefined;
      const found = paint !== undefined && paint.triangles > 0;
      // A part painted all over prints none of its own filament.
      if (!found || paint.unpainted || paintDepthSet) {
        const filament = existing(own || objectFilament || 1);
        const use = own > 0 ? "part" : "object";
        if (ranges.length === 0 || ranges.length >= rangeCuts || Number.isNaN(from) || (own > 0 && part?.subtype === "modifier_part")) add(filament, use, from, to);
        else {
          rangeCuts -= ranges.length + 1;
          for (const piece of outsideRanges(from, to, ranges)) add(filament, use, piece.from, piece.to, piece.cut);
          // The slicer still counts it as one the object uses.
          objectFilaments.add(filament);
        }
      }
      if (found && part?.subtype !== "modifier_part") {
        for (const [filament, [zMin, zMax]] of paint.painted) add(filament, "paint", Number.isNaN(zMin) ? from : zMin, Number.isNaN(zMax) ? to : zMax);
      }
    }
    if (objectTop > (topByPlate.get(plate) ?? 0)) topByPlate.set(plate, objectTop);

    // A filament set for a range of the object's height: the ranges file numbers objects in the order the model builds them.
    for (const range of ranges) {
      const ends = objectTop > 0 && range.to >= objectTop;
      add(existing(range.filament), "height-range", range.from, ends ? objectTop : range.to, { from: true, to: !ends });
    }

    // Supports and raft, where the object has them; filament 0 is "whichever is printing", which adds none.
    if (isOn(setting("enable_support")) || positiveNumber(setting("enforce_support_layers")) > 0 || positiveNumber(setting("raft_layers")) > 0) {
      for (const key of ["support_filament", "support_interface_filament"]) {
        const filament = filamentNumber(setting(key));
        if (filament > 0) add(existing(filament), "support", 0, objectTop);
      }
    }
  }

  const layersByPlate = new Map([...layerInputsByPlate].map(([plate, inputs]) => [plate, plateLayerTops(inputs, firstLayer, minLayer)]));

  // A filament set for a range of heights starts and ends between two of its object's layers.
  for (const [plate, uses] of usesByPlate) {
    const objectLayers = layersByPlate.get(plate)?.byObject;
    if (!objectLayers) continue;
    const unprinted = new Set<Use>();
    for (const use of uses) {
      const tops = use.cut && objectLayers.get(use.cut.layers);
      if (!tops) continue;
      if (use.cut!.from) use.from = rangeEdge(tops, use.from);
      if (use.cut!.to) use.to = rangeEdge(tops, use.to);
      // One with no layer's middle in it prints nothing, nor does what is left above the last layer.
      if (use.from > Math.min(use.to, tops[tops.length - 1]!) - SAME_HEIGHT) unprinted.add(use);
    }
    const prints = (use: Use) => !unprinted.has(use);
    usesByPlate.set(plate, uses.filter(prints));
    objectUsesByPlate.set(plate, (objectUsesByPlate.get(plate) ?? []).map((own) => own.filter(prints)));
  }

  // Tool changes at a layer, on a plate whose objects print with one filament of a project that has several.
  for (const [plate, stored] of toolChanges) {
    const uses = usesByPlate.get(plate);
    const objectFilaments = objectFilamentsByPlate.get(plate);
    if (!uses || !objectFilaments || objectFilaments.size !== 1 || filamentCount < 2) continue;
    const top = topByPlate.get(plate) ?? 0;
    const tops = layersByPlate.get(plate)?.tops;
    /** Where a change at `z` takes effect: under the layer that ends at `z` or, for a height between two layers, the next one up. */
    const startOf = (z: number) => (tops ? (tops[layerEndingAt(tops, z) - 2] ?? 0) : z <= firstLayer ? 0 : Math.max(0, z - layerHeight));
    const changes = stored
      // A change above the last layer never happens.
      .filter(({ z }) => !tops || z <= tops[tops.length - 1]! + SAME_HEIGHT)
      .map(({ filament, z }) => ({ filament, z, from: startOf(z) }))
      // Of several on one layer, the slicer prints the last.
      .filter(({ from }, i, all) => !all[i + 1] || all[i + 1]!.from > from + SAME_HEIGHT);
    if (changes.length === 0) continue;
    // The plate's own filament prints up to the first change; none of it when that is on the first layer.
    const end = changes[0]!.from;
    const printed = uses.filter((use) => use.use === "support" || use.from < end - SAME_HEIGHT);
    for (const use of printed) if (use.use !== "support") use.to = Math.min(use.to, end);
    changes.forEach(({ filament, z, from }, i) => {
      printed.push({ slot: existing(filament), use: "layer-change", from, to: changes[i + 1]?.from ?? Math.max(top, z) });
    });
    usesByPlate.set(plate, printed);
  }

  const plateCount = Math.min(MAX_BLOCKS, Math.max(1, input.plateCount, ...usesByPlate.keys()));
  const plates: PlateFilaments[] = [];
  for (let plate = 1; plate <= plateCount; plate++) {
    const bySlot = new Map<number, { uses: Set<KnownFilamentUse>; from: number; to: number; ranges: Array<{ from: number; to: number }> }>();
    for (const use of usesByPlate.get(plate) ?? []) {
      const known = bySlot.get(use.slot);
      if (known) {
        known.uses.add(use.use);
        known.from = Math.min(known.from, use.from);
        known.to = Math.max(known.to, use.to);
        known.ranges.push({ from: use.from, to: use.to });
      } else {
        bySlot.set(use.slot, { uses: new Set([use.use]), from: use.from, to: use.to, ranges: [{ from: use.from, to: use.to }] });
      }
    }
    const built = layersByPlate.get(plate) ?? null;
    const tops = built?.tops ?? null;
    const filaments = [...bySlot.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([slot, { uses, from, to, ranges }]): PlateFilamentUse => {
        const use: PlateFilamentUse = { slot, uses: FILAMENT_USES.filter((u) => uses.has(u)), from: round(from), to: round(to) };
        if (tops) {
          const last = layerEndingAt(tops, to);
          // A use with no thickness on a layer boundary (a painted top face) prints on the layer under it.
          use.firstLayer = Math.min(layerStartingAt(tops, from), last);
          use.lastLayer = last;
          const spans = separateSpans(tops, ranges);
          if (spans.length > 1) use.spans = spans;
        }
        return use;
      });
    const runs = tops ? filaments.flatMap((f) => f.spans ?? [{ firstLayer: f.firstLayer!, lastLayer: f.lastLayer! }]) : [];
    const most = tops ? mostAtOnce(runs.map((r) => ({ from: r.firstLayer - 1, to: r.lastLayer })), 1) : mostAtOnce(filaments, layerHeight);
    const entry: PlateFilaments = { plate, filaments, mostAtOnce: most };
    const perObject = (objectUsesByPlate.get(plate) ?? []).filter((own) => own.length > 0);
    if (perObject.length > 1) entry.mostAtOnceInOneObject = Math.max(...perObject.map((own) => mostAtOnceOf(own, tops, layerHeight)));
    const declared = declaredByPlate.get(plate) ?? [];
    const span = built ?? (declared.length > 0 ? { thinnest: Math.min(...declared), thickest: Math.max(...declared) } : null);
    if (span && filaments.length > 0) {
      entry.layerHeights = { thinnest: round(span.thinnest), thickest: round(span.thickest) };
      if (built && built.variable.length > 0) entry.layerHeights.variable = built.variable;
      const layers = tops && layerRuns(tops);
      if (layers) entry.layerRuns = layers;
    }
    if (byObjectPlates.has(plate)) {
      entry.byObject = true;
      plates.push(entry);
      continue;
    }
    const pauses = (customGcodes?.pauses.get(plate) ?? []).map((p): PlatePause => {
      const stopsBefore = tops ? pauseLayerAt(tops, p.z) : null;
      return { height: round(p.z), ...(tops && stopsBefore !== null ? { layer: Math.max(stopsBefore, layerEndingAt(tops, p.z)), stopsBefore } : {}), kind: p.kind };
    });
    // A pause the slicer drops (below the first layer's middle) isn't one.
    const kept = tops ? pauses.filter((p) => p.stopsBefore !== undefined) : pauses;
    if (kept.length > 0) entry.pauses = kept;
    // The slider's layer for a mark is the one it ends in; it drops a mark above the last layer.
    const marked = tops ? (customGcodes?.marks.get(plate) ?? []).filter(({ z }) => z <= tops[tops.length - 1]! + SAME_HEIGHT).map(({ z, mark }) => ({ layer: layerEndingAt(tops, z), mark })) : [];
    const shown = new Map<number, LayerMark>();
    const hidden = new Map<string, HiddenMark>();
    for (const { layer, mark } of marked) {
      const first = shown.get(layer);
      // One of each kind per layer: the print makes a layer's last color change, and stops once for its pauses.
      const key = `${layer} ${mark.kind}`;
      if (!first) shown.set(layer, mark);
      else if (JSON.stringify(first) !== JSON.stringify(mark)) hidden.set(key, { layer, shown: first, hidden: mark });
      else hidden.delete(key);
    }
    const hiddenMarks = [...hidden.values()];
    if (shown.size > 0) entry.markedLayers = [...shown.keys()].sort((a, b) => a - b);
    if (hiddenMarks.length > 0) entry.hiddenMarks = hiddenMarks.sort((a, b) => a.layer - b.layer);
    plates.push(entry);
  }
  return plates;
}

/** The layers as runs of equally thick ones; null when there are too many to list. */
function layerRuns(tops: readonly number[]): FilamentSpan[] | null {
  const runs: FilamentSpan[] = [];
  let thickness = NaN;
  for (let i = 0; i < tops.length; i++) {
    const from = tops[i - 1] ?? 0;
    const to = tops[i]!;
    if (Math.abs(to - from - thickness) < 1e-5) Object.assign(runs[runs.length - 1]!, { to: round(to), lastLayer: i + 1 });
    else {
      if (runs.length === MAX_LAYER_RUNS) return null;
      thickness = to - from;
      runs.push({ from: round(from), to: round(to), firstLayer: i + 1, lastLayer: i + 1 });
    }
  }
  return runs;
}

/** A plate's layer tops from its objects' layer inputs, identical objects built once; null when they can't be worked out. */
function plateLayerTops(
  inputs: ReadonlyArray<{ key: string; id: string; height: number; layerHeight: number; profile?: LayerProfile; ranges?: ReadonlyArray<{ from: number; to: number; layerHeight: number }> }> | null | undefined,
  firstLayer: number,
  minLayer: number,
): { tops: number[]; byObject: ReadonlyMap<string, readonly number[]>; thinnest: number; thickest: number; variable: Array<{ object: string; thinnest: number; thickest: number }> } | null {
  if (!inputs || inputs.length === 0) return null;
  const variable: Array<{ object: string; thinnest: number; thickest: number }> = [];
  const lists = new Map<string, number[]>();
  let total = 0;
  let thinnest = Infinity;
  let thickest = 0;
  for (const input of inputs) {
    if (lists.has(input.key)) continue;
    const tops = objectLayerTops({ height: input.height, firstLayer, layerHeight: input.layerHeight, minLayer, ...(input.profile ? { profile: input.profile } : {}), ...(input.ranges ? { ranges: input.ranges } : {}) });
    if (!tops) return null;
    total += tops.length;
    if (total > MAX_PLATE_LAYERS) return null;
    lists.set(input.key, tops);
    // Each object's own layers, the first aside: merging objects' layers would show slivers no object prints.
    let thin = Infinity;
    let thick = 0;
    for (let i = 1; i < tops.length; i++) {
      const layer = tops[i]! - tops[i - 1]!;
      if (layer < thin) thin = layer;
      if (layer > thick) thick = layer;
    }
    if (thin <= thick) {
      thinnest = Math.min(thinnest, thin);
      thickest = Math.max(thickest, thick);
      if (variable.length < MAX_VARIABLE_OBJECTS && profileApplies(input.profile, input.height)) variable.push({ object: input.id, thinnest: round(thin), thickest: round(thick) });
    }
  }
  const tops = mergeLayerTops([...lists.values()]);
  return { tops, byObject: lists, ...(thinnest <= thickest ? { thinnest, thickest } : { thinnest: firstLayer, thickest: firstLayer }), variable };
}

/**
 * The plates that print object by object: each plate's own `print_sequence` in the settings file when it sets one
 * ("by object" or "by layer"), the project's otherwise. Plates are numbered by their `plater_id`.
 */
export function plateSequences(modelSettings: string, projectByObject: boolean): { has(plate: number): boolean } {
  const own = new Map<number, boolean>();
  let seen = 0;
  for (const { body } of xmlBlocks(modelSettings, "plate")) {
    if (++seen > MAX_BLOCKS) break;
    const values = metadataValues(body.replace(/<model_instance>[\s\S]*?<\/model_instance>/g, ""));
    const id = Number(values.get("plater_id"));
    const sequence = values.get("print_sequence")?.trim().toLowerCase();
    if (Number.isInteger(id) && id > 0 && (sequence === "by object" || sequence === "by layer")) own.set(id, sequence === "by object");
  }
  return { has: (plate) => own.get(plate) ?? projectByObject };
}
