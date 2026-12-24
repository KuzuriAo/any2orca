// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { nameHybridNozzles } from "./hybridNozzles.js";
import type { PlateFilaments } from "./plateFilaments.js";

const plate = (types?: string, nozzles?: string) =>
  `<plate>${nozzles ? `<metadata key="filament_maps" value="${nozzles}"/>` : ""}${types ? `<metadata key="filament_volume_maps" value="${types}"/>` : ""}</plate>`;
/** Plates using these filament slots. */
const using = (...slots: number[][]) => () => slots.map((own, i) => ({ plate: i + 1, filaments: own.map((slot) => ({ slot })) }) as PlateFilaments);
const named = (settings: Record<string, unknown>, xml: string, plates: () => PlateFilaments[]) => nameHybridNozzles(settings, () => xml, plates).nozzle_volume_type;

describe("a nozzle that changes tips", () => {
  const H3C = { nozzle_volume_type: ["Hybrid"], filament_map: ["1", "1", "1"], filament_volume_map: ["0", "0", "0"] };

  it("is named by the type its filaments print on", () => {
    expect(named(H3C, plate("0 0 0"), using([1, 2, 3]))).toEqual(["Standard"]);
    expect(named(H3C, plate("1 1 1"), using([1, 2, 3]))).toEqual(["High Flow"]);
    expect(named(H3C, plate("5 5 5"), using([1, 2, 3]))).toEqual(["E3D High Flow"]);
    expect(named(H3C, plate("0 1 0"), using([1, 2, 3]))).toEqual(["Hybrid"]);
    expect(named(H3C, plate("0 0 0") + plate("1 1 1"), using([1], [2]))).toEqual(["Hybrid"]);
  });

  it("goes by the filaments each plate uses", () => {
    expect(named(H3C, plate("0 1 1"), using([2, 3]))).toEqual(["High Flow"]);
    expect(named(H3C, plate("0 1 2"), using([1]))).toEqual(["Standard"]);
    expect(named(H3C, plate("1 4 2"), using([1, 2]))).toEqual(["High Flow"]);
  });

  it("goes by the project's list on a plate with none of its own", () => {
    expect(named({ ...H3C, filament_volume_map: ["1", "1", "1"] }, plate(), using([1, 2]))).toEqual(["High Flow"]);
    expect(named({ ...H3C, filament_volume_map: ["1", "1", "1"] }, plate("0 0 0"), using([1, 2]))).toEqual(["Standard"]);
  });

  it("is read on its own beside a fixed nozzle", () => {
    const H2C = { nozzle_volume_type: ["Standard", "Hybrid"], filament_map: ["1", "2", "2"], filament_volume_map: ["0", "0", "0"] };
    expect(named(H2C, plate("0 1 1", "1 2 2"), using([1, 2, 3]))).toEqual(["Standard", "High Flow"]);
    expect(named(H2C, plate("0 1 0", "1 2 2"), using([1, 2, 3]))).toEqual(["Standard", "Hybrid"]);
    expect(named(H2C, plate("0 1 1", "1 1 1"), using([1]))).toEqual(["Standard", "Standard"]);
  });

  it("counts as standard when the file says nothing usable", () => {
    expect(named(H3C, "", using())).toEqual(["Standard"]);
    expect(named({ nozzle_volume_type: ["Hybrid"], filament_map: "1", filament_volume_map: { a: 1 } }, plate("9 -1 x"), using([1, 2, 3]))).toEqual(["Standard"]);
    expect(named({ ...H3C, filament_map: ["7", "x", "0"] }, plate("1 1 1"), using([1, 2, 3, 400]))).toEqual(["Standard"]);
  });

  it("leaves every other project alone, without looking at its plates", () => {
    const settings = { nozzle_volume_type: ["High Flow"], filament_volume_map: ["0"] };
    const unread = () => {
      throw new Error("read");
    };
    expect(nameHybridNozzles(settings, unread, unread)).toBe(settings);
    expect(named(H3C, plate("0 0 0"), unread)).toEqual(["Standard"]);
  });
});
