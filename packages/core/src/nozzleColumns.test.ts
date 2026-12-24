// SPDX-License-Identifier: MIT
// Bambu Studio stores print speeds once per nozzle type, and each printer has its own set of types. A setting the
// creator changed must reach the U1's standard value from any of them, not only from the X1C's two columns.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { convert, type ConvertOptions } from "./index.js";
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

async function converted(input: Uint8Array, options: Partial<ConvertOptions> = {}) {
  const { output, report } = await convert(input, { ...testReleaseOptions(), ...options });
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

// A file is set up for standard toolheads whatever the creator printed with. Snapmaker's stock values on this profile:
// outer wall 200 (high flow 500), the steepest overhangs 10, inner wall 300 (high flow 600).
describe("speeds a creator changed, by the nozzle they printed with and the U1's toolheads", () => {
  const STANDARD_PROFILE = { profileId: "snapmaker-u1-0.4-standard" };
  const LIBER = { ...STANDARD_PROFILE, highFlowHotends: true };
  const NOTE = "If your U1 has the Liber High Flow Hotend, choose its toolheads and convert again";

  /** A project printed with one nozzle type: `values` are [Standard, High Flow], and every key is marked as changed. */
  function printedWith(type: string, values: Record<string, [string, string]>, fixture = "bambu-studio-2.9.1.70.3mf"): Uint8Array {
    return edited(fixture, (settings) => {
      const columns = settings.print_extruder_variant as string[];
      settings.nozzle_volume_type = (settings.nozzle_diameter as string[]).map(() => type);
      for (const [key, [standard, highFlow]] of Object.entries(values)) settings[key] = columns.map((name) => (name === `Direct Drive ${type}` && name !== STD ? highFlow : name === STD ? standard : "123"));
      settings.filament_max_volumetric_speed = (settings.filament_extruder_variant as string[]).map((name) => (name === STD ? "16" : "25"));
      mark(settings, Object.keys(values));
    });
  }
  const notes = (report: { warnings: string[] }) => report.warnings.join("\n");

  const SLOW_ON_STANDARD: Record<string, [string, string]> = { outer_wall_speed: ["50", "350"], overhang_4_4_speed: ["50", "8"] };
  const SLOW_ON_HIGH_FLOW: Record<string, [string, string]> = { outer_wall_speed: ["200", "50"], overhang_4_4_speed: ["10", "50"] };

  it("printed with a standard nozzle: the creator's speeds, on a standard toolhead and on a Liber one", async () => {
    const input = printedWith("Standard", SLOW_ON_STANDARD);
    const standard = await converted(input, STANDARD_PROFILE);
    expect((standard.settings.outer_wall_speed as string[])[0]).toBe("50");
    expect((standard.settings.overhang_4_4_speed as string[])[0]).toBe("50");
    const liber = await converted(input, LIBER);
    expect(liber.settings.outer_wall_speed).toEqual(["50", "50"]);
    expect(liber.settings.overhang_4_4_speed).toEqual(["50", "50"]);
    expect(notes(standard.report) + notes(liber.report)).not.toContain(NOTE);
  });

  it.each([
    ["High Flow", "bambu-studio-2.9.1.70.3mf"],
    ["High Flow", "bambu-studio-2.9.1.70-h2c.3mf"],
    ["High Flow", "bambu-studio-2.9.1.70-h3c.3mf"],
  ])("printed with a %s nozzle (%s): a slower speed reaches a standard toolhead, a faster one only a Liber", async (type, fixture) => {
    const input = printedWith(type, SLOW_ON_HIGH_FLOW, fixture);
    const standard = await converted(input, STANDARD_PROFILE);
    expect(standard.settings.outer_wall_speed).toEqual(["50", "50"]);
    expect(standard.settings.overhang_4_4_speed).toEqual(["10", "50"]);
    expect(notes(standard.report)).toContain(`${NOTE} to use the speeds the creator set for a high-flow nozzle: 75% overhang (50). They're faster than Snapmaker's stock speeds for a standard hotend, so standard toolheads don't get them`);
    const liber = await converted(input, LIBER);
    expect(liber.settings.outer_wall_speed).toEqual(["50", "50"]);
    expect(liber.settings.overhang_4_4_speed).toEqual(["10", "50"]);
    expect(notes(liber.report)).not.toContain(NOTE);
  });

  /** An H3C project whose rack holds both types, each plate printing its filaments on `types` (Bambu Studio's numbers). */
  const onRack = (types: string, values: Record<string, [string, string]>) =>
    edited("bambu-studio-2.9.1.70-h3c.3mf", (settings, entries) => {
      expect(settings.nozzle_volume_type).toEqual(["Hybrid"]);
      for (const [key, [standard, highFlow]] of Object.entries(values)) settings[key] = [standard, highFlow, "123"];
      mark(settings, Object.keys(values));
      const plates = strFromU8(entries[MODEL_SETTINGS]!);
      const line = `<metadata key="filament_maps" value="1 1 1 1"/>\n    <metadata key="filament_volume_maps" value="${types}"/>`;
      entries[MODEL_SETTINGS] = strToU8(plates.replace(/<metadata key="filament_map_mode"[^>]*>/g, `$&\n    ${line}`));
    });

  it("printed from an H3C's rack: the type its filaments print on counts, whatever else is in the rack", async () => {
    const highFlow = await converted(onRack("1 1 1 1", SLOW_ON_HIGH_FLOW), STANDARD_PROFILE);
    expect(highFlow.settings.outer_wall_speed).toEqual(["50", "50"]);
    expect(highFlow.settings.overhang_4_4_speed).toEqual(["10", "50"]);
    expect(notes(highFlow.report)).toContain(NOTE);

    const standard = await converted(onRack("0 0 0 0", SLOW_ON_STANDARD), LIBER);
    expect(standard.settings.outer_wall_speed).toEqual(["50", "50"]);
    expect(standard.settings.overhang_4_4_speed).toEqual(["50", "50"]);

    const both = await converted(onRack("0 1 0 1", { outer_wall_speed: ["120", "80"], overhang_4_4_speed: ["40", "8"] }), LIBER);
    expect(both.settings.outer_wall_speed).toEqual(["120", "80"]);
    expect(both.settings.overhang_4_4_speed).toEqual(["40", "8"]);
  });

  it("reads one object's speed from an H3C's rack by the same rule", async () => {
    const input = edited("bambu-studio-2.9.1.70-h3c.3mf", (settings, entries) => {
      settings.filament_volume_map = ["1", "1", "1", "1"];
      const text = strFromU8(entries[MODEL_SETTINGS]!);
      entries[MODEL_SETTINGS] = strToU8(text.replace(/<object id="\d+">/, `$&\n    <metadata key="outer_wall_speed" value="nil,45,nil"/>`));
    });
    const { entries } = await converted(input, STANDARD_PROFILE);
    expect(strFromU8(entries[MODEL_SETTINGS]!)).toContain('key="outer_wall_speed" value="45"');
  });

  it("printed with an E3D high-flow nozzle: that nozzle's own column counts, not Bambu's", async () => {
    const input = edited("bambu-studio-2.9.1.70-h2c.3mf", (settings) => {
      settings.nozzle_diameter = ["0.4"];
      settings.print_extruder_id = ["1", "1", "1"];
      settings.print_extruder_variant = [STD, HF, E3D];
      settings.nozzle_volume_type = ["E3D High Flow"];
      settings.outer_wall_speed = ["200", "350", "70"];
      mark(settings, ["outer_wall_speed"]);
    });
    expect((await converted(input, LIBER)).settings.outer_wall_speed).toEqual(["70", "70"]);
  });

  it("gives only the toolheads marked as Liber the filaments' high-flow values", async () => {
    const { settings } = await converted(printedWith("High Flow", { outer_wall_speed: ["200", "400"] }), { ...STANDARD_PROFILE, highFlowHotends: [true, false, false, false] });
    expect(settings.outer_wall_speed).toEqual(["200", "400"]);
    expect(settings.process_flow_support).toEqual(["standard", "high_flow"]);
    expect(settings.filament_volume_type).toEqual(["high_flow", "standard", "standard", "standard"]);
    expect((settings.filament_max_volumetric_speed as string[]).slice(0, 4)).toEqual(["16", "25", "16", "25"]);
  });

  it("keeps Snapmaker's stock speeds where the creator changed nothing, however slow their printer's own are", async () => {
    const input = edited("bambu-studio-2.9.1.70.3mf", (settings) => {
      settings.nozzle_volume_type = ["High Flow"];
      settings.outer_wall_speed = ["60", "60"];
    });
    expect((await converted(input, STANDARD_PROFILE)).settings.outer_wall_speed).toEqual(["200", "500"]);
  });

  it("carries a creator's faster speed from a standard nozzle as before", async () => {
    expect(((await converted(printedWith("Standard", { outer_wall_speed: ["300", "350"] }), STANDARD_PROFILE)).settings.outer_wall_speed as string[])[0]).toBe("300");
  });

  it("gives each hotend type its own nozzle's values when one is standard and one high flow", async () => {
    const input = edited("bambu-studio-2.9.1.70-h2c.3mf", (settings) => {
      settings.nozzle_volume_type = ["Standard", "High Flow"];
      settings.outer_wall_speed = ["120", "350", "350", "30", "80"]; // Standard, High Flow, E3D; Standard, High Flow
      settings.overhang_4_4_speed = ["40", "5", "5", "5", "60"];
      mark(settings, ["outer_wall_speed", "overhang_4_4_speed"]);
    });
    const { settings } = await converted(input, LIBER);
    expect(settings.outer_wall_speed).toEqual(["120", "80"]);
    expect(settings.overhang_4_4_speed).toEqual(["40", "60"]);
    // The faster of the two stays off standard toolheads, and is still offered.
    const standard = await converted(input, STANDARD_PROFILE);
    expect((standard.settings.overhang_4_4_speed as string[])[0]).toBe("40");
    expect(notes(standard.report)).toContain(`${NOTE} to use the speeds the creator set for a high-flow nozzle: 75% overhang (60).`);
  });

  it("writes both values on a profile with no high-flow speeds of its own, so a Liber toolhead gets the creator's", async () => {
    const finer = { profileId: "snapmaker-u1-0.4-0.20hq" };
    const { settings, report } = await converted(printedWith("High Flow", { outer_wall_speed: ["200", "300"] }), { ...finer, highFlowHotends: true });
    const [standard, highFlow] = settings.outer_wall_speed as string[];
    expect(Number(standard)).toBeLessThan(200);
    expect(highFlow).toBe("300");
    expect(settings.process_flow_support).toEqual(["standard", "high_flow"]);
    expect(settings.inner_wall_speed).toEqual([(settings.inner_wall_speed as string[])[0], (settings.inner_wall_speed as string[])[0]]);
    expect(notes(report)).toContain("so it uses its normal speeds, except those the creator set for a high-flow nozzle");
    const plain = await converted(printedWith("Standard", { outer_wall_speed: ["150", "300"] }), { ...finer, highFlowHotends: true });
    expect(plain.settings.process_flow_support).toEqual(["standard", "standard"]);
  });

  it("lets the user's own choice replace the creator's on every toolhead", async () => {
    const input = printedWith("High Flow", { outer_wall_speed: ["200", "350"], overhang_4_4_speed: ["10", "50"] });
    const stock = await converted(input, { ...LIBER, aboveStock: { stock: ["outer_wall_speed", "overhang_4_4_speed"] } });
    expect(stock.settings.outer_wall_speed).toEqual(["200", "500"]);
    expect(stock.settings.overhang_4_4_speed).toEqual(["10", "10"]);
    const none = await converted(input, { ...STANDARD_PROFILE, aboveStock: { stock: ["outer_wall_speed", "overhang_4_4_speed"] } });
    expect(notes(none.report)).not.toContain(NOTE);
  });

  it("uses a preset's value on every toolhead", async () => {
    const preset = {
      name: "Slower overhangs",
      base: STANDARD_PROFILE.profileId,
      baseInferred: false,
      catalog: { version: "test", tracks: "Snapmaker Orca 2.4.3" },
      changes: { overhang_4_4_speed: "25" },
      created: "2026-01-01",
    };
    for (const type of ["Standard", "High Flow"]) {
      const { settings, report } = await converted(printedWith(type, { overhang_4_4_speed: ["15", "50"] }), { preset, highFlowHotends: true });
      expect(settings.overhang_4_4_speed, type).toEqual(["25", "25"]);
      expect(notes(report)).not.toContain(NOTE);
    }
  });

  it("says in What changed which value a standard hotend doesn't get", async () => {
    const { report } = await converted(printedWith("High Flow", { outer_wall_speed: ["200", "300"] }), { ...STANDARD_PROFILE, explain: true });
    const item = report.whatChanged?.groups.flatMap((group) => group.items).find((i) => i.key === "outer_wall_speed");
    expect(item).toMatchObject({ before: "200, 500", after: "200, 300", note: "set for a high-flow nozzle; a standard hotend doesn't get the faster value" });
    expect(item).not.toHaveProperty("alternative");
  });

  it("reads a speed set for one object, or a height range, by the same rule", async () => {
    const withObject = (type: string, value: string) =>
      edited("bambu-studio-2.9.1.70.3mf", (settings, entries) => {
        settings.nozzle_volume_type = [type];
        const model = strFromU8(entries[MODEL_SETTINGS]!);
        entries[MODEL_SETTINGS] = strToU8(model.replace(/<object id="\d+">\r?\n/, (tag) => `${tag}    <metadata key="outer_wall_speed" value="${value}"/>\n`));
        entries[LAYER_RANGES] = strToU8(`<objects>\n <object id="1">\n  <range min_z="1" max_z="3">\n   <option opt_key="outer_wall_speed">${value}</option>\n  </range>\n </object>\n</objects>\n`);
      });
    const speeds = async (type: string, value: string, options: Partial<ConvertOptions>) => {
      const { entries } = await converted(withObject(type, value), options);
      const object = /key="outer_wall_speed" value="([^"]*)"/.exec(strFromU8(entries[MODEL_SETTINGS]!))?.[1];
      expect(/opt_key="outer_wall_speed">([^<]*)</.exec(strFromU8(entries[LAYER_RANGES]!))?.[1]).toBe(object);
      return object;
    };
    expect(await speeds("High Flow", "nil,50", STANDARD_PROFILE), "slower: every toolhead").toBe("50");
    expect(await speeds("High Flow", "nil,300", LIBER), "faster: only a Liber").toBe("200,300");
    expect(await speeds("Standard", "50,nil", LIBER)).toBe("50");
    expect(await speeds("Standard", "50,350", LIBER), "the creator's own speed on both").toBe("50");
    expect(await speeds("Standard", "50,350", STANDARD_PROFILE)).toBe("50,350");
    expect(await speeds("Standard", "nil,50", STANDARD_PROFILE), "a nozzle the creator didn't use").toBeUndefined();
  });
});
