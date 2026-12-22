// SPDX-License-Identifier: MIT
// Which filaments each plate uses: read from the shared scene's seven-plate save (test-fixtures/sources/README.md,
// "The prime tower plates") and from copies of it with one thing changed. Snapmaker Orca 2.4.1's slices of the
// converted fixture use the same filaments on every plate that slices, and the same number at one height.
import { plateFilamentNotes } from "./explain/plateNotes.js";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { PartPlacement } from "./archive/objectWorldBboxXY.js";
import { readPlateFilaments } from "./archive/plateFilaments.js";
import { convert, FILAMENT_USES, inspect, type PlateFilaments } from "./index.js";
import type { ProfileSource } from "./profiles.js";
import { readFixture, testProfileSource, testReleaseOptions } from "./test-helpers.js";

const FIXTURE = "sources/bambu-studio-2.9.1.70-polymaker-prime-tower.3mf";
const MODEL_SETTINGS = "Metadata/model_settings.config";
const PROJECT_SETTINGS = "Metadata/project_settings.config";
const enc = new TextEncoder();

/** The fixture with some entries edited (or added, when the fixture has none of that name). */
function edited(edits: Record<string, (text: string) => string>, file = FIXTURE): Uint8Array {
  const entries = unzipSync(readFixture(file));
  for (const [name, edit] of Object.entries(edits)) {
    const before = entries[name] ? strFromU8(entries[name]) : "";
    const after = edit(before);
    if (after === before) throw new Error(`the edit of ${name} changed nothing`);
    entries[name] = enc.encode(after);
  }
  return zipSync(entries);
}

/** Sets one project setting. */
const setting = (key: string, value: string) => (text: string) => JSON.stringify({ ...(JSON.parse(text) as Record<string, unknown>), [key]: value });

/** Each plate as "slot:uses" entries, for comparing at a glance. */
function summary(plates: readonly PlateFilaments[] | undefined): Record<number, string[]> {
  return Object.fromEntries((plates ?? []).map((p) => [p.plate, p.filaments.map((f) => `${f.slot}:${f.uses.join("+")}`)]));
}

const plate = (plates: readonly PlateFilaments[] | undefined, number: number) => plates!.find((p) => p.plate === number)!;

describe("the filaments each plate uses", () => {
  it("reads every plate of the scene: its objects' filaments, and the one painted on a face of plate 3's cube", () => {
    const { plateFilaments } = inspect(readFixture(FIXTURE));
    expect(summary(plateFilaments)).toEqual({
      1: ["1:object", "2:object", "3:object"],
      2: ["4:object"],
      3: ["1:object", "2:object", "3:paint"],
      4: ["1:object", "2:object"],
      5: ["1:object", "2:object"],
      6: ["1:object", "2:object", "3:object", "5:object", "6:object"],
      7: ["1:object", "2:object"],
    });
    expect(plateFilaments!.map((p) => p.mostAtOnce)).toEqual([3, 1, 3, 2, 2, 5, 2]);
    // The cube and cylinder are 25.6 mm tall; plate 1's disc, scaled to three times its size, 0.9 mm. Plate 1 prints
    // object by object (its own setting), so it has no layer numbers; plate 4 prints layer by layer, 128 of them.
    expect(plate(plateFilaments, 1).filaments).toEqual([
      { slot: 1, uses: ["object"], from: 0, to: 25.6 },
      { slot: 2, uses: ["object"], from: 0, to: 25.6 },
      { slot: 3, uses: ["object"], from: 0, to: 0.9 },
    ]);
    expect(plate(plateFilaments, 1).byObject).toBe(true);
    expect(plate(plateFilaments, 4).filaments.map((f) => [f.firstLayer, f.lastLayer])).toEqual([
      [1, 128],
      [1, 128],
    ]);
    expect(plateFilaments!.filter((p) => p.byObject).map((p) => p.plate)).toEqual([1]);
    // The painted face is a side of the cube, so the paint runs its whole height.
    expect(plate(plateFilaments, 3).filaments[2]).toEqual({ slot: 3, uses: ["paint"], from: 0, to: 25.6, firstLayer: 1, lastLayer: 128 });
  });

  it("lists an empty plate with no filaments", () => {
    const bytes = edited({ [MODEL_SETTINGS]: (t) => t.replace("</plate>", "</plate>\n  <plate>\n    <metadata key=\"plater_id\" value=\"99\"/>\n  </plate>") });
    const { plateFilaments, plateCount } = inspect(bytes);
    expect(plateCount).toBe(8);
    expect(plateFilaments).toHaveLength(8);
    expect(plateFilaments!.filter((p) => p.filaments.length === 0).map((p) => p.mostAtOnce)).toEqual([0]);
  });

  it("names the uses it knows in a fixed order", () => {
    expect(FILAMENT_USES).toEqual(["object", "part", "paint", "height-range", "support", "layer-change"]);
  });
});

describe("a part's filament", () => {
  /** Plate 1's cube is object 2, with one part, 1, on the object's filament 1. */
  const cubePart = (replacement: string) => (text: string) => text.replace('<part id="1" subtype="normal_part" uuid="9a2abeb2-8c1a-43c8-a887-64eba32337dd">', replacement);

  it("replaces the object's when the part sets its own", () => {
    const bytes = edited({ [MODEL_SETTINGS]: cubePart('<part id="1" subtype="normal_part">\n      <metadata key="extruder" value="5"/>') });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["2:object", "3:object", "5:part"]);
  });

  it("is the object's when the part says 0", () => {
    const bytes = edited({ [MODEL_SETTINGS]: cubePart('<part id="1" subtype="normal_part">\n      <metadata key="extruder" value="0"/>') });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["1:object", "2:object", "3:object"]);
  });

  it.each(["negative_part", "support_blocker", "support_enforcer"])("doesn't count for a %s, which prints nothing", (subtype) => {
    const bytes = edited({ [MODEL_SETTINGS]: cubePart(`<part id="1" subtype="${subtype}">\n      <metadata key="extruder" value="5"/>`) });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["2:object", "3:object"]);
  });

  it("counts for a modifier", () => {
    const bytes = edited({ [MODEL_SETTINGS]: cubePart('<part id="1" subtype="modifier_part">\n      <metadata key="extruder" value="6"/>') });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["2:object", "3:object", "6:part"]);
  });

  it("prints with filament 1 when it names a filament the project doesn't have, as the slicer does", () => {
    const bytes = edited({ [MODEL_SETTINGS]: (t) => t.replace('<metadata key="name" value="Cylinder"/>\n    <metadata key="extruder" value="2"/>', '<metadata key="name" value="Cylinder"/>\n    <metadata key="extruder" value="99"/>') });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["1:object", "3:object"]);
  });
});

describe("paint", () => {
  /** Plate 3's cube is mesh 11 in object_6.model: 12 triangles, two painted with filament 3. */
  const paintAll = (code: string) => (text: string) => text.replace(/ paint_color="[^"]*"/g, "").replace(/(<triangle [^/]*)\/>/g, `$1 paint_color="${code}"/>`);

  it("on every triangle of a part leaves none of the part's own filament", () => {
    const bytes = edited({ "3D/Objects/object_6.model": paintAll("0C") });
    expect(summary(inspect(bytes).plateFilaments)[3]).toEqual(["2:object", "3:paint"]);
  });

  it("on every triangle still leaves the part's own filament inside when the project sets a paint depth", () => {
    const bytes = edited({ "3D/Objects/object_6.model": paintAll("0C"), [PROJECT_SETTINGS]: setting("mmu_segmented_region_max_width", "2") });
    expect(summary(inspect(bytes).plateFilaments)[3]).toEqual(["1:object", "2:object", "3:paint"]);
  });

  it("with a filament past 16 reads its number from the extra digits", () => {
    const bytes = edited({
      "3D/Objects/object_6.model": (t) => t.replaceAll('paint_color="0C"', 'paint_color="EC"'),
      [PROJECT_SETTINGS]: (t) => {
        const settings = JSON.parse(t) as Record<string, unknown>;
        return JSON.stringify({ ...settings, filament_colour: Array.from({ length: 17 }, () => "#112233"), filament_settings_id: Array.from({ length: 17 }, () => "Generic PLA @U1 0.4 nozzle") });
      },
    });
    expect(summary(inspect(bytes).plateFilaments)[3]).toEqual(["1:object", "2:object", "17:paint"]);
  });

  it("with a filament the project doesn't have is no paint", () => {
    const bytes = edited({ "3D/Objects/object_6.model": (t) => t.replaceAll('paint_color="0C"', 'paint_color="EC"') });
    expect(summary(inspect(bytes).plateFilaments)[3]).toEqual(["1:object", "2:object"]);
  });

  it("only on the top face shares the top layer with the part's own filament", () => {
    // The cube's top is at z 25.6; its mesh's vertices at local z 12.8 are the top ones.
    const top = (text: string) => {
      const zs = [...text.matchAll(/<vertex x="[^"]+" y="[^"]+" z="([^"]+)"/g)].map((m) => Number(m[1]));
      let painted = 0;
      const out = text.replace(/ paint_color="[^"]*"/g, "").replace(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g, (tag, a: string, b: string, c: string) => {
        if (![a, b, c].every((v) => zs[Number(v)]! > 12)) return tag;
        painted++;
        return `<triangle v1="${a}" v2="${b}" v3="${c}" paint_color="1C"/>`;
      });
      expect(painted).toBe(2);
      return out;
    };
    const cube = plate(inspect(edited({ "3D/Objects/object_6.model": top })).plateFilaments, 3);
    expect(cube.filaments.find((f) => f.slot === 4)).toEqual({ slot: 4, uses: ["paint"], from: 25.6, to: 25.6, firstLayer: 128, lastLayer: 128 });
    expect(cube.mostAtOnce).toBe(3);
  });
});

describe("supports", () => {
  it("add their filament on every plate when the project has supports on", () => {
    const bytes = edited({ [PROJECT_SETTINGS]: (t) => setting("support_filament", "4")(setting("enable_support", "1")(t)) });
    const plates = inspect(bytes).plateFilaments;
    expect(summary(plates)[4]).toEqual(["1:object", "2:object", "4:support"]);
    // On plate 2 filament 4 is the objects' own as well.
    expect(summary(plates)[2]).toEqual(["4:object+support"]);
    expect(plate(plates, 4).filaments[2]).toMatchObject({ from: 0, to: 25.6 });
  });

  it("add nothing when the support filament is 0, the filament that is printing", () => {
    const bytes = edited({ [PROJECT_SETTINGS]: setting("enable_support", "1") });
    expect(summary(inspect(bytes).plateFilaments)).toEqual(summary(inspect(readFixture(FIXTURE)).plateFilaments));
  });

  it("add nothing while supports are off, whatever filament is set for them", () => {
    const bytes = edited({ [PROJECT_SETTINGS]: setting("support_interface_filament", "5") });
    expect(summary(inspect(bytes).plateFilaments)[4]).toEqual(["1:object", "2:object"]);
  });

  it("count for the one object that turns them on, and for a raft", () => {
    const withObjectSupport = edited({
      [PROJECT_SETTINGS]: setting("support_interface_filament", "5"),
      [MODEL_SETTINGS]: (t) => t.replace('<object id="16">\n    <metadata key="name" value="Cube"/>', '<object id="16">\n    <metadata key="name" value="Cube"/>\n    <metadata key="enable_support" value="1"/>'),
    });
    expect(summary(inspect(withObjectSupport).plateFilaments)[4]).toEqual(["1:object", "2:object", "5:support"]);
    expect(summary(inspect(withObjectSupport).plateFilaments)[5]).toEqual(["1:object", "2:object"]);

    const withRaft = edited({ [PROJECT_SETTINGS]: (t) => setting("support_filament", "6")(setting("raft_layers", "2")(t)) });
    expect(summary(inspect(withRaft).plateFilaments)[5]).toEqual(["1:object", "2:object", "6:support"]);
  });
});

/** Tool changes for plate `plateNumber`, each [height, filament]. */
function toolChanges(plateNumber: number, changes: Array<[number, number]>, mode = "MultiAsSingle"): () => string {
  const layers = changes.map(([z, filament]) => `<layer top_z="${z}" type="2" extruder="${filament}" color="#112233" extra="" gcode="tool_change"/>`).join("\n");
  return () => `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="${plateNumber}"/>\n${layers}\n<mode value="${mode}"/>\n</plate>\n</custom_gcodes_per_layer>\n`;
}
const CUSTOM_GCODE = "Metadata/custom_gcode_per_layer.xml";

describe("tool changes at a layer", () => {
  it("add their filaments on a plate that otherwise prints with one, each from its height up to the next", () => {
    // Plate 2 prints with filament 4 only.
    const bytes = edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1], [10, 2], [15, 3], [20, 5]]) });
    const second = plate(inspect(bytes).plateFilaments, 2);
    expect(second.filaments).toEqual([
      { slot: 1, uses: ["layer-change"], from: 4.8, to: 9.8, firstLayer: 25, lastLayer: 49 },
      { slot: 2, uses: ["layer-change"], from: 9.8, to: 14.8, firstLayer: 50, lastLayer: 74 },
      { slot: 3, uses: ["layer-change"], from: 14.8, to: 19.8, firstLayer: 75, lastLayer: 99 },
      { slot: 4, uses: ["object"], from: 0, to: 4.8, firstLayer: 1, lastLayer: 24 },
      { slot: 5, uses: ["layer-change"], from: 19.8, to: 25.6, firstLayer: 100, lastLayer: 128 },
    ]);
    // Five filaments on the plate, one on each layer: Snapmaker Orca 2.4.2's G-code prints them on these layers.
    expect(second.mostAtOnce).toBe(1);
    expect(second.markedLayers).toEqual([25, 50, 75, 100]);
  });

  it("take effect on the upper layer when the height is between two", () => {
    // 0.2 mm layers: 5.1 mm is halfway between layers 25 and 26.
    const second = plate(inspect(edited({ [CUSTOM_GCODE]: toolChanges(2, [[5.1, 1]]) })).plateFilaments, 2);
    expect(second.filaments.map((f) => [f.slot, f.firstLayer, f.lastLayer])).toEqual([
      [1, 26, 128],
      [4, 1, 25],
    ]);
    expect(second.markedLayers).toEqual([26]);
  });

  it("on the first layer leave out the plate's own filament, unless a later change brings it back", () => {
    const layers = (changes: Array<[number, number]>) => plate(inspect(edited({ [CUSTOM_GCODE]: toolChanges(2, changes) })).plateFilaments, 2).filaments.map((f) => [f.slot, f.uses, f.firstLayer, f.lastLayer]);
    expect(layers([[0.2, 1], [5, 2]])).toEqual([
      [1, ["layer-change"], 1, 24],
      [2, ["layer-change"], 25, 128],
    ]);
    expect(layers([[0.2, 1], [5, 4], [10, 1]])).toEqual([
      [1, ["layer-change"], 1, 128],
      [4, ["layer-change"], 25, 49],
    ]);
  });

  it("count only the last of several on one layer, and none above the last layer", () => {
    const second = plate(inspect(edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1], [5, 2], [10, 3], [30, 5]]) })).plateFilaments, 2);
    expect(second.filaments.map((f) => [f.slot, f.firstLayer, f.lastLayer])).toEqual([
      [2, 25, 49],
      [3, 50, 128],
      [4, 1, 24],
    ]);
    expect(second.markedLayers).toEqual([25, 50]);
    // Nothing but a change above the print: the plate prints with its own filament.
    expect(summary(inspect(edited({ [CUSTOM_GCODE]: toolChanges(2, [[30, 5]]) })).plateFilaments)[2]).toEqual(["4:object"]);
  });

  it("end the layer under the next one where layers aren't all the same height, and share none", () => {
    // A 0.2 mm first layer under 0.08 mm layers: heights that aren't whole numbers of layers.
    const thin = (text: string) => JSON.stringify({ ...(JSON.parse(text) as Record<string, unknown>), layer_height: "0.08", initial_layer_print_height: "0.2" });
    const changes = toolChanges(2, [[0.28, 1], [0.36, 2], [0.44, 3], [0.6, 5], [0.76, 4], [0.84, 1], [0.92, 2]]);
    const second = plate(inspect(edited({ [CUSTOM_GCODE]: changes, [PROJECT_SETTINGS]: thin })).plateFilaments, 2);
    const last = second.filaments.find((f) => f.slot === 2)!.lastLayer;
    expect(second.filaments.map((f) => [f.slot, f.firstLayer, f.lastLayer])).toEqual([
      [1, 2, 9],
      [2, 3, last],
      [3, 4, 5],
      [4, 1, 8],
      [5, 6, 7],
    ]);
    // One filament on each layer: 1, 2 and 4 are done and come back, and their runs are apart.
    expect(second.mostAtOnce).toBe(1);
    expect(second.filaments.map((f) => f.spans?.map((r) => [r.firstLayer, r.lastLayer]))).toEqual([
      [[2, 2], [9, 9]],
      [[3, 3], [10, last]],
      undefined,
      [[1, 1], [8, 8]],
      undefined,
    ]);
  });

  it("say which marks the layer slider hides: the later ones in the file on a layer", () => {
    const xml = (first: string, second: string) => () => `<custom_gcodes_per_layer><plate><plate_info id="2"/>${first}${second}<mode value="MultiAsSingle"/></plate></custom_gcodes_per_layer>`;
    const change = `<layer top_z="5" type="2" extruder="3" color="" extra="" gcode="tool_change"/>`;
    const pause = `<layer top_z="5" type="1" extruder="1" color="" extra="" gcode="M600"/>`;
    const custom = `<layer top_z="5" type="4" extruder="1" color="" extra="M117 hi" gcode="M117 hi"/>`;
    const hidden = (a: string, b: string) => plate(inspect(edited({ [CUSTOM_GCODE]: xml(a, b) })).plateFilaments, 2).hiddenMarks;
    expect(hidden(change, pause)).toEqual([{ layer: 25, shown: { kind: "color-change", filament: 3 }, hidden: { kind: "pause" } }]);
    expect(hidden(pause, change)).toEqual([{ layer: 25, shown: { kind: "pause" }, hidden: { kind: "color-change", filament: 3 } }]);
    expect(hidden(change, change.replace('extruder="3"', 'extruder="2"'))).toEqual([{ layer: 25, shown: { kind: "color-change", filament: 3 }, hidden: { kind: "color-change", filament: 2 } }]);
    expect(hidden(pause, custom)).toEqual([{ layer: 25, shown: { kind: "pause" }, hidden: { kind: "custom" } }]);
    // The same mark twice loses nothing.
    expect(hidden(pause, pause)).toBeUndefined();
    // Nor does a color change that a later one on the layer replaces.
    const other = change.replace('extruder="3"', 'extruder="2"');
    expect(hidden(change, other + change)).toBeUndefined();
    expect(hidden(pause, change + other)).toEqual([{ layer: 25, shown: { kind: "pause" }, hidden: { kind: "color-change", filament: 2 } }]);
  });

  it("end a layer height under the next one where the plate's layers aren't known (a raft)", () => {
    const bytes = edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1], [10, 2]]), [PROJECT_SETTINGS]: setting("raft_layers", "2") });
    const second = plate(inspect(bytes).plateFilaments, 2);
    expect(second.filaments.filter((f) => !f.uses.includes("support")).map((f) => [f.slot, f.from, f.to, f.firstLayer])).toEqual([
      [1, 4.8, 9.8, undefined],
      [2, 9.8, 25.6, undefined],
      [4, 0, 4.8, undefined],
    ]);
    expect(second.markedLayers).toBeUndefined();
  });

  it("replace the plate's own filament on every part above the first one", () => {
    // Two parts of one object, one on top of the other, both with filament 1; filament 2 comes in under the upper one.
    const part = (id: string, zMin: number, zMax: number) => ({ id, path: null, R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], T: [0, 0, 0], zMin, zMax }) as PartPlacement;
    const [only] = readPlateFilaments({
      zipEntries: { [CUSTOM_GCODE]: enc.encode(toolChanges(1, [[4, 2]])()) },
      projectSettings: { layer_height: "0.2", initial_layer_print_height: "0.2", filament_colour: ["#000000", "#FFFFFF"] },
      objects: [{ id: "1", plate: 1 }],
      partPlacements: new Map([["1", [part("1", 0, 6), part("2", 6, 10)]]]),
      plateCount: 1,
      paint: new Map(),
    });
    expect(only!.filaments.map((f) => [f.slot, f.from, f.to])).toEqual([
      [1, 0, 3.8],
      [2, 3.8, 10],
    ]);
  });

  it("are read at a height written with every digit a float has, as the slicer writes it", () => {
    // From a real project: one change, at 29.4 mm as a 32-bit float.
    const bytes = edited({ [CUSTOM_GCODE]: () => toolChanges(2, [[5, 2]])().replace('top_z="5"', 'top_z="20.399999618530273"') });
    expect(plate(inspect(bytes).plateFilaments, 2).filaments).toEqual([
      { slot: 2, uses: ["layer-change"], from: 20.2, to: 25.6, firstLayer: 102, lastLayer: 128 },
      { slot: 4, uses: ["object"], from: 0, to: 20.2, firstLayer: 1, lastLayer: 101 },
    ]);
  });

  it("are left out on a plate with several filaments, where the slicer doesn't apply them", () => {
    const bytes = edited({ [CUSTOM_GCODE]: toolChanges(1, [[5, 6]]) });
    expect(summary(inspect(bytes).plateFilaments)[1]).toEqual(["1:object", "2:object", "3:object"]);
  });

  it("are left out in another mode, and so are a pause and a color change by hand", () => {
    expect(summary(inspect(edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1]], "MultiExtruder") })).plateFilaments)[2]).toEqual(["4:object"]);
    const pauses = edited({ [CUSTOM_GCODE]: () => toolChanges(2, [[5, 1]])().replace('type="2"', 'type="1"') });
    expect(summary(inspect(pauses).plateFilaments)[2]).toEqual(["4:object"]);
    const colorChange = edited({ [CUSTOM_GCODE]: () => toolChanges(2, [[5, 1]])().replace('type="2"', 'type="0"') });
    expect(summary(inspect(colorChange).plateFilaments)[2]).toEqual(["4:object"]);
  });
});

describe("pauses", () => {
  /** Custom G-code entries for plate `plateNumber`, each [height, type, extra]. */
  const customGcodes = (plateNumber: number, entries: Array<[number | string, number, string]>) => () =>
    `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="${plateNumber}"/>\n${entries
      .map(([z, type, extra]) => `<layer top_z="${z}" type="${type}" extruder="1" color="" extra="${extra}" gcode="M400 U1"/>`)
      .join("\n")}\n<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n`;

  it("are read per plate with the layer the slider shows and the one the print stops before; color changes and plain custom G-code aren't pauses", () => {
    const bytes = edited({
      [CUSTOM_GCODE]: customGcodes(4, [
        [12, 1, ""],
        [13.1, 1, ""], // between layers 65 (13.0) and 66 (13.2), nearer 65
        [5, 4, "M117 hello&#10;M600"],
        [6, 4, "M117 no pause here&#10;; M600 in a comment"],
        [7, 0, ""],
        [0.05, 1, ""], // below the first layer's middle: the slicer drops it
      ]),
    });
    expect(plate(inspect(bytes).plateFilaments, 4).pauses).toEqual([
      { height: 5, layer: 25, stopsBefore: 25, kind: "custom" },
      { height: 12, layer: 60, stopsBefore: 60, kind: "pause" },
      { height: 13.1, layer: 66, stopsBefore: 66, kind: "pause" },
    ]);
    // Every kind of entry takes its layer's place on the slider.
    expect(plate(inspect(bytes).plateFilaments, 4).markedLayers).toEqual([1, 25, 30, 35, 60, 66]);
    expect(plate(inspect(bytes).plateFilaments, 2).pauses).toBeUndefined();
  });

  it("in the right place make the note say the pause is already there", async () => {
    const changes = toolChanges(2, [[5, 1], [10, 2], [15, 3], [20, 5]])();
    const withPause = changes.replace('<mode value="MultiAsSingle"/>', '<layer top_z="12" type="1" extruder="1" color="" extra="" gcode="M601"/>\n<mode value="MultiAsSingle"/>');
    const { report } = await convert(edited({ [CUSTOM_GCODE]: () => withPause }), { profiles: testProfileSource() });
    const note = report.notes.find((n) => n.text.startsWith("Plate 2"))!;
    expect(note.text).toContain("Filament 4 prints up to layer 24 and filament 5 from layer 100, and the project already has a pause at layer 60, between the two.");
    expect(report.swapPlans![0]!.shared[0]!.swaps[0]!.pauses).toEqual([{ height: 12, layer: 60, stopsBefore: 60, kind: "pause" }]);
  });

  it("aren't given layer numbers on a plate whose layers the slicer builds its own way (a raft)", () => {
    const bytes = edited({ [CUSTOM_GCODE]: customGcodes(4, [[12, 1, ""]]), [PROJECT_SETTINGS]: setting("raft_layers", "2") });
    const fourth = plate(inspect(bytes).plateFilaments, 4);
    expect(fourth.pauses).toEqual([{ height: 12, kind: "pause" }]);
    expect(fourth.filaments.every((f) => f.firstLayer === undefined)).toBe(true);
  });

  it("don't apply on a plate printed object by object, so it has none", () => {
    const bytes = edited({ [CUSTOM_GCODE]: customGcodes(1, [[12, 1, ""]]) });
    expect(plate(inspect(bytes).plateFilaments, 1).pauses).toBeUndefined();
  });
});

describe("a filament set for a range of an object's height", () => {
  it("counts between the range's heights, for the object at that place in the project", () => {
    // The ranges file numbers objects in the order the model builds them, from 1: the cone on plate 2 (object 6) is the third.
    const ranges = () => '<?xml version="1.0" encoding="utf-8"?>\n<objects>\n <object id="3">\n  <range min_z="5" max_z="10">\n   <option opt_key="extruder">2</option>\n   <option opt_key="layer_height">0.2</option>\n  </range>\n  <range min_z="10" max_z="12">\n   <option opt_key="extruder">0</option>\n  </range>\n </object>\n</objects>\n';
    const second = plate(inspect(edited({ "Metadata/layer_config_ranges.xml": ranges })).plateFilaments, 2);
    expect(second.filaments).toEqual([
      { slot: 2, uses: ["height-range"], from: 5, to: 10, firstLayer: 26, lastLayer: 50 },
      { slot: 4, uses: ["object"], from: 0, to: 25.6, firstLayer: 1, lastLayer: 128 },
    ]);
    expect(second.mostAtOnce).toBe(2);
    // A range's own layer height builds the object's layers, as the slicer builds them: 0.1 mm layers from 5 to 10 mm.
    const thinner = plate(inspect(edited({ "Metadata/layer_config_ranges.xml": () => ranges().replace(">0.2<", ">0.1<") })).plateFilaments, 2);
    expect(thinner.filaments.map((f) => [f.slot, f.firstLayer, f.lastLayer])).toEqual([
      [2, 26, 75],
      [4, 1, 153],
    ]);
  });
});

describe("the notes a conversion gives about its plates", () => {
  it("say to leave the layer slider alone on a plate that fits, when the slider hides something", () => {
    const filaments = [1, 3].map((slot) => ({ slot, uses: ["object" as const], from: 0, to: 10 }));
    const hiddenMarks = [{ layer: 12, shown: { kind: "color-change" as const, filament: 3 }, hidden: { kind: "pause" as const } }];
    expect(plateFilamentNotes([{ plate: 2, filaments, mostAtOnce: 1, hiddenMarks }], 3, 4)).toEqual([
      {
        slots: [1, 3],
        warning: true,
        text: "Plate 2 uses filaments 1 and 3. Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pause at layer 12, which is still in the project, and any change there deletes it.",
      },
    ]);
    // Hidden custom G-code isn't named.
    expect(plateFilamentNotes([{ plate: 2, filaments, mostAtOnce: 1, hiddenMarks: [{ ...hiddenMarks[0]!, hidden: { kind: "custom" } }] }], 3, 4)).toEqual([]);
  });

  it("suggest moving objects only when each of a plate's objects fits by itself", () => {
    const filaments = [1, 2, 3, 4, 5].map((slot) => ({ slot, uses: ["object" as const], from: 0, to: 10 }));
    const text = (mostAtOnceInOneObject?: number) =>
      plateFilamentNotes([{ plate: 1, filaments, mostAtOnce: 5, ...(mostAtOnceInOneObject !== undefined ? { mostAtOnceInOneObject } : {}) }], 5, 4)[0]!.text;
    const can = "In Snapmaker Orca, move some of its objects to another plate or use fewer filaments on it.";
    const cannot = "so it can't print as it is. In Snapmaker Orca, use fewer filaments on it.";
    expect(text(1)).toContain(can);
    expect(text(4)).toContain(can);
    // One object, or copies of one: moving them changes nothing.
    expect(text(undefined)).toContain(cannot);
    expect(text(5)).toContain(cannot);
  });

  it("say which plate needs more filaments at once than the U1 has toolheads, first, then what each other plate uses", async () => {
    const { report } = await convert(readFixture(FIXTURE), { profiles: testProfileSource() });
    expect(summary(report.plateFilaments)).toEqual(summary(inspect(readFixture(FIXTURE)).plateFilaments));
    // Plate 6's five objects each fit by themselves, so moving them can help; a plate with one object has no such count.
    expect(report.plateFilaments!.find((p) => p.plate === 6)!.mostAtOnceInOneObject).toBeLessThanOrEqual(4);
    expect(inspect(readFixture(FIXTURE)).plateFilaments!.find((p) => p.plate === 2)!.mostAtOnceInOneObject).toBeDefined();
    // What a plate's filaments mean for printing it has its own topic, ahead of the settings; what each plate uses is with the plates.
    const plates = report.notes.filter((n) => n.topic === "plate-filaments" || n.topic === "plates");
    expect(plates.map((n) => n.topic)).toEqual(["plate-filaments", "plates", "plates", "plates", "plates", "plates", "plates"]);
    expect(report.notes.findIndex((n) => n.topic === "plate-filaments")).toBeLessThan(report.notes.findIndex((n) => n.topic !== "plate-filaments" && n.topic !== "filament-diameter"));
    expect(plates.map((n) => n.text)).toEqual([
      "Plate 6 needs 5 filaments at the same height (it uses filaments 1, 2, 3, 5 and 6), and the U1 prints with 4 at a time, so it can't print as it is. In Snapmaker Orca, move some of its objects to another plate or use fewer filaments on it.",
      "Plate 1 uses filaments 1, 2 and 3.",
      "Plate 2 uses filament 4.",
      "Plate 3 uses filaments 1, 2 and 3.",
      "Plate 4 uses filaments 1 and 2.",
      "Plate 5 uses filaments 1 and 2.",
      "Plate 7 uses filaments 1 and 2.",
    ]);
    expect(plates[0]!.slots).toEqual([1, 2, 3, 5, 6]);
    expect(plates[2]!.slots).toEqual([4]);
    // Only the plate that can't print as it is counts as a warning.
    expect(report.warnings).toEqual([plates[0]!.text.replace(/\.$/, "")]);
  });

  it("say how a plate with more filaments than toolheads, never more than four at once, prints: which share a toolhead, and where the pause goes", async () => {
    const bytes = edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1], [10, 2], [15, 3], [20, 5]]) });
    const { report } = await convert(bytes, { profiles: testProfileSource() });
    const note = report.notes.find((n) => n.text.startsWith("Plate 2"));
    expect(note).toEqual({
      topic: "plate-filaments",
      slots: [1, 2, 3, 4, 5],
      text:
        "Plate 2 uses 5 filaments but no more than 1 at the same height, so two of them share a toolhead, with a pause between. " +
        "Filament 4 prints up to layer 24 and filament 5 from layer 100. In Snapmaker Orca, add a pause on layer 99. " +
        "These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print: filament 4 should end below the pause and filament 5 start above it. " +
        "Load filaments 1, 2, 3 and 4 to start. When you send the print, filament 5 isn't loaded yet, so it can't be matched by its color: put it on the same toolhead as filament 4 yourself. " +
        "At the pause, unload filament 4, load filament 5 and resume.",
    });
    expect(report.warnings.some((w) => w.startsWith("Plate 2 uses 5 filaments"))).toBe(true);
    expect(report.swapPlans).toEqual([
      {
        plate: 2,
        load: [1, 2, 3, 4],
        shared: [{ filaments: [4, 5], swaps: [{ outgoing: 4, incoming: 5, after: 4.8, before: 19.8, pauseLayers: { first: 25, last: 100 }, pauses: [], suggestedLayer: 99 }] }],
        otherPauses: [],
      },
    ]);
  });

  it("say the same plate needs filament changes at pauses, with no plan, when the print goes object by object (the slicer applies no pauses then)", async () => {
    const bytes = edited({ [CUSTOM_GCODE]: toolChanges(2, [[5, 1], [10, 2], [15, 3], [20, 5]]), [PROJECT_SETTINGS]: setting("print_sequence", "by object") });
    const { report } = await convert(bytes, { profiles: testProfileSource() });
    const note = report.notes.find((n) => n.text.startsWith("Plate 2"));
    expect(note?.text).toBe(
      "Plate 2 uses 5 filaments (filaments 1, 2, 3, 4 and 5), no more than 1 at the same height. The U1 prints with 4 at a time, so this plate needs filament changes at pauses. It prints object by object, and Snapmaker Orca sets no pauses then: to use them, set the print sequence to by layer in Snapmaker Orca.",
    );
    expect(report.swapPlans).toBeUndefined();
    expect(plate(report.plateFilaments, 2).markedLayers).toBeUndefined();
  });

  it("say nothing about plates for a project with no more filaments than toolheads", async () => {
    const { report } = await convert(readFixture("sources/bambu-studio-2.9.1.70.3mf"), { profiles: testProfileSource() });
    expect(report.notes.filter((n) => n.topic === "plates")).toEqual([]);
    expect(summary(report.plateFilaments)).toEqual({ 1: ["1:object", "2:object", "3:object"], 2: ["4:object"] });
  });

  it("leave the converted file as it was: the reading changes no byte of the output", async () => {
    const plain = await convert(readFixture(FIXTURE), { profiles: testProfileSource() });
    const again = await convert(readFixture(FIXTURE), { profiles: testProfileSource() });
    expect(again.output).toEqual(plain.output);
  });
});

describe("a PrusaSlicer project", () => {
  it("is read the same way: parts, paint that covers an object, and one object per bed", () => {
    const { plateFilaments } = inspect(readFixture("prusaslicer/prusaslicer-2.9.6-beds.3mf"));
    expect(summary(plateFilaments)).toEqual({
      1: ["1:part", "2:part", "3:part"],
      // The cylinder is painted all over, filament 4 below and 2 above, meeting inside a layer.
      2: ["2:paint", "4:paint"],
      3: ["4:object"],
      4: ["1:object", "3:paint"],
    });
    expect(plateFilaments!.map((p) => p.mostAtOnce)).toEqual([3, 2, 1, 2]);
  });
});

/** The project's settings with more filaments: copies of the first one, in every per-filament list. */
function withFilaments(count: number): (text: string) => string {
  return (text) => {
    const settings = JSON.parse(text) as Record<string, unknown>;
    const n = (settings.filament_colour as string[]).length;
    for (const [key, value] of Object.entries(settings)) {
      if (!Array.isArray(value)) continue;
      if (key === "flush_volumes_matrix" && value.length === n * n) {
        settings[key] = Array.from({ length: count * count }, (_, i) => (Math.floor(i / count) === i % count ? "0" : "300"));
      } else if (value.length === n) {
        settings[key] = [...value, ...Array.from({ length: count - n }, () => value[0] as unknown)];
      } else if (value.length === 2 * n) {
        settings[key] = [...value, ...Array.from({ length: count - n }, () => [value[0], value[1]] as unknown[]).flat()];
      }
    }
    return JSON.stringify(settings);
  };
}

describe("a filament above the number a Snapmaker Orca release prints in shared layers", () => {
  /** Seventeen filaments; plate 3's cube face is painted with filament 17 instead of 3. */
  const paintedWith17 = () => edited({ [PROJECT_SETTINGS]: withFilaments(17), "3D/Objects/object_6.model": (t) => t.replaceAll('paint_color="0C"', 'paint_color="EC"') });

  it("gets a note, first among the notes about plates' filaments, that names the plate, both filaments and the way around it", async () => {
    const { report } = await convert(paintedWith17(), testReleaseOptions());
    expect(summary(report.plateFilaments)[3]).toEqual(["1:object", "2:object", "17:paint"]);
    const [first] = report.notes.filter((n) => n.topic === "plate-filaments");
    expect(first).toEqual({
      topic: "plate-filaments",
      slots: [1, 17],
      text: "Check plate 3 before printing. Snapmaker Orca 2.4.2 can skip filament 17 on some layers when filament 1 is on the same plate, and it gives no warning. Look through the sliced preview for missing color. To avoid the problem, print the two on separate plates, or give filament 17 a number from 1 to 16 in Snapmaker Orca.",
    });
    expect(report.warnings[0]).toMatch(/^Check plate 3 before printing\. Snapmaker Orca 2\.4\.2 can skip filament 17 /);
  });

  it("names the release the file is converted for", async () => {
    const { report } = await convert(paintedWith17(), { profiles: testProfileSource(), snapmakerOrcaVersion: "2.4.0" });
    expect(report.notes.find((n) => n.text.startsWith("Check plate 3"))?.text).toContain("Snapmaker Orca 2.4.0 can skip filament 17 on some layers");
  });

  it("gets no note where it is alone on its plate, or where no plate uses it", async () => {
    // Plate 2's two objects moved from filament 4 to 17: nothing else prints on that plate.
    const alone = edited({ [PROJECT_SETTINGS]: withFilaments(17), [MODEL_SETTINGS]: (t) => t.replaceAll('<metadata key="extruder" value="4"/>', '<metadata key="extruder" value="17"/>') });
    const { report } = await convert(alone, { profiles: testProfileSource() });
    expect(summary(report.plateFilaments)[2]).toEqual(["17:object"]);
    expect(report.notes.some((n) => n.text.includes("can skip"))).toBe(false);

    const unused = await convert(edited({ [PROJECT_SETTINGS]: withFilaments(17) }), { profiles: testProfileSource() });
    expect(unused.report.notes.some((n) => n.text.includes("can skip"))).toBe(false);
  });

  it("names every plate and filament it concerns, once", async () => {
    const bytes = edited({
      [PROJECT_SETTINGS]: withFilaments(18),
      "3D/Objects/object_6.model": (t) => t.replaceAll('paint_color="0C"', 'paint_color="EC"'),
      // Plate 4's cube (object 16) on filament 18, next to its cylinder on 2.
      [MODEL_SETTINGS]: (t) => t.replace('<object id="16">\n    <metadata key="name" value="Cube"/>\n    <metadata key="extruder" value="1"/>', '<object id="16">\n    <metadata key="name" value="Cube"/>\n    <metadata key="extruder" value="18"/>'),
    });
    const { report } = await convert(bytes, testReleaseOptions());
    const notes = report.notes.filter((n) => n.text.includes("can skip"));
    expect(notes).toHaveLength(1);
    expect(notes[0]!.slots).toEqual([1, 2, 17, 18]);
    expect(notes[0]!.text).toBe("Check plates 3 and 4 before printing. Snapmaker Orca 2.4.2 can skip filaments 17 and 18 on some layers when filaments 1 and 2 are on the same plate, and it gives no warning. Look through the sliced preview for missing color. To avoid the problem, print each pair on separate plates, or give filaments 17 and 18 numbers from 1 to 16 in Snapmaker Orca.");
  });

  it("gets no note where the filament 16 numbers below it isn't on the plate", async () => {
    // Plate 2's cone on filament 17 and its prism on 18: neither 1 nor 2 prints there.
    const bytes = edited({
      [PROJECT_SETTINGS]: withFilaments(18),
      [MODEL_SETTINGS]: (t) => t.replace('<metadata key="name" value="Cone"/>\n    <metadata key="extruder" value="4"/>', '<metadata key="name" value="Cone"/>\n    <metadata key="extruder" value="17"/>').replace('<metadata key="name" value="Hexagonal Prism"/>\n    <metadata key="extruder" value="4"/>', '<metadata key="name" value="Hexagonal Prism"/>\n    <metadata key="extruder" value="18"/>'),
    });
    const { report } = await convert(bytes, { profiles: testProfileSource() });
    expect(summary(report.plateFilaments)[2]).toEqual(["17:object", "18:object"]);
    expect(report.notes.some((n) => n.text.includes("can skip"))).toBe(false);
  });

  it("names the filament and its partner where other filaments are on the plate too", async () => {
    // Plate 4's cube (object 16) on filament 18, next to its cylinder on 2; no plate has 17 with 1.
    const bytes = edited({
      [PROJECT_SETTINGS]: withFilaments(18),
      [MODEL_SETTINGS]: (t) => t.replace('<object id="16">\n    <metadata key="name" value="Cube"/>\n    <metadata key="extruder" value="1"/>', '<object id="16">\n    <metadata key="name" value="Cube"/>\n    <metadata key="extruder" value="18"/>'),
    });
    const { report } = await convert(bytes, testReleaseOptions());
    const note = report.notes.find((n) => n.text.includes("can skip"));
    expect(note?.slots).toEqual([2, 18]);
    expect(note?.text).toMatch(/^Check plate 4 before printing\. Snapmaker Orca 2\.4\.2 can skip filament 18 on some layers when filament 2 is on the same plate, /);
  });

  it("gets no note for a release whose catalog names no limit", async () => {
    // The same catalog as a release with the fix would have it: no limit in its slicer entry.
    const source = testProfileSource();
    const fixed: ProfileSource = {
      ...source,
      readIndex: async () => {
        const index = (await source.readIndex()) as { slicer: Record<string, unknown>; releases?: unknown };
        const { sharedLayerFilamentLimit: _limit, ...slicer } = index.slicer;
        return { ...index, slicer };
      },
      readProfile: (id) => source.readProfile(id),
    };
    const { report } = await convert(paintedWith17(), { profiles: fixed });
    expect(summary(report.plateFilaments)[3]).toEqual(["1:object", "2:object", "17:paint"]);
    expect(report.notes.some((n) => n.text.includes("can skip"))).toBe(false);
  });
});

describe("the layer heights a plate prints", () => {
  const layerNote = (notes: ReadonlyArray<{ topic: string; text: string }>) => notes.find((n) => n.text.startsWith("The project has layers as"));

  it("come from the layers the slicer builds: the thinnest and thickest, the first layer aside", () => {
    expect(plate(inspect(readFixture(FIXTURE)).plateFilaments, 4).layerHeights).toEqual({ thinnest: 0.2, thickest: 0.2 });
    // A height range with its own layer height makes thinner layers inside it.
    const ranges = '<?xml version="1.0" encoding="utf-8"?>\n<objects>\n <object id="3">\n  <range min_z="5" max_z="10">\n   <option opt_key="extruder">2</option>\n   <option opt_key="layer_height">0.1</option>\n  </range>\n </object>\n</objects>\n';
    expect(plate(inspect(edited({ "Metadata/layer_config_ranges.xml": () => ranges })).plateFilaments, 2).layerHeights).toEqual({ thinnest: 0.1, thickest: 0.2 });
  });

  it("are listed as runs of equally thick layers, up to 100 of them", () => {
    // On every object: where objects' layers differ, a plate's layers are all of theirs together.
    const layered = (ranges: string) => {
      const objects = Array.from({ length: 18 }, (_, i) => ` <object id="${i + 1}">\n${ranges}\n </object>\n`).join("");
      return plate(inspect(edited({ "Metadata/layer_config_ranges.xml": () => `<objects>\n${objects}</objects>\n` })).plateFilaments, 2);
    };
    const range = (from: number, to: number, height: number) => `  <range min_z="${from}" max_z="${to}">\n   <option opt_key="extruder">0</option>\n   <option opt_key="layer_height">${height}</option>\n  </range>`;
    // A thick base: 0.2 mm first, then 0.3 mm up to 2 mm, then the process's 0.2 mm.
    const { layerRuns, filaments } = layered(range(0.2, 2, 0.3));
    const top = filaments[0]!;
    expect(layerRuns).toEqual([
      { from: 0, to: 0.2, firstLayer: 1, lastLayer: 1 },
      { from: 0.2, to: 2, firstLayer: 2, lastLayer: 7 },
      { from: 2, to: top.to, firstLayer: 8, lastLayer: top.lastLayer },
    ]);
    const stripes = Array.from({ length: 60 }, (_, i) => range(1 + i * 0.4, 1.2 + i * 0.4, 0.1)).join("\n");
    expect(layered(stripes).filaments[0]!.lastLayer).toBeGreaterThan(100);
    expect(layered(stripes).layerRuns).toBeUndefined();
  });

  it("give a range's filament the layers whose middle is in it, in place of the object's own", () => {
    const ranged = (ranges: string) => {
      const objects = Array.from({ length: 18 }, (_, i) => ` <object id="${i + 1}">\n${ranges}\n </object>\n`).join("");
      return plate(inspect(edited({ "Metadata/layer_config_ranges.xml": () => `<objects>\n${objects}</objects>\n` })).plateFilaments, 2);
    };
    const range = (from: number, to: number, filament: number) => `  <range min_z="${from}" max_z="${to}">\n   <option opt_key="extruder">${filament}</option>\n  </range>`;
    const layers = (p: PlateFilaments) => p.filaments.map((f) => [f.slot, ...(f.spans ?? [{ firstLayer: f.firstLayer, lastLayer: f.lastLayer }]).map((s) => `${s.firstLayer}-${s.lastLayer}`)]);
    const top = ranged("").filaments[0]!.lastLayer!;
    // Layers are 0.2 mm: 4.26 mm is below the middle of layer 22, 6.52 mm above that of layer 33.
    const between = ranged(`${range(4.26, 6.52, 1)}\n${range(6.52, 8, 2)}`);
    expect(layers(between)).toEqual([[1, "22-33"], [2, "34-40"], [4, "1-21", `41-${top}`]]);
    expect(between.mostAtOnce).toBe(1);
    expect(between.filaments[0]).toMatchObject({ uses: ["height-range"], from: 4.2, to: 6.6 });
    // Ranges over the whole object leave none of its own filament; one too thin for a layer's middle, or above the object, prints nothing.
    expect(layers(ranged(`${range(0, 10, 1)}\n${range(10, 500, 2)}`))).toEqual([[1, "1-50"], [2, `51-${top}`]]);
    const height = ranged("").filaments[0]!.to;
    expect(layers(ranged(`${range(0, 10, 1)}\n${range(10, height - 0.00005, 2)}`))).toEqual([[1, "1-50"], [2, `51-${top}`]]);
    expect(layers(ranged(`${range(4.32, 4.38, 1)}\n${range(400, 500, 2)}`))).toEqual([[4, `1-${top}`]]);
  });

  it("come from the heights the file sets where the layers can't be worked out (a raft)", () => {
    const bytes = edited({ [PROJECT_SETTINGS]: (text) => setting("raft_layers", "2")(setting("layer_height", "0.1")(text)) });
    const fourth = plate(inspect(bytes).plateFilaments, 4);
    expect(fourth.filaments.every((f) => f.firstLayer === undefined)).toBe(true);
    expect(fourth.layerHeights).toEqual({ thinnest: 0.1, thickest: 0.1 });
    expect(fourth.layerRuns).toBeUndefined();
  });

  it("make a note when they are thinner than the nozzle's profiles use, and none when its profiles use them", async () => {
    // A height range's own layer height is kept as the creator set it, whatever the nozzle.
    const ranges = '<?xml version="1.0" encoding="utf-8"?>\n<objects>\n <object id="3">\n  <range min_z="5" max_z="10">\n   <option opt_key="extruder">2</option>\n   <option opt_key="layer_height">0.1</option>\n  </range>\n </object>\n</objects>\n';
    const thin = edited({ "Metadata/layer_config_ranges.xml": () => ranges });
    const { report } = await convert(thin, { profiles: testProfileSource(), nozzle: "0.6" });
    expect(layerNote(report.notes)).toEqual({
      topic: "layers",
      text: "The project has layers as thin as 0.1 mm, below the 0.12 to 0.42 mm that Snapmaker's U1 profiles use for the 0.6 mm nozzle. They stay as the creator set them, and Snapmaker Orca slices them that way without a warning. Layers this thin can be deliberate, as in filament paintings. To use the profiles' range instead, convert with one of their layer heights.",
    });
    // The same project on the 0.4 mm nozzle, which takes 0.1 mm layers, and the project as it is.
    expect(layerNote((await convert(thin, { profiles: testProfileSource(), nozzle: "0.4" })).report.notes)).toBeUndefined();
    expect(layerNote((await convert(readFixture(FIXTURE), { profiles: testProfileSource(), nozzle: "0.6" })).report.notes)).toBeUndefined();
  });
});
