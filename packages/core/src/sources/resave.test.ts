// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { openProject } from "../project.js";
import { readFixture } from "../test-helpers.js";
import { printSettingsUnmarked } from "./resave.js";

const TAG = '<?xml version="1.0"?>\n<model>\n <metadata name="Application">BambuStudio-02.08.01.55</metadata>\n <metadata name="OrcaSlicer">2.5.3</metadata>\n';
const PLAIN = '<?xml version="1.0"?>\n<model>\n <metadata name="Application">BambuStudio-02.08.04.57</metadata>\n';

describe("printSettingsUnmarked", () => {
  it("needs both traces: OrcaSlicer's tag and a print preset named after the file it loaded", () => {
    expect(printSettingsUnmarked({ print_settings_id: "0.20mm Standard @BBL X1C(model.3mf)" }, TAG)).toBe(true);
    expect(printSettingsUnmarked({ print_settings_id: "0.20mm Standard @BBL X1C(a.3mf)(a.3mf)" }, TAG)).toBe(true);
    // Bambu Studio names an edited preset after the file and keeps its marks; it writes no OrcaSlicer tag.
    expect(printSettingsUnmarked({ print_settings_id: "0.20mm Standard @BBL X1C(model.3mf)" }, PLAIN)).toBe(false);
    // The slicers built on OrcaSlicer write the tag in their own projects, with plain preset names.
    expect(printSettingsUnmarked({ print_settings_id: "0.20mm Standard @FF C5" }, TAG)).toBe(false);
    expect(printSettingsUnmarked({}, TAG)).toBe(false);
    expect(printSettingsUnmarked({ print_settings_id: ["0.20mm Standard @BBL X1C(model.3mf)"] }, TAG)).toBe(false);
  });

  it("is bounded for hostile input", () => {
    // No closing name: every "(" is tried, each for at most 255 characters.
    const started = performance.now();
    expect(printSettingsUnmarked({ print_settings_id: `${"(a".repeat(100_000)}.3mf` }, TAG)).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
    // The tag is looked for only where the metadata is, at the start of the model file.
    expect(printSettingsUnmarked({ print_settings_id: "p(model.3mf)" }, `${" ".repeat(70 * 1024)}${TAG}`)).toBe(false);
  });

  it("is what inspect() says for the committed OrcaSlicer saves", () => {
    const of = (file: string) => openProject(readFixture(`sources/${file}`)).inspect().printSettingsUnmarked;
    expect(of("orcaslicer-2.5.3-reset.3mf")).toBe(true);
    expect(of("orcaslicer-2.5.3-edited.3mf")).toBe(true);
    expect(of("orcaslicer-2.5.3-fresh-reset.3mf")).toBe(false);
    expect(of("orcaslicer-2.3.2-reset.3mf")).toBe(false);
    expect(of("bambu-studio-2.8.4.57-beta.3mf")).toBe(false);
    expect(of("bambu-studio-2.9.1.70.3mf")).toBe(false);
    expect(of("flash-studio-1.7.20-reset.3mf")).toBe(false);
  });
});
