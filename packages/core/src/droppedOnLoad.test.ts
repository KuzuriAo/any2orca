// SPDX-License-Identifier: MIT
// A setting Snapmaker Orca drops from every file it loads (the ignore set in PrintConfigDef::handle_legacy) keeps the
// U1's value: a creator's value would never take effect. Snapmaker Orca 2.4.2 defines overhang_totally_speed and
// still drops it, so a Bambu Studio project that marks it as changed (as many do, 50 mm/s) mustn't carry it.
import { strFromU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { convert } from "./index.js";
import { readFixture, testProfileSource } from "./test-helpers.js";

const PROJECT_SETTINGS = "Metadata/project_settings.config";
const settingsOf = (output: Uint8Array) => JSON.parse(strFromU8(unzipSync(output)[PROJECT_SETTINGS]!)) as Record<string, unknown>;

/** The Bambu Studio scene with the creator's 100% overhang speed set and marked as changed. */
function withOverhangSpeed(values: string[]): Uint8Array {
  const entries = unzipSync(readFixture("sources/bambu-studio-2.8.4.57-beta.3mf"));
  const settings = JSON.parse(strFromU8(entries[PROJECT_SETTINGS]!)) as Record<string, unknown>;
  const marks = settings.different_settings_to_system as string[];
  settings.overhang_totally_speed = values;
  marks[0] = `${marks[0]};overhang_totally_speed`;
  entries[PROJECT_SETTINGS] = new TextEncoder().encode(JSON.stringify(settings));
  return zipSync(entries);
}

describe("a setting Snapmaker Orca drops when it loads a file", () => {
  it("keeps the U1's value for 2.4.2, whatever the creator set, with no note about its layout", async () => {
    for (const values of [["50", "10"], ["50", "10", "50", "10"]]) {
      const { output, report } = await convert(withOverhangSpeed(values), { profiles: testProfileSource(), explain: true });
      expect(settingsOf(output).overhang_totally_speed, values.join(",")).toEqual(["10", "10"]);
      expect(report.warnings.join("\n")).not.toContain("overhang_totally_speed");
      // "What changed?" lists it with Snapmaker's stock values, as a setting that always keeps the U1's value.
      const group = report.whatChanged.groups.find((g) => g.items.some((i) => i.key === "overhang_totally_speed"));
      expect(group?.reason).toBe("stock");
      expect(group?.items.find((i) => i.key === "overhang_totally_speed")).toMatchObject({ before: values.join(", "), after: "10", note: "always the U1's own value" });
    }
  });

  it("leaves 2.4.1, which doesn't have the setting, as it was", async () => {
    const { output } = await convert(withOverhangSpeed(["50", "10"]), { profiles: testProfileSource(), snapmakerOrcaVersion: "2.4.1" });
    expect(settingsOf(output).overhang_totally_speed).toBeUndefined();
  });
});
