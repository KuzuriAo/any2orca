// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { readNozzleColumns, standardToolheadValue, type CreatorValues } from "./nozzleColumns.js";

describe("standardToolheadValue", () => {
  const value = (key: string, values: Partial<CreatorValues>) => standardToolheadValue(key, { stock: "200", standard: null, highFlow: null, installed: 1, outerWallSpeed: 200, ...values });

  it("is the slowest of Snapmaker's stock and the file's two speeds", () => {
    expect(value("outer_wall_speed", { standard: "200", highFlow: "50" })).toEqual({ value: "50", tooFast: false });
    expect(value("outer_wall_speed", { standard: "80", highFlow: "300" })).toEqual({ value: "80", tooFast: true });
    expect(value("outer_wall_speed", { standard: "350", highFlow: "300" })).toEqual({ value: "200", tooFast: true });
    expect(value("outer_wall_speed", { highFlow: "200" })).toEqual({ value: "200", tooFast: false });
  });

  it("reads 0 as no limit, not as the slowest speed", () => {
    expect(value("overhang_4_4_speed", { stock: "10", standard: "10", highFlow: "0" })).toEqual({ value: "10", tooFast: true });
    expect(value("overhang_1_4_speed", { stock: "0", standard: "0", highFlow: "50" })).toEqual({ value: "50", tooFast: false });
    expect(value("enable_overhang_speed", { stock: "1", standard: "1", highFlow: "0" })).toEqual({ value: "1", tooFast: true });
    expect(value("enable_overhang_speed", { stock: "0", standard: "0", highFlow: "1" })).toEqual({ value: "1", tooFast: false });
  });

  it("compares a percentage with a speed through the outer wall's", () => {
    expect(value("small_perimeter_speed", { stock: "50%", standard: "50%", highFlow: "30" })).toEqual({ value: "30", tooFast: false });
    expect(value("small_perimeter_speed", { stock: "50%", standard: "50%", highFlow: "150" })).toEqual({ value: "50%", tooFast: true });
    expect(value("small_perimeter_speed", { stock: "50%", standard: "50%", highFlow: "20%" })).toEqual({ value: "20%", tooFast: false });
  });

  it("takes the creator's own value for a setting that isn't a speed", () => {
    expect(value("small_perimeter_threshold", { stock: "0", standard: "0", highFlow: "8" })).toEqual({ value: "8", tooFast: false });
    expect(value("small_perimeter_threshold", { stock: "0", standard: "5", highFlow: "8", installed: null }).value).toBe("5");
  });

  it("is the standard nozzle's own value when the creator printed with both", () => {
    const both = { stock: "10", installed: null };
    expect(value("overhang_4_4_speed", { ...both, standard: "50", highFlow: "10" })).toEqual({ value: "50", tooFast: false });
    expect(value("overhang_4_4_speed", { ...both, standard: "50", highFlow: "60" })).toEqual({ value: "50", tooFast: true });
    expect(value("overhang_4_4_speed", { ...both, standard: "nil", highFlow: "8" })).toEqual({ value: "8", tooFast: false });
    expect(value("overhang_4_4_speed", { ...both, highFlow: "8" })).toEqual({ value: "8", tooFast: false });
  });

  it("never picks a value that isn't a speed", () => {
    for (const bad of ["nil", "", "-5", "fast", null, undefined, {}, ["50"], true]) expect(value("outer_wall_speed", { standard: bad, highFlow: bad })).toEqual({ value: "200", tooFast: false });
  });
});

describe("the installed nozzle types", () => {
  const STD = "Direct Drive Standard";
  const HF = "Direct Drive High Flow";
  const columns = (types: unknown, variants = [STD, HF, STD, HF]) => readNozzleColumns({ nozzle_volume_type: types, print_extruder_id: ["1", "1", "2", "2"], print_extruder_variant: variants });

  it("reads each nozzle's own column when one is standard and one high flow", () => {
    expect(columns(["Standard", "High Flow"])).toMatchObject({ standard: [0], highFlow: [3], installed: null, highFlowInstalled: true });
    expect(columns(["Standard", "Standard"])).toMatchObject({ standard: [0, 2], highFlow: [1, 3], installed: 0, highFlowInstalled: false });
    expect(columns(["High Flow", "E3D High Flow"])).toMatchObject({ standard: [0, 2], highFlow: [1, 3], installed: 1, highFlowInstalled: true });
  });

  it("reads both columns of one nozzle that printed with both types", () => {
    expect(readNozzleColumns({ nozzle_volume_type: ["Hybrid"], print_extruder_id: ["1", "1", "1"], print_extruder_variant: [STD, HF, "Direct Drive TPU285"] })).toMatchObject({
      standard: [0],
      highFlow: [1],
      installed: null,
      highFlowInstalled: true,
    });
  });

  it("goes by the direct-drive nozzle when the other one is Bowden", () => {
    expect(columns(["High Flow", "Standard"], [STD, HF, "Bowden Standard", "Bowden High Flow"])).toMatchObject({ standard: [0], highFlow: [1], otherStandard: [2], installed: 1 });
  });

  it("reads one type for two nozzles as both nozzles' own", () => {
    expect(columns(["Standard"])).toMatchObject({ standard: [0, 2], installed: 0, highFlowInstalled: false });
    expect(columns(["High Flow"])).toMatchObject({ highFlow: [1, 3], installed: 1, highFlowInstalled: true });
  });

  it("says nothing when the file doesn't", () => {
    expect(columns(undefined)).toMatchObject({ installed: null, highFlowInstalled: false });
  });
});
