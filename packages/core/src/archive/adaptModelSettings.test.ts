// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { readNozzleColumns } from "../engine/nozzleColumns.js";
import { adaptLayerRanges, adaptModelSettings } from "./adaptModelSettings.js";

describe("adaptModelSettings", () => {
  it("strips the filament_volume_maps line, leaving everything else untouched", () => {
    const input = [
      '<metadata key="plate_id" value="1"/>',
      '<metadata key="filament_volume_maps" value="0,0,0,0"/>',
      '<metadata key="print_sequence" value="by layer"/>',
    ].join("\n");
    const result = adaptModelSettings(input);
    expect(result).not.toContain("filament_volume_maps");
    expect(result).toContain('key="plate_id"');
    expect(result).toContain('key="print_sequence"');
  });

  it("leaves text with no filament_volume_maps line completely unchanged", () => {
    const input = '<metadata key="plate_id" value="1"/>\n<metadata key="other" value="x"/>\n';
    expect(adaptModelSettings(input)).toBe(input);
  });

  it("handles a final line with no trailing newline", () => {
    const input = 'line one\n<metadata key="filament_volume_maps" value="x"/>\nlast line no newline';
    expect(adaptModelSettings(input)).toBe("line one\nlast line no newline");
  });

  it("removes multiple occurrences if present more than once", () => {
    const input =
      '<metadata key="filament_volume_maps" value="a"/>\nkeep\n<metadata key="filament_volume_maps" value="b"/>\n';
    expect(adaptModelSettings(input)).toBe("keep\n");
  });

  // Snapmaker Orca 2.4.0 refuses a file whose per-object overrides carry a `nil`
  // ("Deserializing nil into a non-nullable object"). Seen in N3D's Doduo.
  describe("per-variant nil lists (e.g. dual-nozzle H2D overrides)", () => {
    it("keeps the first value of an object override like 50,nil", () => {
      const input = '   <metadata key="inner_wall_speed" value="50,nil"/>\n   <metadata key="top_surface_speed" value="50,nil"/>\n';
      expect(adaptModelSettings(input)).toBe('   <metadata key="inner_wall_speed" value="50"/>\n   <metadata key="top_surface_speed" value="50"/>\n');
    });

    it("keeps a percentage or decimal first value", () => {
      expect(adaptModelSettings('<metadata key="sparse_infill_speed" value="40%,nil"/>\n')).toBe('<metadata key="sparse_infill_speed" value="40%"/>\n');
      expect(adaptModelSettings('<metadata key="x" value="0.2,nil,nil"/>')).toBe('<metadata key="x" value="0.2"/>');
    });

    it("drops the line when the first value is itself nil (no override)", () => {
      const input = 'before\n   <metadata key="inner_wall_speed" value="nil,60"/>\n   <metadata key="a" value="nil"/>\nafter\n';
      expect(adaptModelSettings(input)).toBe("before\nafter\n");
    });

    it("leaves lists without a nil, and free text that merely contains one, alone", () => {
      const lists = '<metadata key="x" value="50,60"/>\n<metadata key="name" value="Gear, nil edition"/>\n<metadata key="name" value="nil,thing"/>\n';
      expect(adaptModelSettings(lists)).toBe(lists);
    });

    it("preserves CRLF line endings on a collapsed line", () => {
      expect(adaptModelSettings('<metadata key="x" value="50,nil"/>\r\nkeep\r\n')).toBe('<metadata key="x" value="50"/>\r\nkeep\r\n');
    });
  });

  describe("with the source printer's column names", () => {
    const [STD, HF, E3D, TPU] = ["Direct Drive Standard", "Direct Drive High Flow", "Direct Drive E3D High Flow", "Direct Drive TPU285"];
    const h2c = readNozzleColumns({ print_extruder_id: ["1", "1", "1", "2", "2"], print_extruder_variant: [STD, HF, E3D, STD, HF] });
    const h3c = readNozzleColumns({ print_extruder_id: ["1", "1", "1"], print_extruder_variant: [STD, HF, TPU] });
    const x2d = readNozzleColumns({ print_extruder_id: ["1", "1", "2", "2"], print_extruder_variant: [STD, HF, "Bowden Standard", "Bowden High Flow"] });
    const line = (value: string) => `<metadata key="outer_wall_speed" value="${value}"/>\n`;

    it("keeps an override set only for the second nozzle", () => {
      expect(adaptModelSettings(line("nil,nil,nil,50,nil"), h2c)).toBe(line("50"));
      expect(adaptModelSettings(line("nil,nil,40,nil"), x2d)).toBe(line("40"));
    });

    it("uses the lower value when both nozzles have one", () => {
      expect(adaptModelSettings(line("80,nil,nil,50,nil"), h2c)).toBe(line("50"));
    });

    it("keeps a high-flow value next to the standard one, and drops the other columns", () => {
      expect(adaptModelSettings(line("50,60,nil"), h3c)).toBe(line("50,60"));
      expect(adaptModelSettings(line("50,60,40"), h3c)).toBe(line("50,60"));
      expect(adaptModelSettings(line("nil,nil,40"), h3c)).toBe("");
    });

    it("leaves a list of another length, a single value and a setting that isn't per nozzle as they are", () => {
      for (const text of [line("50"), line("50,60"), '<metadata key="matrix" value="1,0,1"/>\n']) expect(adaptModelSettings(text, h3c)).toBe(text);
    });
  });

  // Snapmaker Orca 2.4.0 refuses the file for a `nil` in a height range too, with the same message.
  describe("settings of a height range", () => {
    const range = (value: string) => `<objects>\n <object id="1">\n  <range min_z="1" max_z="3">\n   <option opt_key="layer_height">0.2</option>\n${value}  </range>\n </object>\n</objects>\n`;
    const option = (value: string) => `   <option opt_key="outer_wall_speed">${value}</option>\n`;
    const h3c = readNozzleColumns({ print_extruder_id: ["1", "1", "1"], print_extruder_variant: ["Direct Drive Standard", "Direct Drive High Flow", "Direct Drive TPU285"] });

    it("writes the standard value of a list with nil, with or without column names", () => {
      expect(adaptLayerRanges(range(option("50,nil,nil")), h3c)).toBe(range(option("50")));
      expect(adaptLayerRanges(range(option("50,nil")))).toBe(range(option("50")));
    });

    it("drops an option with no standard value and leaves the rest of the file alone", () => {
      expect(adaptLayerRanges(range(option("nil,nil,40")), h3c)).toBe(range("   "));
      expect(adaptLayerRanges(range(option("50")), h3c)).toBe(range(option("50")));
    });

    it("stays fast on a crafted file", () => {
      const hostile = `${" ".repeat(500_000)}${"<option ".repeat(100_000)}<option${" ".repeat(500_000)}`;
      const start = performance.now();
      expect(adaptLayerRanges(hostile)).toBe(hostile);
      expect(performance.now() - start).toBeLessThan(2_000);
    });
  });
});
