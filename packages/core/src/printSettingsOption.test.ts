// SPDX-License-Identifier: MIT
// The `printSettings` option and the note for a file that marks none of its print settings as changed
// (engine/filePrintSettings.ts). The OrcaSlicer fixtures are the scene saved again in OrcaSlicer 2.5.3, which marks
// nothing it loaded from the Bambu Studio file (test-fixtures/sources/README.md).
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli, type CliIo } from "./cli/main.js";
import { SETTINGS_CATALOG } from "./diff/settingsCatalog.js";
import { buildProjectSettings } from "./engine/buildProjectSettings.js";
import { FILE_PRINT_SETTING_KEYS, filePrintSettingKeys, quotableValue, settingName } from "./engine/filePrintSettings.js";
import { ALWAYS_TRANSFER_KEYS, BLOCKLIST, MIN_COMPARISON_KEYS, U1_VALUE_KEYS } from "./engine/policy.js";
import { convert, type ConvertOptions } from "./project.js";
import { decodeStamp, STAMP_PATH } from "./stamp.js";
import { readFixture, testProfileSource } from "./test-helpers.js";

const settingsOf = (output: Uint8Array) => JSON.parse(strFromU8(unzipSync(output)["Metadata/project_settings.config"]!)) as Record<string, unknown>;

describe("the settings printSettings: \"file\" may take", () => {
  it("are the creator's choices of how to print: walls, shells, infill, seams, supports, ironing, fuzzy skin", () => {
    for (const key of ["wall_loops", "top_surface_pattern", "bottom_shell_layers", "sparse_infill_pattern", "seam_position", "enable_support", "support_type", "ironing_type", "fuzzy_skin", "brim_width", "spiral_mode"]) {
      expect(FILE_PRINT_SETTING_KEYS, key).toContain(key);
    }
  });

  it("are print settings from Snapmaker Orca's Quality, Strength, Support and Others pages only", () => {
    for (const key of FILE_PRINT_SETTING_KEYS) {
      const info = SETTINGS_CATALOG[key]!;
      expect(info.group, key).toBe("print");
      expect(["Quality", "Strength", "Support", "Others"], key).toContain(info.page);
    }
  });

  it("leave out speeds, accelerations, jerk, the layer height, G-code output and every setting with a rule of its own", () => {
    const own = new Set([...BLOCKLIST, ...U1_VALUE_KEYS, ...MIN_COMPARISON_KEYS, ...ALWAYS_TRANSFER_KEYS]);
    for (const key of FILE_PRINT_SETTING_KEYS) {
      expect(key).not.toMatch(/_speed$|_acceleration$|_jerk$/);
      expect(own.has(key), key).toBe(false);
      expect(SETTINGS_CATALOG[key]!.section, key).not.toBe("G-code output");
    }
    for (const key of ["layer_height", "timelapse_type", "exclude_object", "gcode_label_objects", "print_sequence", "sparse_infill_density", "brim_type", "skirt_speed", "outer_wall_speed", "prime_tower_width", "wipe_tower_x", "curr_bed_type", "nozzle_height", "post_process", "filename_format"]) {
      expect(FILE_PRINT_SETTING_KEYS, key).not.toContain(key);
    }
  });

  it("take line widths only when the nozzle size stays the same", () => {
    expect(FILE_PRINT_SETTING_KEYS).toContain("outer_wall_line_width");
    expect(filePrintSettingKeys(true).has("outer_wall_line_width")).toBe(true);
    expect(filePrintSettingKeys(false).has("outer_wall_line_width")).toBe(false);
    expect(filePrintSettingKeys(false).has("wall_loops")).toBe(true);
  });
});

describe("how a note quotes a setting", () => {
  it("shows numbers, percentages, on/off and Snapmaker Orca's own choices by the names it shows, and nothing else from a file", () => {
    expect(quotableValue("wall_loops", "3")).toBe("3");
    expect(quotableValue("seam_gap", "10%")).toBe("10%");
    expect(quotableValue("spiral_mode", "1")).toBe("on");
    expect(quotableValue("top_surface_pattern", "concentric")).toBe("Concentric");
    expect(quotableValue("top_surface_pattern", "monotonicline")).toBe("Monotonic line");
    expect(quotableValue("top_surface_pattern", ["concentric", "x"])).toBe("Concentric");
    for (const [key, value] of [
      ["top_surface_pattern", "My House.3mf"],
      ["wall_loops", "../../private/thing"],
      ["wall_loops", "3".repeat(40)],
      ["spiral_mode", "yes"],
      ["post_process", "rm -rf /"],
      ["not_a_setting", "1"],
      ["wall_loops", { x: 1 }],
      ["wall_loops", null],
    ] as const) {
      expect(quotableValue(key, value), `${key}=${String(value)}`).toBeNull();
    }
  });

  it("names a setting in Snapmaker Orca's own words, with what it belongs to where the label alone doesn't say", () => {
    expect(settingName("wall_loops")).toBe("wall loops");
    expect(settingName("support_type")).toBe("support type");
    expect(settingName("ironing_type")).toBe("ironing type");
    expect(settingName("not_a_setting")).toBe("not_a_setting");
  });
});

describe("buildProjectSettings with the file's print settings", () => {
  const keys = new Set(["wall_loops", "top_surface_pattern"]);
  const marked = (list: string) => ({ different_settings_to_system: [list, "", ""] });
  const baseline = { wall_loops: "2", top_surface_pattern: "monotonicline", outer_wall_speed: ["200"], nozzle_height: "2.5", ...marked("") };

  it("takes an unmarked creator's choice when asked, and never an unmarked speed or machine setting", () => {
    const warnings: string[] = [];
    const source = { wall_loops: "3", top_surface_pattern: "concentric", outer_wall_speed: ["350"], nozzle_height: "4.2", ...marked("") };
    const result = buildProjectSettings(baseline, source, null, new Set(["nozzle_height"]), new Set(), new Set(), warnings, undefined, { keys, carry: true, unmarked: true });
    expect(result.newSettings.wall_loops).toBe("3");
    expect(result.newSettings.top_surface_pattern).toBe("concentric");
    expect(result.newSettings.outer_wall_speed).toEqual(["200"]);
    expect(result.newSettings.nozzle_height).toBe("2.5");
    expect(result.keptFromFile.map(([k]) => k).sort()).toEqual(["top_surface_pattern", "wall_loops"]);
    expect(warnings).toEqual(["  WARN: Kept 2 of this file's print settings that weren't marked as changed, such as wall loops (3) and top surface pattern (Concentric)."]);
  });

  it("keeps the U1's values when not asked, and the note names what was replaced", () => {
    const warnings: string[] = [];
    const source = { wall_loops: "3", top_surface_pattern: "concentric", ...marked("") };
    const result = buildProjectSettings(baseline, source, null, new Set(), new Set(), new Set(), warnings, undefined, { keys, carry: false, unmarked: true });
    expect(result.newSettings.wall_loops).toBe("2");
    expect(result.keptFromFile).toEqual([]);
    expect(warnings).toEqual([
      `  WARN: This project was saved again in a second slicer that doesn't mark the creator's print settings as changed, so Snapmaker's tuned values were used for them: wall loops 3 → 2 and top surface pattern "Concentric" → "Monotonic line". To keep the file's own values, convert with "Keep this file's print settings" on.`,
    ]);
  });

  it("names only what a re-saved file doesn't mark, when it was edited after it was opened", () => {
    const warnings: string[] = [];
    const source = { wall_loops: "4", top_surface_pattern: "concentric", ...marked("wall_loops") };
    const result = buildProjectSettings(baseline, source, null, new Set(), new Set(), new Set(), warnings, undefined, { keys, carry: false, unmarked: true });
    expect(result.newSettings.wall_loops).toBe("4");
    expect(warnings).toEqual([expect.stringContaining('used for them: top surface pattern "Concentric" → "Monotonic line". To keep')]);
  });

  it("says nothing new for a file that marks what its creator changed", () => {
    const warnings: string[] = [];
    const source = { wall_loops: "3", top_surface_pattern: "concentric", ...marked("wall_loops") };
    const result = buildProjectSettings(baseline, source, null, new Set(), new Set(), new Set(), warnings, undefined, { keys, carry: false, unmarked: false });
    expect(result.newSettings.wall_loops).toBe("3");
    expect(result.newSettings.top_surface_pattern).toBe("monotonicline");
    expect(warnings).toEqual([]);
  });

  it("keeps the old note for a file that marks nothing and carries nothing, and gives an ordinary file no new note", () => {
    const warnings: string[] = [];
    buildProjectSettings(baseline, { wall_loops: "2", top_surface_pattern: "monotonicline", ...marked("") }, null, new Set(), new Set(), new Set(), warnings, undefined, { keys, carry: false, unmarked: false });
    expect(warnings).toEqual([expect.stringContaining("No changed print settings were marked in this file.")]);
    // A file that wasn't saved again that way, whose values differ from the U1's: they're its printer's own preset.
    const ordinary: string[] = [];
    const result = buildProjectSettings(baseline, { wall_loops: "3", top_surface_pattern: "concentric", ...marked("") }, null, new Set(), new Set(), new Set(), ordinary, undefined, { keys, carry: false, unmarked: false });
    expect(result.newSettings.wall_loops).toBe("2");
    expect(ordinary.join("\n")).not.toContain("saved again");
  });

  it("keeps nothing more on a file that wasn't saved again that way, and says so", () => {
    const warnings: string[] = [];
    const source = { wall_loops: "3", top_surface_pattern: "concentric", ...marked("") };
    const result = buildProjectSettings(baseline, source, null, new Set(), new Set(), new Set(), warnings, undefined, { keys, carry: true, unmarked: false });
    expect(result.newSettings.wall_loops).toBe("2");
    expect(result.keptFromFile).toEqual([]);
    expect(warnings[0]).toBe(
      `  WARN: "Keep this file's print settings" changed nothing: it applies only to a project saved again in a second slicer that left the creator's print settings unmarked, and this one wasn't.`,
    );
  });

  it("doesn't count a value Snapmaker Orca doesn't offer as one the option could keep, and the option refuses it", () => {
    const noted: string[] = [];
    buildProjectSettings(baseline, { top_surface_pattern: "made_up", ...marked("") }, null, new Set(), new Set(), new Set(), noted, undefined, { keys, carry: false, unmarked: true });
    expect(noted.join("\n")).not.toContain("made_up");
    const kept: string[] = [];
    const result = buildProjectSettings(baseline, { top_surface_pattern: "made_up", ...marked("") }, null, new Set(), new Set(), new Set(), kept, undefined, { keys, carry: true, unmarked: true });
    expect(result.newSettings.top_surface_pattern).toBe("monotonicline");
    expect(kept.some((w) => w.includes("isn't one of Snapmaker Orca's choices"))).toBe(true);
  });
});

describe("convert() with printSettings", () => {
  const reset = () => readFixture("sources/orcaslicer-2.5.3-reset.3mf");

  it('refuses a value other than "changed" or "file"', async () => {
    for (const bad of ["all", "", 1, true, {}, "FILE"]) {
      const options = { profiles: testProfileSource(), printSettings: bad } as unknown as ConvertOptions;
      await expect(convert(reset(), options), String(bad)).rejects.toThrow(/`printSettings` option must be "changed" or "file"/);
    }
  });

  it('"changed" is the default: the same file, and the note on a re-saved project', async () => {
    const plain = await convert(reset(), { profiles: testProfileSource(), stamp: false });
    const changed = await convert(reset(), { profiles: testProfileSource(), stamp: false, printSettings: "changed" });
    expect(changed.output).toEqual(plain.output);
    expect(settingsOf(plain.output).wall_loops).toBe("2");
    const note = plain.report.notes.find((n) => n.text.startsWith("This project was saved again in a second slicer"));
    expect(note?.topic).toBe("settings");
    expect(note?.text).toContain('wall loops 3 → 2, top surface pattern "Concentric" → "Monotonic line", sparse infill pattern "Gyroid" → "Grid", and ');
  });

  it('"file" keeps the creator\'s values, credits them to the user\'s choice, and records it in the stamp', async () => {
    const { output, report } = await convert(reset(), { profiles: testProfileSource(), printSettings: "file", explain: true });
    const settings = settingsOf(output);
    expect(settings.wall_loops).toBe("3");
    expect(settings.top_surface_pattern).toBe("concentric");
    // Snapmaker Orca keeps a value the file lists; every key the conversion writes is listed.
    expect(String((settings.different_settings_to_system as string[])[0]).split(";")).toContain("top_surface_pattern");
    expect(decodeStamp(unzipSync(output)[STAMP_PATH])?.options.printSettings).toBe("file");
    const group = report.whatChanged.groups.find((g) => g.items.some((i) => i.key === "wall_loops"));
    expect(group?.reason).toBe("yours");
    expect(group?.items.find((i) => i.key === "wall_loops")?.note).toBe("you chose to keep this file's print settings");
  });

  it("leaves the stamp without the field by default", async () => {
    const { output } = await convert(reset(), { profiles: testProfileSource() });
    expect(decodeStamp(unzipSync(output)[STAMP_PATH])?.options).not.toHaveProperty("printSettings");
  });

  it("leaves line widths alone when the file is converted for another nozzle size", async () => {
    const same = settingsOf((await convert(reset(), { profiles: testProfileSource(), printSettings: "file" })).output);
    const other = settingsOf((await convert(reset(), { profiles: testProfileSource(), printSettings: "file", nozzle: "0.6" })).output);
    const stock06 = settingsOf((await convert(reset(), { profiles: testProfileSource(), nozzle: "0.6" })).output);
    expect(same.skin_infill_line_width).toBe("0.45");
    expect(other.skin_infill_line_width).toEqual(stock06.skin_infill_line_width);
    expect(other.wall_loops).toBe("3");
  });
});

describe("any2orca convert --print-settings", () => {
  let dir: string;
  let input: string;
  let lines: string[];
  let errors: string[];
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  const io = (): CliIo => ({
    env: { NO_UPDATE_NOTIFIER: "1", ANY2ORCA_CONFIG_DIR: join(dir, "config") },
    isTTY: false,
    out: (line: string) => lines.push(line),
    err: (line: string) => errors.push(line),
  });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "any2orca-print-settings-"));
    input = join(dir, "model.3mf");
    copyFileSync(new URL("./test-fixtures/sources/orcaslicer-2.5.3-reset.3mf", import.meta.url), input);
    lines = [];
    errors = [];
    logSpy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
    errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(" ")));
  });

  afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  });

  const converted = () => settingsOf(new Uint8Array(readFileSync(join(dir, "model_U1.3mf"))));

  it("file keeps the file's print settings and says so", async () => {
    expect(await runCli(["convert", input, "--print-settings", "file"], io())).toBe(0);
    expect(converted().top_surface_pattern).toBe("concentric");
    expect(lines.join("\n")).toMatch(/Kept \d+ of this file's print settings that weren't marked as changed/);
  });

  it("changed is the default, and the note says what the option would keep", async () => {
    expect(await runCli(["convert", input, "--print-settings", "changed"], io())).toBe(0);
    expect(converted().top_surface_pattern).toBe("monotonicline");
    expect(lines.join("\n")).toContain('convert with "Keep this file\'s print settings" on');
  });

  it("refuses anything else before converting", async () => {
    expect(await runCli(["convert", input, "--print-settings", "everything"], io())).not.toBe(0);
    expect(errors.join("\n")).toContain('--print-settings must be "changed" or "file", got "everything"');
  });
});
