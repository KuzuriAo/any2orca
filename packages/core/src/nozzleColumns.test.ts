// SPDX-License-Identifier: MIT
// Bambu Studio stores print speeds once per nozzle type, and each printer has its own set of types. A setting the
// creator changed must reach the U1's standard value from any of them, not only from the X1C's two columns.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { convert } from "./index.js";
import { readFixture, testReleaseOptions } from "./test-helpers.js";

const PROJECT_SETTINGS = "Metadata/project_settings.config";
const MODEL_SETTINGS = "Metadata/model_settings.config";
const LAYER_RANGES = "Metadata/layer_config_ranges.xml";
type Settings = Record<string, unknown>;

const [STD, HF, E3D, TPU_HF, TPU285] = ["Standard", "High Flow", "E3D High Flow", "TPU High Flow", "TPU285"].map((type) => `Direct Drive ${type}`);
const BOWDEN = ["Bowden Standard", "Bowden High Flow", "Bowden E3D High Flow"];

/** Each printer's columns in Bambu Studio 2.9.2's profiles: one list per nozzle. */
const PRINTERS: Record<string, { fixture: string; nozzles: string[][] }> = {
  X1C: { fixture: "bambu-studio-2.9.1.70.3mf", nozzles: [[STD, HF]] },
  P2S: { fixture: "bambu-studio-2.9.1.70-h2c.3mf", nozzles: [[STD, HF, E3D]] },
  H2S: { fixture: "bambu-studio-2.9.1.70-h2c.3mf", nozzles: [[STD, HF, E3D]] },
  H2D: { fixture: "bambu-studio-2.9.1.70-h2c.3mf", nozzles: [[STD, HF, E3D], [STD, HF, TPU_HF, E3D]] },
  H2C: { fixture: "bambu-studio-2.9.1.70-h2c.3mf", nozzles: [[STD, HF, E3D], [STD, HF]] },
  X2D: { fixture: "bambu-studio-2.9.1.70-x2d.3mf", nozzles: [[STD, HF, E3D], BOWDEN] },
  H3C: { fixture: "bambu-studio-2.9.1.70-h3c.3mf", nozzles: [[STD, HF, TPU285]] },
  P3C: { fixture: "bambu-studio-2.9.1.70-h3c.3mf", nozzles: [[STD, HF, TPU285]] },
};

/** Every speed Bambu Studio stores per nozzle type and the U1 takes from a creator. */
const SPEEDS = [
  "initial_layer_speed", "initial_layer_infill_speed", "outer_wall_speed", "inner_wall_speed", "sparse_infill_speed",
  "internal_solid_infill_speed", "top_surface_speed", "overhang_1_4_speed", "overhang_2_4_speed", "overhang_3_4_speed",
  "overhang_4_4_speed", "bridge_speed", "gap_infill_speed", "support_speed", "support_interface_speed",
];

function edited(fixture: string, edit: (settings: Settings, entries: Record<string, Uint8Array>) => void): Uint8Array {
  const entries = unzipSync(readFixture(`sources/${fixture}`));
  const settings = JSON.parse(strFromU8(entries[PROJECT_SETTINGS]!)) as Settings;
  edit(settings, entries);
  entries[PROJECT_SETTINGS] = strToU8(JSON.stringify(settings));
  return zipSync(entries);
}

const mark = (settings: Settings, keys: string[]) => {
  const marks = settings.different_settings_to_system as string[];
  marks[0] = [...marks[0]!.split(";").filter(Boolean), ...keys].join(";");
};

async function converted(input: Uint8Array) {
  const { output, report } = await convert(input, testReleaseOptions());
  const entries = unzipSync(output);
  return { entries, report, settings: JSON.parse(strFromU8(entries[PROJECT_SETTINGS]!)) as Settings };
}

describe("a print setting changed on the standard nozzle", () => {
  it.each(Object.keys(PRINTERS))("reaches the U1's standard value from a %s", async (printer) => {
    const { fixture, nozzles } = PRINTERS[printer]!;
    const columns = nozzles.flat();
    const input = edited(fixture, (settings) => {
      settings.printer_model = `Bambu Lab ${printer}`;
      settings.nozzle_diameter = nozzles.map(() => "0.4");
      settings.nozzle_volume_type = nozzles.map(() => "Standard");
      settings.print_extruder_id = nozzles.flatMap((own, i) => own.map(() => String(i + 1)));
      settings.print_extruder_variant = columns;
      for (const [i, key] of SPEEDS.entries()) settings[key] = columns.map((name) => (name === STD ? String(41 + i) : name === HF ? "150" : "160"));
      settings.enable_overhang_speed = columns.map((name) => (name === STD ? "0" : "1"));
      settings.small_perimeter_speed = columns.map((name) => (name === STD ? "41%" : "50%"));
      settings.outer_wall_acceleration = columns.map((name) => (name === STD ? "1500" : "4000"));
      mark(settings, [...SPEEDS, "enable_overhang_speed", "small_perimeter_speed", "outer_wall_acceleration"]);
    });
    const { settings, report } = await converted(input);
    for (const [i, key] of SPEEDS.entries()) expect(settings[key], key).toEqual([String(41 + i), "150"]);
    expect(settings.enable_overhang_speed).toEqual(["0", "1"]);
    expect(settings.small_perimeter_speed).toEqual(["41%", "50%"]);
    expect(settings.outer_wall_acceleration).toEqual(["1500", "1500"]);
    expect(report.warnings.join("\n")).not.toMatch(/don't fit the U1's layout|differs between/);
  });

  it("is the lower one, with a note, when an H2C's two nozzles have different values", async () => {
    const input = edited("bambu-studio-2.9.1.70-h2c.3mf", (settings) => {
      settings.outer_wall_speed = ["80", "150", "160", "50", "150"];
      mark(settings, ["outer_wall_speed"]);
    });
    const { settings, report } = await converted(input);
    expect(settings.outer_wall_speed).toEqual(["50", "150"]);
    expect(report.warnings.join("\n")).toContain("outer_wall_speed differs between the source printer's two nozzles");
  });
});

describe("a project whose first filament has fewer values than the others", () => {
  /** Drops a filament's values for every nozzle type `keep` refuses, as a preset with fewer types is stored. */
  function trim(settings: Settings, filament: string, keep: (variant: string) => boolean): void {
    const owners = settings.filament_self_index as string[];
    const variants = settings.filament_extruder_variant as string[];
    const kept = owners.map((owner, i) => owner !== filament || keep(variants[i]!));
    for (const [key, value] of Object.entries(settings)) if (Array.isArray(value) && value.length === kept.length) settings[key] = value.filter((_, i) => kept[i]);
  }

  it("reads the print settings from their own columns, not at the filament's position", async () => {
    const input = edited("bambu-studio-2.9.1.70-h3c.3mf", (settings) => {
      trim(settings, "1", (variant) => variant === STD);
      settings.nozzle_volume_type = ["High Flow"];
      settings.outer_wall_acceleration = ["4000", "3000", "1500"];
    });
    expect((await converted(input)).settings.outer_wall_acceleration).toEqual(["3000", "3000"]);
  });

  it("gives each filament of an X2D its own temperature", async () => {
    const input = edited("bambu-studio-2.9.1.70-x2d.3mf", (settings) => {
      trim(settings, "3", (variant) => variant.endsWith(" Standard"));
      settings.nozzle_temperature = (settings.filament_self_index as string[]).map((owner) => `21${owner}`);
    });
    expect((await converted(input)).settings.nozzle_temperature).toEqual(["211", "211", "212", "212", "213", "213", "214", "214"]);
  });
});

describe("a speed set for one object or a height range", () => {
  it("is kept when it's set only for an H2C's second nozzle", async () => {
    const input = edited("bambu-studio-2.9.1.70-h2c.3mf", (_, entries) => {
      const model = strFromU8(entries[MODEL_SETTINGS]!);
      entries[MODEL_SETTINGS] = strToU8(model.replace(/<object id="\d+">\r?\n/, (tag) => `${tag}    <metadata key="outer_wall_speed" value="nil,nil,nil,50,nil"/>\n`));
    });
    expect(strFromU8((await converted(input)).entries[MODEL_SETTINGS]!)).toContain('<metadata key="outer_wall_speed" value="50"/>');
  });

  it("carries no nil into a height range, which Snapmaker Orca 2.4.0 refuses", async () => {
    const input = edited("bambu-studio-2.9.1.70-h3c.3mf", (_, entries) => {
      entries[LAYER_RANGES] = strToU8(
        '<?xml version="1.0" encoding="utf-8"?>\n<objects>\n <object id="1">\n  <range min_z="1" max_z="3">\n   <option opt_key="layer_height">0.2</option>\n   <option opt_key="outer_wall_speed">50,nil,nil</option>\n  </range>\n </object>\n</objects>\n',
      );
    });
    const ranges = strFromU8((await converted(input)).entries[LAYER_RANGES]!);
    expect(ranges).toContain('<option opt_key="outer_wall_speed">50</option>');
    expect(ranges).not.toContain("nil");
  });
});
