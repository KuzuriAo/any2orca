// SPDX-License-Identifier: MIT
// One small project, built in Bambu Studio and re-saved by each supported slicer
// (test-fixtures/sources/README.md). Each file is checked against what the scene
// says it should contain, and against what its slicer did to it on the way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { convert, inspect } from "./project.js";
import { filamentNotes } from "./explain/filamentNotes.js";
import { SETTINGS_CATALOG } from "./diff/settingsCatalog.js";
import { PROFILES_DATA_DIR, readFixture, testProfileSource } from "./test-helpers.js";

const COLORS = ["#000000", "#FFFFFF", "#0056B8", "#C12E1F"];

interface Source {
  file: string;
  vendor: string;
  printerModel: string;
  profileId: string;
  /** The scene's four process changes survived in this file. */
  sceneSettings: boolean;
  /** Text every one of these warnings must contain, in any order. */
  warnings: string[];
  /** The creator's nozzle size, snapped to a U1 size (default "0.4"). */
  matchNozzle?: string;
  /** Every nozzle size the project uses (default ["0.4"]). */
  nozzleDiameters?: string[];
  /** The wall loops the converted file has when the scene settings survived (default "3"). */
  wallLoops?: string;
  /** Each filament's material (default four PLA). */
  types?: string[];
  /** Each filament's color, where the file has more filaments than the scene's four (default COLORS). */
  colors?: string[];
  /** How many plates the file has, where it has more than the scene's two (default 2). */
  plates?: number;
  /** How many objects the file has, where it has more than the scene's five (default 5). */
  objects?: number;
  /** The scene's values are in the file but not marked as changed (a project saved again in OrcaSlicer). */
  unmarkedScene?: boolean;
  /** The sparse infill density the file has, where it isn't the scene's 10%. */
  infillDensity?: string;
}

const SOURCES: Source[] = [
  { file: "bambu-studio-2.8.4.57-beta.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "bambu-studio-2.8.4.57-beta-object-override.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "anycubic-slicer-next-2.0.0.3-scene.3mf", vendor: "anycubic", printerModel: "Anycubic Kobra S1", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "anycubic-slicer-next-2.0.0.3-reset.3mf", vendor: "anycubic", printerModel: "Anycubic Kobra S1", profileId: "snapmaker-u1-0.4-standard", sceneSettings: false, warnings: [] },
  { file: "creality-print-7.3.0.6157-scene.3mf", vendor: "creality", printerModel: "Creality K2 Plus", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: ["dont_slow_down_outer_wall", "max volumetric speed"] },
  // Creality Print reset the process to 0.12mm Standard on load but kept the four changes.
  { file: "creality-print-7.3.0.6157-reset.3mf", vendor: "creality", printerModel: "Creality K2 Plus", profileId: "snapmaker-u1-0.4-0.12fin", sceneSettings: true, warnings: ["dont_slow_down_outer_wall", "max volumetric speed"] },
  { file: "elegoo-slicer-1.5.3.5-scene.3mf", vendor: "elegoo", printerModel: "Elegoo Centauri Carbon 2", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "flash-studio-1.7.20-scene.3mf", vendor: "flashforge", printerModel: "Flashforge Creator 5 Pro", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  // Flash Studio dropped every change on load and switched to 0.08mm.
  { file: "flash-studio-1.7.20-reset.3mf", vendor: "flashforge", printerModel: "Flashforge Creator 5 Pro", profileId: "snapmaker-u1-0.4-0.08hq", sceneSettings: false, warnings: ["No changed print settings were marked"] },
  { file: "qidi-studio-2.7.2.73-scene.3mf", vendor: "qidi", printerModel: "Q1 Pro", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  // QIDI Studio switched to the QIDI Q1 Pro and QIDI PLA Basic (colors kept, 210 °C) and kept the four process changes.
  { file: "qidi-studio-2.7.2.73-reset.3mf", vendor: "qidi", printerModel: "Q1 Pro", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  // Bambu Studio 2.9 saves of the scene: the X1C again, and the scene switched to Bambu's multi-nozzle printers.
  { file: "bambu-studio-2.9.1.70.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "bambu-studio-2.9.1.70-h2c.3mf", vendor: "bambu", printerModel: "Bambu Lab H2C", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: ["max volumetric speed"] },
  { file: "bambu-studio-2.9.1.70-x2d.3mf", vendor: "bambu", printerModel: "Bambu Lab X2D", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "bambu-studio-2.9.1.70-h3c.3mf", vendor: "bambu", printerModel: "Bambu Lab H3C", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: ["max volumetric speed"] },
  // Creality Print's four-toolhead K3 (a nozzle-variant table per head); every filament became Hyper PLA, so the 225 °C is on all four.
  { file: "creality-print-7.3.1.6378-k3.3mf", vendor: "creality", printerModel: "Creality K3", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: ["dont_slow_down_outer_wall", "max volumetric speed"] },
  // The K3 with a 0.2 mm nozzle in head 1 (a size per toolhead); filament 1 prints on it.
  {
    file: "creality-print-7.3.1.6378-k3-mixed.3mf",
    vendor: "creality",
    printerModel: "Creality K3",
    profileId: "snapmaker-u1-0.4-standard",
    sceneSettings: true,
    matchNozzle: "0.2",
    nozzleDiameters: ["0.2", "0.4"],
    warnings: ["0.2 and 0.4 mm nozzles (filament 1 on 0.2 mm); converted for your 0.4 mm", "Filament 1 was tuned for a 0.2 mm nozzle", "dont_slow_down_outer_wall", "max volumetric speed"],
  },
  // Multi-diameter mode: a 0.2 PrintTool for filament 1 and the 2.85 mm TPU tool for filament 3; walls can't be set there ("Auto").
  {
    file: "bambu-studio-2.9.1.70-h3c-mixed.3mf",
    vendor: "bambu",
    printerModel: "Bambu Lab H3C",
    profileId: "snapmaker-u1-0.4-standard",
    sceneSettings: true,
    wallLoops: "2",
    matchNozzle: "0.2",
    nozzleDiameters: ["0.2", "0.4"],
    types: ["PLA", "PLA", "TPU", "PLA"],
    warnings: [
      "0.2 and 0.4 mm nozzles (filament 1 on 0.2 mm); converted for your 0.4 mm",
      "Filament 3 was Bambu TPU 75A(2.85mm) @BBL H3C (2.85 mm) on the creator's printer",
      "Filament 1 was tuned for a 0.2 mm nozzle",
      "max volumetric speed",
      "8 values for 4 filaments",
    ],
  },
  // OrcaSlicer 2.5.3 opened the Bambu Studio scene and saved it, X1 Carbon kept, on an everyday setup: the scene's values
  // are in the file, but Orca made presets of them named after the file, so it marks none of them as changed.
  { file: "orcaslicer-2.5.3-reset.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: false, unmarkedScene: true, warnings: ["This project was saved again in a second slicer"] },
  // The same, with wall loops 3 → 4 and infill 10% → 15% set in Orca afterwards: only those two are marked.
  { file: "orcaslicer-2.5.3-edited.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: false, unmarkedScene: true, wallLoops: "4", infillDensity: "15%", warnings: ["This project was saved again in a second slicer that doesn't mark the creator's print settings as changed, so Snapmaker's tuned values were used for them: top surface pattern \"Concentric\" → \"Monotonic line\""] },
  // The same in OrcaSlicer 2.5.3 and 2.3.2 started on empty settings folders: the presets keep their names and the
  // scene's changes stay marked, so they carry over as from the original.
  { file: "orcaslicer-2.5.3-fresh-reset.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  { file: "orcaslicer-2.3.2-reset.3mf", vendor: "bambu", printerModel: "Bambu Lab X1 Carbon", profileId: "snapmaker-u1-0.4-standard", sceneSettings: true, warnings: [] },
  // The scene with five more plates for the prime tower's place and a plate with five filaments, on Polymaker's presets for the X1C.
  {
    file: "bambu-studio-2.9.1.70-polymaker-prime-tower.3mf",
    vendor: "bambu",
    printerModel: "Bambu Lab X1 Carbon",
    profileId: "snapmaker-u1-0.4-standard",
    sceneSettings: true,
    types: ["PLA", "PLA", "PETG", "PLA", "ABS", "ASA"],
    colors: [...COLORS, "#5B6579", "#EC008C"],
    plates: 7,
    objects: 18,
    // Plate 6 has five objects on five filaments, all from the plate up.
    warnings: ["Plate 6 needs 5 filaments at the same height"],
  },
];

function settingsOf(files: Record<string, Uint8Array>): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(files["Metadata/project_settings.config"]));
}

function text(files: Record<string, Uint8Array>, name: string): string {
  return new TextDecoder().decode(files[name]);
}

/** The `<object>` block in model_settings.config whose name is `name`. */
function objectBlock(modelSettings: string, name: string): string {
  const block = [...modelSettings.matchAll(/<object id="\d+">([\s\S]*?)<\/object>/g)]
    .map((m) => m[1])
    .find((b) => b.includes(`key="name" value="${name}"`));
  if (!block) throw new Error(`no object named ${name}`);
  return block;
}

describe.each(SOURCES)("$file", (source) => {
  const input = readFixture(`sources/${source.file}`);

  it("is recognized as its slicer's project, with the scene's plates, objects and filaments", () => {
    const info = inspect(input);
    expect(info.sourceVendor).toBe(source.vendor);
    expect(info.printerModel).toBe(source.printerModel);
    expect(info.matchNozzleDiameter).toBe(source.matchNozzle ?? "0.4");
    expect(info.nozzleDiameters).toEqual(source.nozzleDiameters ?? ["0.4"]);
    expect(info.plates).toEqual(Array.from({ length: source.plates ?? 2 }, (_, i) => i + 1));
    expect(info.objects).toHaveLength(source.objects ?? 5);
    expect(info.filaments).toHaveLength((source.colors ?? COLORS).length);
    expect(info.filaments.map((f) => f.type)).toEqual(source.types ?? ["PLA", "PLA", "PLA", "PLA"]);
  });

  // A whole conversion with every mesh's paint read: under 2 s alone, but the seven-plate scene took 5 to 7 s in full
  // runs with every test file in parallel, past the 5 s default; the budget is for the work, not a hang.
  it("converts onto the matching U1 profile, keeping colors, plate order and meshes", { timeout: 20_000 }, async () => {
    const { output, report } = await convert(input, { profiles: testProfileSource() });
    expect(report.profile.id).toBe(source.profileId);

    const before = unzipSync(input);
    const after = unzipSync(output);
    const settings = settingsOf(after);
    const colors = source.colors ?? COLORS;
    expect(settings.filament_colour).toEqual(colors);
    // The U1 takes 1.75 mm filament, whatever the creator's printer took.
    expect(settings.filament_diameter).toEqual(colors.map(() => "1.75"));

    // Plate 1 prints by object; plate 2 follows the project, which prints by layer.
    const plates = [...text(after, "Metadata/model_settings.config").matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => m[1]);
    expect(plates).toHaveLength(source.plates ?? 2);
    expect(plates[0]).toContain('key="print_sequence" value="by object"');
    expect(plates[1]).not.toContain('key="print_sequence" value="by object"');
    expect(settings.print_sequence).toBe("by layer");

    for (const name of Object.keys(before).filter((n) => n.startsWith("3D/Objects/"))) {
      expect(after[name], name).toEqual(before[name]);
    }

    const warnings = report.warnings.map((w) => (typeof w === "string" ? w : JSON.stringify(w)));
    expect(warnings).toHaveLength(source.warnings.length);
    for (const expected of source.warnings) {
      expect(warnings.some((w) => w.toLowerCase().includes(expected.toLowerCase())), expected).toBe(true);
    }

    if (source.sceneSettings) {
      expect(settings.wall_loops).toBe(source.wallLoops ?? "3");
      expect(settings.top_surface_pattern).toBe("concentric");
      expect(settings.sparse_infill_density).toBe("10%");
      expect(settings.sparse_infill_pattern).toBe("gyroid");
    } else {
      // Nothing of the scene was marked as changed, so the settings the creator must mark can't have come from it
      // (the infill density always transfers, so it isn't one of them).
      expect(settings.wall_loops).not.toBe("3");
      expect(settings.top_surface_pattern).not.toBe("concentric");
    }
  });
});

describe.each(SOURCES.filter((s) => s.unmarkedScene))("$file, with the file's print settings kept", (source) => {
  const input = readFixture(`sources/${source.file}`);

  it("takes the scene's values the file holds without marking them, and says how many it kept", { timeout: 20_000 }, async () => {
    const { output, report } = await convert(input, { profiles: testProfileSource(), printSettings: "file" });
    const settings = settingsOf(unzipSync(output));
    expect(settings.wall_loops).toBe(source.wallLoops ?? "3");
    expect(settings.top_surface_pattern).toBe("concentric");
    expect(settings.sparse_infill_density).toBe(source.infillDensity ?? "10%");
    expect(settings.sparse_infill_pattern).toBe("gyroid");
    // Speeds keep their own rules: the X1 Carbon's own unmarked speeds don't reach the U1.
    const stock = settingsOf(unzipSync((await convert(input, { profiles: testProfileSource() })).output));
    for (const key of ["outer_wall_speed", "inner_wall_speed", "sparse_infill_speed", "travel_speed", "default_acceleration"]) expect(settings[key], key).toEqual(stock[key]);
    // So do the source printer's own settings and the prime tower.
    for (const key of ["curr_bed_type", "nozzle_height", "printer_structure", "time_lapse_gcode", "prime_tower_width", "wipe_tower_x"]) expect(settings[key], key).toEqual(stock[key]);
    const kept = report.notes.filter((n) => n.topic === "settings" && n.text.startsWith("Kept "));
    expect(kept).toHaveLength(1);
    expect(kept[0]!.text).toMatch(/^Kept \d+ of this file's print settings that weren't marked as changed, such as /);
    expect(kept[0]!.text).toContain("top surface pattern (Concentric)");
    expect(report.notes.some((n) => n.text.startsWith("This file marks none"))).toBe(false);
  });
});

/** The lines of G-code that would run: anything but blank lines and comments. */
function runnableLines(gcode: unknown): string[] {
  return String(gcode)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith(";"));
}

describe("filament G-code from another printer", () => {
  it.each(SOURCES.map((s) => s.file))("never reaches the U1 file from %s, in the project or a filament preset", async (file) => {
    const { output } = await convert(readFixture(`sources/${file}`), { profiles: testProfileSource() });
    const after = unzipSync(output);
    const configs = [settingsOf(after), ...Object.keys(after).filter((n) => /^Metadata\/filament_settings_\d+\.config$/.test(n)).map((n) => JSON.parse(text(after, n)))];
    for (const config of configs) {
      for (const key of Object.keys(config).filter((k) => k.startsWith("filament_") && k.endsWith("_gcode"))) {
        for (const value of [config[key]].flat()) expect(runnableLines(value), key).toEqual([]);
      }
    }
  });

  it.each([
    ["creality-print-7.3.0.6157-scene.3mf", "Creality Print's moves Z for the K2"],
    ["bambu-studio-2.8.4.57-beta.3mf", "Bambu's switches its chamber fan"],
  ])("is counted with the printer settings that use the U1's own in What changed, for %s (%s)", async (file) => {
    const input = readFixture(`sources/${file}`);
    const source = settingsOf(unzipSync(input));
    expect(runnableLines([source.filament_start_gcode].flat()[0]).length).toBeGreaterThan(0);

    // The same file with the filament G-code already the U1's own: the printer-settings count is one lower.
    const entries = unzipSync(input);
    const { output: plain } = await convert(input, { profiles: testProfileSource() });
    source.filament_start_gcode = settingsOf(unzipSync(plain)).filament_start_gcode;
    entries["Metadata/project_settings.config"] = new TextEncoder().encode(JSON.stringify(source));

    const count = (groups: { reason: string; items: { label: string }[] }[]) => {
      const line = groups.find((g) => g.reason === "stock")?.items.find((i) => /printer settings? \(G-code/.test(i.label))?.label ?? "";
      return Number(/^(\d+)/.exec(line)?.[1] ?? 0);
    };
    const { report: withCode } = await convert(input, { profiles: testProfileSource() });
    const { report: without } = await convert(zipSync(entries), { profiles: testProfileSource() });
    expect(count(withCode.whatChanged.groups)).toBe(count(without.whatChanged.groups) + 1);

    const filaments = withCode.whatChanged.groups.flatMap((g) => g.items).find((i) => /^4 filaments:/.test(i.label));
    expect(filaments?.label).toContain("except G-code, which is the U1's own");
  });
});

describe("Bambu Studio's per-variant filament values", () => {
  it("keeps the 225 °C edit on both filaments that share the edited preset", async () => {
    // Filaments 3 and 4 both use Bambu PLA Basic, so editing one slot edits the preset
    // for both. Values come in pairs per filament: the standard nozzle, then high flow.
    const { output } = await convert(readFixture("sources/bambu-studio-2.8.4.57-beta.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    const expected = ["220", "220", "220", "220", "225", "220", "225", "220"];
    expect(settings.nozzle_temperature).toEqual(expected);
    expect(settings.nozzle_temperature_initial_layer).toEqual(expected);
  });

  it.each([
    ["bambu-studio-2.9.1.70.3mf", "Bambu Studio 2.9 names the edited preset after the file"],
    ["bambu-studio-2.9.1.70-h3c.3mf", "an H3C stores one extruder with nine nozzles"],
    ["bambu-studio-2.9.1.70-h2c.3mf", "an H2C stores two extruders with three variants on the left"],
    ["bambu-studio-2.9.1.70-x2d.3mf", "an X2D stores direct-drive and Bowden variants for two nozzles"],
  ])("keeps the 225 °C edit in the standard value of filaments 3 and 4 from %s (%s)", async (file) => {
    const { output } = await convert(readFixture(`sources/${file}`), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    expect(settings.nozzle_temperature).toEqual(["220", "220", "220", "220", "225", "220", "225", "220"]);
    expect(settings.nozzle_temperature_initial_layer).toEqual(["220", "220", "220", "220", "225", "220", "225", "220"]);
  });

  it("takes the X2D's direct-drive values, which suit the U1's direct-drive toolheads, not its Bowden ones", async () => {
    // Filaments 3 and 4 print on the X2D's Bowden nozzle, whose retraction is 3 mm; the U1's toolheads are direct drive.
    const { output } = await convert(readFixture("sources/bambu-studio-2.9.1.70-x2d.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    expect(settings.filament_retraction_length).toEqual(Array(8).fill("0.4"));
  });

  it("reads a filament with one value column among filaments with two (the H3C's TPU285 nozzle)", async () => {
    const { output, report } = await convert(readFixture("sources/bambu-studio-2.9.1.70-h3c-mixed.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    // Filament 3 (TPU) had one column and is set to Snapmaker TPU's preset (235 °C) for its 2.85 mm diameter; filament 4 has its 225 °C in the standard column.
    expect((settings.nozzle_temperature as string[]).filter((_, i) => i % 2 === 0).slice(0, 4)).toEqual(["220", "220", "235", "225"]);
    expect(report.nozzle).toEqual({ choice: "0.4", size: "0.4", sourceSizes: ["0.2", "0.4"] });
    expect(settings.layer_height).toBe("0.2");
  });

  it("sets a 2.85 mm filament to Snapmaker's preset for its material, said first among the notes", async () => {
    const { output, report } = await convert(readFixture("sources/bambu-studio-2.9.1.70-h3c-mixed.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    // Bambu TPU 75A(2.85mm) was tuned for 2.85 mm filament in the H3C's TPU tool: flow ratio 1.21, 10 mm³/s.
    expect(report.filaments[2]).toMatchObject({ slot: 3, type: "TPU", sourceName: "Bambu TPU 75A(2.85mm) @BBL H3C", outputName: "Snapmaker TPU @U1 0.4 nozzle" });
    expect((settings.filament_settings_id as string[])[2]).toBe("Snapmaker TPU @U1 0.4 nozzle");
    expect((settings.filament_vendor as string[])[2]).toBe("Snapmaker");
    expect(settings.filament_diameter).toEqual(["1.75", "1.75", "1.75", "1.75"]);
    expect((settings.filament_flow_ratio as string[])[4]).not.toBe("1.21");
    // Slot 3 for its diameter; slot 1 for its 0.2 mm nozzle (the calibration only).
    expect(report.filamentPresets?.map((p) => p.slot).sort()).toEqual([1, 3]);
    expect(report.warnings[0]).toMatch(/^Filament 3 was Bambu TPU 75A\(2\.85mm\) @BBL H3C \(2\.85 mm\) on the creator's printer\. The U1 takes 1\.75 mm filament, so it's set to Snapmaker TPU @U1 0\.4 nozzle with that preset's settings/);
    const firmware = report.whatChanged.groups.find((g) => g.reason === "firmware")?.items.map((i) => i.label) ?? [];
    expect(firmware).toContain("Filament 3 set to Snapmaker TPU @U1 0.4 nozzle");
    // The other three filaments keep the creator's names.
    expect(report.filaments.filter((f) => f.slot !== 3).every((f) => f.outputName === f.sourceName)).toBe(true);
  });

  it.each([
    ["bambu-studio-2.9.1.70-h3c-mixed.3mf", "Bambu PLA Matte @BBL H3C 0.2 nozzle", "220", "2"],
    ["creality-print-7.3.1.6378-k3-mixed.3mf", "Hyper PLA @Creality K3", "220", null],
  ])("a filament tuned for a 0.2 mm nozzle keeps its name and temperature and takes the U1 preset's calibration, in %s", async (file, name, temperature, oldSpeed) => {
    const { output, report } = await convert(readFixture(`sources/${file}`), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    // Filament 1 printed on the 0.2 mm head; the file is for 0.4 mm nozzles.
    expect((settings.filament_settings_id as string[])[0]).toBe(name);
    expect((settings.nozzle_temperature as string[])[0]).toBe(temperature);
    const applied = report.filamentPresets?.find((p) => p.slot === 1);
    expect(applied?.preset).toMatch(/^Snapmaker PLA/);
    expect(applied?.changed.map((c) => c.key)).toContain("filament_max_volumetric_speed");
    if (oldSpeed !== null) expect((settings.filament_max_volumetric_speed as string[])[0]).not.toBe(oldSpeed);
    expect(report.warnings.find((w) => w.startsWith("Filament 1 was tuned for a 0.2 mm nozzle"))).toMatch(/takes the U1's calibration for its material from Snapmaker PLA .* and keeps the creator's temperatures/);
    const firmware = report.whatChanged.groups.find((g) => g.reason === "firmware")?.items.map((i) => i.label) ?? [];
    expect(firmware.some((l) => /^Filament 1 calibrated from Snapmaker PLA/.test(l))).toBe(true);
    // The filaments on 0.4 mm heads are untouched.
    expect(report.filamentPresets?.map((p) => p.slot).filter((s) => s !== 1 && s !== 3)).toEqual([]);
  });

  it("gives a 2.85 mm filament Generic's preset when the Generic option was chosen", async () => {
    const { report } = await convert(readFixture("sources/bambu-studio-2.9.1.70-h3c-mixed.3mf"), { profiles: testProfileSource(), filamentComplianceMode: "generic" });
    expect(report.filaments[2]?.outputName).toBe("Generic TPU @U1 0.4 nozzle");
    expect(report.warnings[0]).toContain("it's set to Generic TPU @U1 0.4 nozzle with that preset's settings");
  });

  it('converts a mixed-size project for its first nozzle under nozzle "match"', async () => {
    const { report } = await convert(readFixture("sources/bambu-studio-2.9.1.70-h3c-mixed.3mf"), { profiles: testProfileSource(), nozzle: "match" });
    expect(report.profile.nozzleDiameter).toBe("0.2");
    expect(report.nozzle).toEqual({ choice: "match", size: "0.2", sourceSizes: ["0.2", "0.4"] });
    expect(report.profileNotes.join("\n")).toContain("uses 0.2 and 0.4 mm nozzles");
  });

  it("lists every note once, by topic, each topic's headline first, with the filaments it names", async () => {
    const { report } = await convert(readFixture("sources/bambu-studio-2.9.1.70-h3c-mixed.3mf"), { profiles: testProfileSource() });
    const topics = report.notes.map((n) => n.topic);
    // The 2.85 mm filament first (the user has to load other filament), its preset detail right after it.
    expect(topics.slice(0, 2)).toEqual(["filament-diameter", "filament-diameter"]);
    expect(report.notes[0]).toMatchObject({ slots: [3], text: expect.stringMatching(/^Filament 3 was Bambu TPU 75A\(2\.85mm\) @BBL H3C \(2\.85 mm\) on the creator's printer\..*before printing\.$/) });
    expect(report.notes[1]).toMatchObject({ slots: [3], text: expect.stringMatching(/^Filament 3 uses Snapmaker TPU @U1 0\.4 nozzle's own settings instead of the creator's: nozzle temperature/) });
    // Then the nozzle size: the profile's note as the headline, the calibration note, then filament 1's detail.
    const nozzle = report.notes.filter((n) => n.topic === "nozzle");
    expect(nozzle.map((n) => n.text.slice(0, 40))).toEqual([
      "The creator's project uses 0.2 and 0.4 m",
      "Filament 1 was tuned for a 0.2 mm nozzle",
      "Filament 1 uses Snapmaker PLA Matte @U1 ",
    ]);
    expect(nozzle[0]?.slots).toBeUndefined();
    expect(nozzle[1]?.slots).toEqual([1]);
    expect(nozzle[2]?.slots).toEqual([1]);
    // The rest, in topic order; every sentence of the older lists is in it exactly once, in one style.
    const order = ["filament-diameter", "nozzle", "profile", "filament-presets", "source", "settings", "plates"];
    expect([...topics].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(topics);
    expect(topics).toContain("settings");
    const texts = report.notes.map((n) => n.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const w of [...report.warnings, ...report.profileNotes, ...filamentNotes(report)]) {
      expect(texts.filter((t) => t.startsWith(w[0]!.toUpperCase() + w.slice(1).replace(/\.$/, "")))).toHaveLength(1);
    }
    expect(texts.every((t) => !/^[a-z]/.test(t) && /[.!?]$/.test(t))).toBe(true);
  });

  it('says a filament tuned for another size was converted with the U1\'s closest profile under nozzle "match"', async () => {
    const bytes = readFixture("sources/bambu-studio-2.9.1.70.3mf");
    const files = unzipSync(bytes);
    // The printer's nozzle and every nozzle of its layout become 0.5 mm, a size the U1 has no profile for.
    const config = new TextDecoder().decode(files["Metadata/project_settings.config"]!).replace(/("(?:extruder_)?nozzle_diameter":\s*\[)([^\]]*)\]/g, (_, head: string, body: string) => `${head}${body.replaceAll('"0.4"', '"0.5"')}]`);
    expect(config).toContain('"nozzle_diameter": [\n        "0.5"');
    const { report } = await convert(zipSync({ ...files, "Metadata/project_settings.config": new TextEncoder().encode(config) }), { profiles: testProfileSource(), nozzle: "match" });
    expect(report.nozzle).toMatchObject({ choice: "match", size: "0.4" });
    const nozzle = report.notes.filter((n) => n.topic === "nozzle").map((n) => n.text);
    expect(nozzle[0]).toBe("The source file is set up for a 0.5 mm nozzle, which has no U1 profile; the 0.4 mm profile is used.");
    expect(nozzle[1]).toMatch(/^Filaments 1, 2, 3 and 4 were tuned for a 0\.5 mm nozzle on the creator's printer; converted with the U1's 0\.4 mm profile, they take/);
    expect(report.notes.some((n) => n.text.includes("your 0.4 mm"))).toBe(false);
  });

  it("keeps the 225 °C from a Creality K3 project, whose four toolheads each have one value per filament", async () => {
    const { output, report } = await convert(readFixture("sources/creality-print-7.3.1.6378-k3.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    expect(settings.nozzle_temperature).toEqual(Array(8).fill("225"));
    expect(report.nozzle).toEqual({ choice: "0.4", size: "0.4", sourceSizes: ["0.4"] });
  });

  it("keeps QIDI Studio's 225 °C edit on all four filaments, which share one preset", async () => {
    // QIDI Studio stores one value per filament; the U1's file has two (standard nozzle, then high flow).
    const { output } = await convert(readFixture("sources/qidi-studio-2.7.2.73-scene.3mf"), { profiles: testProfileSource() });
    const settings = settingsOf(unzipSync(output));
    expect(settings.nozzle_temperature).toEqual(Array(8).fill("225"));
    expect(settings.nozzle_temperature_initial_layer).toEqual(Array(8).fill("225"));
  });
});

describe("a per-object override", () => {
  it("keeps the Cube's 4 wall loops and leaves the other objects on the project's 3", async () => {
    const { output } = await convert(readFixture("sources/bambu-studio-2.8.4.57-beta-object-override.3mf"), { profiles: testProfileSource() });
    const after = unzipSync(output);
    const modelSettings = text(after, "Metadata/model_settings.config");
    expect(settingsOf(after).wall_loops).toBe("3");
    expect(objectBlock(modelSettings, "Cube")).toContain('key="wall_loops" value="4"');
    for (const name of ["Cylinder", "Disc", "Cone", "Hexagonal Prism"]) {
      expect(objectBlock(modelSettings, name), name).not.toContain('key="wall_loops"');
    }
  });
});

describe("filament settings in a converted project", () => {
  const index = JSON.parse(readFileSync(join(PROFILES_DATA_DIR, "index.json"), "utf-8")) as { releases: Array<{ version: string }> };

  // Snapmaker Orca writes each filament setting once per filament (twice where it keeps a high-flow value too);
  // one value for several filaments is what a setting missing from the filament template looks like.
  it.each(index.releases.map((r) => r.version))("has a value for every filament, for Snapmaker Orca %s", async (version) => {
    for (const source of SOURCES) {
      const { output } = await convert(readFixture(`sources/${source.file}`), { profiles: testProfileSource(), snapmakerOrcaVersion: version });
      const settings = JSON.parse(new TextDecoder().decode(unzipSync(output)["Metadata/project_settings.config"]!)) as Record<string, unknown>;
      const filaments = (settings.filament_settings_id as string[]).length;
      const short = Object.entries(settings)
        .filter(([key, value]) => SETTINGS_CATALOG[key]?.group === "filament" && Array.isArray(value) && value.length % filaments !== 0)
        .map(([key, value]) => `${key} (${(value as unknown[]).length})`);
      expect(short, `${source.file}, ${filaments} filaments`).toEqual([]);
    }
  });
});
