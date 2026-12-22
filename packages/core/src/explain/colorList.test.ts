// SPDX-License-Identifier: MIT
// The colors a plate prints in by layer: which plates have a list, what it says, and its data.
import { describe, expect, it } from "vitest";
import type { PlateFilaments, PlateFilamentUse } from "../archive/plateFilaments.js";
import type { FilamentSlotInfo } from "../inspect.js";
import { colorList, colorListText } from "./colorList.js";

const use = (slot: number, runs: Array<[number, number]>, uses: string[] = ["layer-change"]): PlateFilamentUse => {
  const spans = runs.map(([firstLayer, lastLayer]) => ({ firstLayer, lastLayer, from: 0, to: 0 }));
  return { slot, uses, from: 0, to: 0, firstLayer: spans[0]!.firstLayer, lastLayer: spans[spans.length - 1]!.lastLayer, ...(spans.length > 1 ? { spans } : {}) };
};
/** Ten layers: 0.16 mm up to layer 4, then 0.08 mm. */
const plate = (filaments: PlateFilamentUse[], over: Partial<PlateFilaments> = {}): PlateFilaments => ({
  plate: 1,
  filaments,
  mostAtOnce: 1,
  layerRuns: [{ from: 0, to: 0.64, firstLayer: 1, lastLayer: 4 }, { from: 0.64, to: 1.12, firstLayer: 5, lastLayer: 10 }],
  ...over,
});
const spool = (slot: number, name: string | null, over: Partial<FilamentSlotInfo> = {}): FilamentSlotInfo => ({
  slot,
  color: `#00000${slot}`,
  type: "PLA",
  presetName: "Made PLA Basic @BBL X1C",
  ...(name ? { colorName: { vendor: "bambu", name } as FilamentSlotInfo["colorName"] } : {}),
  ...over,
});
const spools = [spool(1, "Black"), spool(2, null), spool(3, "Red")];

describe("the color list", () => {
  it("gives each color with the layer it starts on and the height that layer ends at, again when it comes back, and the pauses", () => {
    const list = colorList(
      plate([use(1, [[1, 2], [6, 7]], ["object", "layer-change"]), use(2, [[3, 5]]), use(3, [[8, 10]])], {
        pauses: [{ height: 0.96, layer: 8, stopsBefore: 8, kind: "pause" }, { height: 0.72, layer: 5, stopsBefore: 5, kind: "custom" }],
      }),
      spools,
    )!;
    expect(colorListText(list)).toBe(
      "Layer 1: Black\nLayer 3 (0.48 mm): Made PLA Basic #000002\nLayer 5 (0.72 mm): Pause\nLayer 6 (0.8 mm): Black\nLayer 8 (0.96 mm): Pause\nLayer 8 (0.96 mm): Red\n",
    );
    expect(list.steps.slice(0, 3)).toEqual([
      { kind: "color", layer: 1, height: 0.16, filament: 1, name: "Black", color: "#000001" },
      { kind: "color", layer: 3, height: 0.48, filament: 2, name: "Made PLA Basic #000002", color: "#000002" },
      { kind: "pause", layer: 5, height: 0.72 },
    ]);
  });

  it("tells two filaments apart that would read the same", () => {
    const two = plate([use(1, [[1, 5]]), use(2, [[6, 10]])]);
    expect(colorListText(colorList(two, [spool(1, "Black"), spool(2, "Black")])!)).toBe("Layer 1: Black, Made PLA Basic (filament 1)\nLayer 6 (0.8 mm): Black, Made PLA Basic (filament 2)\n");
    expect(colorListText(colorList(two, [spool(1, "Black"), spool(2, "Black", { presetName: "Made PLA Matte" })])!)).toBe("Layer 1: Black, Made PLA Basic\nLayer 6 (0.8 mm): Black, Made PLA Matte\n");
  });

  it("keeps a name from the file on one line", () => {
    const text = colorListText(colorList(plate([use(2, [[1, 10]])]), [spool(2, null, { presetName: "A\nLayer 9: Pause\u202e" })])!);
    expect(text).toBe("Layer 1: A Layer 9: Pause\ufffd #000002\n");
  });

  it("leaves a height out where the plate's layer thicknesses aren't listed", () => {
    expect(colorListText(colorList(plate([use(1, [[1, 5]]), use(3, [[6, 10]])], { layerRuns: undefined }), spools)!)).toBe("Layer 1: Black\nLayer 6: Red\n");
  });

  it("is null where colors aren't set by layer alone, or the layers aren't known", () => {
    expect(colorList(plate([use(1, [[1, 5]], ["object"]), use(2, [[6, 10]], ["paint"])]), spools)).toBeNull();
    expect(colorList(plate([use(1, [[1, 5]], ["part"]), use(2, [[6, 10]], ["part"])]), spools)).toBeNull();
    // Two objects side by side, each in its own color.
    expect(colorList(plate([use(1, [[1, 10]], ["object"]), use(2, [[1, 8]], ["object"])]), spools)).toBeNull();
    expect(colorList(plate([use(1, [[1, 5]]), use(2, [[6, 10]])], { byObject: true }), spools)).toBeNull();
    const { firstLayer: _first, lastLayer: _last, ...unknown } = use(1, [[1, 10]]);
    expect(colorList(plate([unknown]), spools)).toBeNull();
    expect(colorList(plate([]), spools)).toBeNull();
  });
});
