// SPDX-License-Identifier: MIT
// The steps to print a plate that changes filaments at pauses: their order, their wording, and the names in them.
import { describe, expect, it } from "vitest";
import type { PlateFilaments, PlateFilamentUse, PlatePause } from "../archive/plateFilaments.js";
import type { FilamentSlotInfo } from "../inspect.js";
import { planFilamentSwaps } from "../swapPlan.js";
import { swapSheet, swapSheetText } from "./swapSheet.js";

const pauseOn = (layer: number): PlatePause => ({ layer, height: layer / 5, stopsBefore: layer, kind: "pause" });

/** One color per layer from layer 1 up, 0.2 mm each, every change marked on its layer. */
function stack(colors: number[], over: Partial<PlateFilaments> = {}): PlateFilaments {
  const filaments = [...new Set(colors)].sort((a, b) => a - b).map((slot): PlateFilamentUse => {
    const spans: Array<{ from: number; to: number; firstLayer: number; lastLayer: number }> = [];
    colors.forEach((color, i) => {
      const last = spans[spans.length - 1];
      if (color !== slot) return;
      if (last?.lastLayer === i) Object.assign(last, { lastLayer: i + 1, to: (i + 1) / 5 });
      else spans.push({ from: i / 5, to: (i + 1) / 5, firstLayer: i + 1, lastLayer: i + 1 });
    });
    return { slot, uses: ["layer-change"], from: spans[0]!.from, to: spans[spans.length - 1]!.to, firstLayer: spans[0]!.firstLayer, lastLayer: spans[spans.length - 1]!.lastLayer, ...(spans.length > 1 ? { spans } : {}) };
  });
  return { plate: 1, filaments, mostAtOnce: 1, markedLayers: colors.flatMap((c, i) => (i > 0 && c !== colors[i - 1] ? [i + 1] : [])), layerHeights: { thinnest: 0.2, thickest: 0.2 }, layerRuns: [{ from: 0, to: colors.length / 5, firstLayer: 1, lastLayer: colors.length }], ...over };
}

const COLORS = ["Black", "White", "Blue", "Red", "Green", "Orange", "Gray"];
const spools = COLORS.map((name, i): FilamentSlotInfo => ({ slot: i + 1, color: `#00000${i}`, type: "PLA", presetName: "Made PLA Basic @BBL X1C", colorName: { vendor: "bambu", name } as FilamentSlotInfo["colorName"] }));

const sheetFor = (plate: PlateFilaments, filaments: FilamentSlotInfo[] = spools) => swapSheet(planFilamentSwaps(plate, 4)!, plate, filaments);
const textFor = (plate: PlateFilaments, filaments: FilamentSlotInfo[] = spools) => swapSheetText(sheetFor(plate, filaments)!);

const RETURNS = [1, 2, 2, 3, 4, 5, 5, 1];

describe("the swap sheet", () => {
  it("gives the steps in the order they are done, and says when a filament comes back", () => {
    expect(textFor(stack(RETURNS))).toBe(`Filament changes for plate 1
The number after a filament's name is its number in Snapmaker Orca.

In Snapmaker Orca
[ ] Add a pause on layer 3 (0.6 mm).
[ ] Add a pause on layer 7 (1.4 mm).
[ ] Slice the plate and look through the preview: between one pause and the next, only the filaments loaded then should print.

Load before you start
[ ] Black (1): Made PLA Basic
[ ] White (2): Made PLA Basic
[ ] Red (4): Made PLA Basic
[ ] Green (5): Made PLA Basic

When you send the print
[ ] Put Blue (3) on the same toolhead as Black (1).

Pause 1: layer 3 (0.6 mm)
[ ] Take out Black (1) and load Blue (3) in its place. Keep Black (1): it comes back at pause 2.
[ ] Resume the print.

Pause 2: layer 7 (1.4 mm)
[ ] Take out Blue (3) and put Black (1) back in its place.
[ ] Resume the print.
`);
  });

  it("gives each step's filaments, and tells a step from a remark", () => {
    const [setUp, load, send, first] = sheetFor(stack(RETURNS))!.sections;
    expect(setUp!.steps.every((s) => s.todo && s.filaments.length === 0)).toBe(true);
    expect(load!.steps.map((s) => s.filaments)).toEqual([[1], [2], [4], [5]]);
    expect(send!.steps.map((s) => s.filaments)).toEqual([[3, 1]]);
    expect(first!.steps.map((s) => s.filaments)).toEqual([[1, 3], []]);
  });

  it("lists every pause the print stops at, also one with nothing to change", () => {
    const plate = stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5], { pauses: [pauseOn(2), pauseOn(8)], markedLayers: [2, 3, 5, 7, 8, 9] });
    const text = textFor(plate);
    expect(text).toContain("In Snapmaker Orca\nThe project already has every pause it needs.\n[ ] Slice the plate");
    expect(text).toContain("Pause 1: layer 2 (0.4 mm)\nNothing to change here.\n[ ] Resume the print.\n\nPause 2: layer 8 (1.6 mm)\n[ ] Take out Black (1) and load Green (5) in its place.\n[ ] Resume the print.\n");
    expect(sheetFor(plate)!.sections[3]!.steps[0]).toEqual({ text: "Nothing to change here.", filaments: [], todo: false });
  });

  it("puts several changes at one pause, and several later filaments on one toolhead", () => {
    const text = textFor(stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]));
    expect(text).toMatch(/Pause 1: .*\n\[ \] Take out .*\n\[ \] Take out .*\n/);
    const plate = stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6], { mostAtOnce: 1 });
    const three = swapSheetText(swapSheet(planFilamentSwaps(plate, 2)!, plate, spools)!);
    expect(three).toContain("[ ] Put Blue (3) and Green (5) on the same toolhead as Black (1).");
  });

  it("carries the layer slider's warnings, and leaves out a pause that adding one deletes", () => {
    const hiddenPause = (layer: number) => ({ layer, shown: { kind: "color-change" as const, filament: 4 }, hidden: { kind: "pause" as const } });
    // A pause saved on layer 2, hidden, and none where one is needed.
    const adds = textFor(stack(RETURNS, { pauses: [pauseOn(2)], hiddenMarks: [hiddenPause(2)] }));
    expect(adds).toContain("Add all of these even though the project already has a pause at layer 2: the layer slider doesn't show that one, and adding a pause deletes it.");
    expect(adds).not.toContain(": layer 2");
    expect(adds).not.toContain("[ ] Add all");
    const saved = textFor(stack(RETURNS, { pauses: [pauseOn(3), pauseOn(5), pauseOn(7)], markedLayers: [2, 3, 4, 5, 6, 7, 8], hiddenMarks: [hiddenPause(5)] }));
    expect(saved).toContain("Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pause at layer 5");
    expect(saved).toContain("\nPause 2: layer 5 (1 mm)\n[ ] Take out White (2)");
    const change = { layer: 2, shown: { kind: "pause" as const }, hidden: { kind: "color-change" as const, filament: 2 } };
    const putBack = textFor(stack(RETURNS, { pauses: [pauseOn(2)], hiddenMarks: [change] }));
    expect(putBack).toContain("[ ] Then delete the pause on layer 2 and choose Change Filament there, to filament 2");
    expect(putBack).not.toContain(": layer 2");
  });

  it("names a filament by its preset and color when the color isn't a known one, and tells two of a name apart", () => {
    const filaments = spools.map((f) => ({ ...f }));
    delete filaments[2]!.colorName;
    filaments[3] = { slot: 4, color: "#C12E1F", type: "PETG", presetName: "" };
    filaments[4] = { ...filaments[4]!, presetName: "Made PLA Matte @BBL X1C", colorName: filaments[0]!.colorName! };
    const text = textFor(stack(RETURNS), filaments.slice(0, 5));
    expect(text).toContain("[ ] Black, Made PLA Basic (1)\n[ ] White (2): Made PLA Basic\n[ ] PETG #C12E1F (4)\n[ ] Black, Made PLA Matte (5)\n");
    expect(text).toContain("Put Made PLA Basic #000002 (3) on the same toolhead as Black, Made PLA Basic (1).");
    // A filament the project doesn't list still has its number.
    expect(textFor(stack(RETURNS), [])).toContain("Take out filament 1 and load filament 3 in its place. Keep filament 1: it comes back at pause 2.");
  });

  it("keeps a name from the file on its line, without control characters, and short", () => {
    const filaments = spools.map((f) => ({ ...f, colorName: undefined }) as FilamentSlotInfo);
    filaments[0]!.presetName = `Evil\u001b[2J\n[ ] Pause 9: \u202e${"x".repeat(5000)}`;
    const text = textFor(stack(RETURNS), filaments);
    expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u202e]/);
    expect(text).not.toMatch(/^\[ \] Pause 9/m);
    expect(Math.max(...text.split("\n").map((line) => line.length))).toBeLessThan(400);
  });

  it("gives an added pause its height above a base of thicker layers", () => {
    // Layers 1 to 4 are 0.16 mm, the rest 0.08 mm.
    const base = textFor(stack(RETURNS, { layerRuns: [{ from: 0, to: 0.64, firstLayer: 1, lastLayer: 4 }, { from: 0.64, to: 0.96, firstLayer: 5, lastLayer: 8 }] }));
    expect(base).toContain("[ ] Add a pause on layer 3 (0.48 mm).\n[ ] Add a pause on layer 7 (0.88 mm).\n");
    expect(base).toContain("\nPause 2: layer 7 (0.88 mm)\n");
  });

  it("has no height where the file doesn't give one, and only heights where the layers aren't known", () => {
    const varies = textFor(stack(RETURNS, { layerRuns: undefined }));
    expect(varies).toContain("[ ] Add a pause on layer 3.\n");
    expect(varies).toContain("\nPause 1: layer 3\n");
    const known = stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5], { pauses: [{ height: 1.6, kind: "pause" }], markedLayers: undefined });
    const heights = { ...known, filaments: known.filaments.map(({ firstLayer: _first, lastLayer: _last, ...f }) => f) };
    expect(textFor(heights)).toContain("Pause 1: 1.6 mm\n[ ] Take out Black (1) and load Green (5) in its place.");
  });

  it("is null when there are no steps to follow", () => {
    const noWay = stack(RETURNS, { markedLayers: [2, 4, 5, 6, 7, 8] });
    expect(sheetFor(noWay)).toBeNull();
    // A pause is missing and the layers aren't known, so there's no layer to name.
    const known = stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    const heights = { ...known, filaments: known.filaments.map(({ firstLayer: _first, lastLayer: _last, ...f }) => ({ ...f, uses: ["object" as const] })) };
    expect(planFilamentSwaps(heights, 4)).not.toBeNull();
    expect(sheetFor(heights)).toBeNull();
  });

  it("stays quick on a plate with very many pauses", () => {
    const colors = Array.from({ length: 4000 }, (_, i) => (i % 2 === 0 ? 1 : 2 + ((i >> 1) % 6)));
    const plate = stack(colors, { pauses: Array.from({ length: 3999 }, (_, i) => pauseOn(i + 2)) });
    const started = Date.now();
    expect(sheetFor(plate)!.sections).toHaveLength(3 + 3999);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
