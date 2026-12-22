// SPDX-License-Identifier: MIT
// The swap plan for a plate with more filaments than toolheads, and the note that says it. The first case is a real
// project's plate (five filaments, a pause at 13 mm) as the owner printed it on a U1: filament 3 went in at the pause
// in filament 5's place. Its numbers here are the ones the reading gives for that file, which Snapmaker Orca 2.4.1's
// G-code bears out (filament 5's last layer 134, filament 3's first 157, the pause written before layer 137).
import { describe, expect, it } from "vitest";
import type { PlateFilaments, PlateFilamentUse } from "./archive/plateFilaments.js";
import { plateFilamentNotes } from "./explain/plateNotes.js";
import { planFilamentSwaps } from "./swapPlan.js";

const use = (slot: number, from: number, to: number, firstLayer?: number, lastLayer?: number): PlateFilamentUse => ({
  slot,
  uses: ["paint"],
  from,
  to,
  ...(firstLayer !== undefined ? { firstLayer, lastLayer: lastLayer! } : {}),
});

/** The printed project's plate: filament 5 ends at 12.656 mm, filament 3 starts at 14.648 mm, its pause at 13 mm. */
const cow: PlateFilaments = {
  plate: 1,
  filaments: [use(1, 0, 21.513, 1, 228), use(2, 0, 19.199, 1, 206), use(3, 14.648, 21.206, 156, 225), use(4, 0, 18.231, 1, 197), use(5, 0, 12.656, 1, 134)],
  mostAtOnce: 4,
  pauses: [{ height: 13, layer: 138, stopsBefore: 137, kind: "pause" }],
};

const noteFor = (plate: PlateFilaments) => {
  const plan = planFilamentSwaps(plate, 4);
  return plateFilamentNotes([plate], plate.filaments.length, 4, new Map(plan ? [[plate.plate, plan]] : []))[0]!.text;
};

describe("the swap plan", () => {
  it("puts the filament that starts later on the toolhead whose filament is done, with the pause already in the file", () => {
    expect(planFilamentSwaps(cow, 4)).toEqual({
      plate: 1,
      load: [1, 2, 4, 5],
      shared: [{ filaments: [5, 3], swaps: [{ outgoing: 5, incoming: 3, after: 12.656, before: 14.648, pauseLayers: { first: 135, last: 156 }, pauses: [cow.pauses![0]] }] }],
      otherPauses: [],
    });
    expect(noteFor(cow)).toBe(
      "Plate 1 uses 5 filaments but no more than 4 at the same height, so two of them share a toolhead, with a pause between. " +
        "Filament 5 prints up to layer 134 and filament 3 from layer 156, and the project already has a pause at layer 138, between the two. " +
        "These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print: filament 5 should end below the pause and filament 3 start above it. " +
        "Load filaments 1, 2, 4 and 5 to start. " +
        "When you send the print, filament 3 isn't loaded yet, so it can't be matched by its color: put it on the same toolhead as filament 5 yourself. " +
        "At the pause, unload filament 5, load filament 3 and resume.",
    );
  });

  it("says where to add the pause when the file has none there, and lists a pause elsewhere without judging it", () => {
    const plate: PlateFilaments = { ...cow, pauses: [{ height: 5, layer: 40, stopsBefore: 40, kind: "pause" }] };
    const plan = planFilamentSwaps(plate, 4)!;
    expect(plan.shared[0]!.swaps[0]!.pauses).toEqual([]);
    expect(plan.otherPauses).toEqual(plate.pauses);
    expect(noteFor(plate)).toContain("Filament 5 prints up to layer 134 and filament 3 from layer 156. In Snapmaker Orca, add a pause on layer 156. The project also has a pause at layer 40. These layer numbers are worked out from the file");
  });

  it("counts a pause by the layer the print stops before, not the one the slider shows it on", () => {
    // Stored between layers 134 and 135, nearer 134: the slicer stops before 134, while filament 5 is still printing.
    const plate: PlateFilaments = { ...cow, pauses: [{ height: 12.72, layer: 135, stopsBefore: 134, kind: "pause" }] };
    expect(planFilamentSwaps(plate, 4)!.shared[0]!.swaps[0]!.pauses).toEqual([]);
  });

  it("gives the one layer when the gap is a single layer", () => {
    const plate: PlateFilaments = { ...cow, filaments: cow.filaments.map((f) => (f.slot === 3 ? use(3, 12.7, 21.206, 135, 225) : f)), pauses: [] };
    expect(noteFor(plate)).toContain("In Snapmaker Orca, add a pause on layer 135.");
  });

  it("chains three filaments on one toolhead, and shares a second toolhead, with a sentence each", () => {
    const plate: PlateFilaments = {
      plate: 2,
      filaments: [use(1, 0, 8, 1, 40), use(2, 0, 12, 1, 60), use(3, 0, 30, 1, 150), use(4, 0, 30, 1, 150), use(5, 9, 20, 46, 100), use(6, 13, 30, 66, 150), use(7, 21, 30, 106, 150)],
      mostAtOnce: 4,
      pauses: [{ height: 8.6, layer: 43, stopsBefore: 43, kind: "pause" }],
    };
    const plan = planFilamentSwaps(plate, 4)!;
    expect(plan.load).toEqual([1, 2, 3, 4]);
    expect(plan.shared.map((h) => h.filaments)).toEqual([[1, 5, 7], [2, 6]]);
    expect(noteFor(plate)).toBe(
      "Plate 2 uses 7 filaments but no more than 4 at the same height, so some of them share a toolhead: at a pause, you replace the one that is done with the next. " +
        "Filaments 1, 5 and 7 share one: filament 1 prints up to layer 40, filament 5 from layer 46 to layer 100 and filament 7 from layer 106. " +
        "Filaments 2 and 6 share another: filament 2 prints up to layer 60 and filament 6 from layer 66. " +
        "The project already has a pause at layer 43: use it to replace filament 1 with 5. " +
        "In Snapmaker Orca, add a pause on layer 66 to replace filament 2 with 6, and one on layer 106 to replace filament 5 with 7. " +
        "These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print: each filament you replace should end below its pause and its replacement start above it. " +
        "Load filaments 1, 2, 3 and 4 to start. " +
        "When you send the print, filaments 5, 6 and 7 aren't loaded yet, so they can't be matched by their color: put 5 and 7 on the same toolhead as filament 1, and 6 on the same toolhead as filament 2, yourself. " +
        "At each pause, unload each filament you replace, load its replacement on the same toolhead and resume.",
    );
  });

  /** Six filaments by color change, 5 after 3 and 6 after 4, on 0.2 mm layers; `changes` are the layers with one. */
  const byChange = (over: Partial<PlateFilaments>): PlateFilaments => ({
    plate: 1,
    filaments: [[1, 1, 100], [2, 11, 100], [3, 21, 30], [4, 31, 40], [5, 41, 50], [6, 51, 100]].map(([slot, first, last]) => ({ ...use(slot!, (first! - 1) / 5, last! / 5, first, last), uses: ["layer-change"] })),
    mostAtOnce: 4,
    markedLayers: [11, 21, 31, 41, 51],
    ...over,
  });
  const swapsOf = (plate: PlateFilaments) => planFilamentSwaps(plate, 4)!.shared.flatMap((h) => h.swaps).map((s) => [s.outgoing, s.incoming, s.pauseLayers, s.pauses.length, s.suggestedLayer]);

  it("suggests one free layer for changes that one stop can serve, never one with a color change", () => {
    // 3 to 5 can pause from 31 to 41 and 4 to 6 from 41 to 51: only 41 serves both, and it has a color change.
    expect(swapsOf(byChange({}))).toEqual([
      [3, 5, { first: 31, last: 41 }, 0, 40],
      [4, 6, { first: 41, last: 51 }, 0, 50],
    ]);
    // Filament 4 ends sooner, so the ranges share layers: the later change stops where the earlier one has to.
    const sooner = byChange({});
    sooner.filaments[3] = { ...sooner.filaments[3]!, to: 7, lastLayer: 35 };
    expect(swapsOf(sooner)).toEqual([
      [3, 5, { first: 31, last: 41 }, 0, 40],
      [4, 6, { first: 36, last: 51 }, 0, 40],
    ]);
    expect(noteFor(sooner)).toContain("In Snapmaker Orca, add one pause on layer 40 to replace filament 3 with 5 and filament 4 with 6. These layer numbers");
    // One pause in the file that serves both is said once.
    const pause = { height: 7.6, layer: 38, stopsBefore: 38, kind: "pause" as const };
    expect(swapsOf({ ...sooner, pauses: [pause] }).map((s) => s.slice(3))).toEqual([[1, undefined], [1, undefined]]);
    expect(noteFor({ ...sooner, pauses: [pause] })).toContain("The project already has a pause at layer 38: use it to replace filament 3 with 5 and filament 4 with 6. These layer numbers");
    const later = { ...pause, height: 7.8, layer: 39, stopsBefore: 39 };
    expect(noteFor({ ...sooner, pauses: [pause, later] })).toContain("The project already has pauses at layers 38 and 39: use one of them to replace filament 3 with 5 and filament 4 with 6. These layer numbers");
  });

  /** Filament 4 prints layers 31 to 40, is replaced by 5 and comes back for 61 to 70; 1, 2 and 3 print throughout. */
  const back = (over: Partial<PlateFilaments> = {}): PlateFilaments => {
    const run = (firstLayer: number, lastLayer: number) => ({ from: (firstLayer - 1) / 5, to: lastLayer / 5, firstLayer, lastLayer });
    return {
      plate: 1,
      filaments: [use(1, 0, 20, 1, 100), use(2, 0, 20, 1, 100), use(3, 0, 20, 1, 100), { ...use(4, 6, 14, 31, 70), spans: [run(31, 40), run(61, 70)] }, use(5, 8, 12, 41, 60)],
      mostAtOnce: 4,
      markedLayers: [31, 41, 61],
      pauses: [pauseOn(41), pauseOn(61)],
      ...over,
    };
  };
  const pauseOn = (layer: number) => ({ height: layer / 5, layer, stopsBefore: layer, kind: "pause" as const });

  it("accepts the project's pauses for a filament that is unloaded and comes back", () => {
    const plan = planFilamentSwaps(back(), 4)!;
    expect(plan.savedPauses).toBe(true);
    expect(plan.load).toEqual([1, 2, 3, 4]);
    expect(plan.shared.map((h) => h.filaments)).toEqual([[4, 5, 4]]);
    expect(plan.shared[0]!.swaps.map((s) => [s.outgoing, s.incoming, s.pauseLayers, s.pauses.map((p) => p.layer)])).toEqual([
      [4, 5, { first: 41, last: 41 }, [41]],
      [5, 4, { first: 61, last: 61 }, [61]],
    ]);
    const text = noteFor(back());
    expect(text).toContain("the project's pauses already work as saved. Load filaments 1, 2, 3 and 4 to start. At the pause on layer 41, take out filament 4 and load filament 5. At the pause on layer 61, take out filament 5 and put filament 4 back. Load each one on the toolhead you just emptied. These layer numbers");
    expect(text).toContain("filament 5 isn't loaded yet, so it can't be matched by its color: put it on the same toolhead as filament 4 yourself.");
    expect(text).not.toContain("add a pause");
    // One pause less, and they don't work: every filament keeps one toolhead for the whole print.
    expect(planFilamentSwaps(back({ pauses: [pauseOn(41)] }), 4)?.savedPauses).toBeUndefined();
  });

  it("warns off adding a pause when the saved ones work but the slider hides one", () => {
    const hiddenMarks = [{ layer: 61, shown: { kind: "color-change" as const, filament: 4 }, hidden: { kind: "pause" as const } }];
    expect(noteFor(back({ hiddenMarks }))).toContain(" Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pause at layer 61, which is still in the project, and any change there deletes it. These layer numbers");
  });

  it("doesn't count on a hidden pause when it asks for another one, and says so", () => {
    const pauses = [pauseOn(41)];
    const hiddenMarks = [{ layer: 41, shown: { kind: "color-change" as const, filament: 5 }, hidden: { kind: "pause" as const } }];
    // The pause on 41 serves 3 to 5, but adding the one 4 to 6 needs deletes it.
    const earlier = byChange({ pauses, hiddenMarks });
    earlier.filaments[3] = { ...earlier.filaments[3]!, lastLayer: 41, to: 8.2 };
    earlier.filaments[4] = { ...earlier.filaments[4]!, firstLayer: 41 };
    const plan = planFilamentSwaps(earlier, 4)!;
    expect(plan.shared.flatMap((h) => h.swaps).every((s) => s.pauses.length === 0)).toBe(true);
    expect(noteFor(earlier)).toMatch(/In Snapmaker Orca, add [^.]*\. Add (it|all of these) even though the project already has a pause at layer 41: the layer slider doesn't show that one, and adding a pause deletes it\. /);
    // With the pause shown, the plan keeps it.
    const shown = { ...earlier, hiddenMarks: undefined } as PlateFilaments;
    expect(planFilamentSwaps(shown, 4)!.shared.flatMap((h) => h.swaps).some((s) => s.pauses.length === 1)).toBe(true);
  });

  it("says how to put back a color change the slider hides, and doesn't count on the pause that hides it", () => {
    const change = (filament: number) => ({ kind: "color-change" as const, filament });
    const hidden = { layer: 41, shown: { kind: "pause" as const }, hidden: change(5) };
    // The pause on 41 serves 3 to 5; 4 to 6 needs another.
    const plate = byChange({ pauses: [pauseOn(41)], hiddenMarks: [hidden] });
    plate.filaments[3] = { ...plate.filaments[3]!, lastLayer: 41, to: 8.2 };
    const swaps = (p: PlateFilaments) => planFilamentSwaps(p, 4)!.shared.flatMap((h) => h.swaps);
    expect(swaps({ ...plate, hiddenMarks: undefined } as PlateFilaments).some((s) => s.pauses.length === 1)).toBe(true);
    expect(swaps(plate).every((s) => s.pauses.length === 0 && s.suggestedLayer !== 41)).toBe(true);
    expect(noteFor(plate)).toContain(" Then delete the pause on layer 41 and choose Change Filament there, to filament 5: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it. These layer numbers");
    // Two color changes on the layer: the print makes the last one, so the shown one is switched to it.
    expect(noteFor(byChange({ hiddenMarks: [{ layer: 41, shown: change(6), hidden: change(5) }] }))).toContain(" Then on layer 41, choose Change Filament, to filament 5: the project has");
    expect(noteFor(byChange({ hiddenMarks: [{ layer: 41, shown: { kind: "custom" }, hidden: change(5) }] }))).toContain(" Then delete the custom G-code on layer 41 and choose");
  });

  it("says only that it found no way to print, when a change has no free layer", () => {
    // Every layer from 31 to 41 is taken, so 3 to 5 has nowhere to pause; 4 to 6 has.
    const markedLayers = Array.from({ length: 11 }, (_, i) => 31 + i);
    expect(noteFor(byChange({ markedLayers }))).toBe(
      "Plate 1 uses 6 filaments but no more than 4 at the same height. any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is. To print it, use a version with fewer colors.",
    );
    const hiddenMarks = [6, 18, 25].map((layer) => ({ layer, shown: { kind: "color-change" as const, filament: 3 }, hidden: { kind: "pause" as const } }));
    expect(noteFor(byChange({ markedLayers, hiddenMarks: [...hiddenMarks, { layer: 41, shown: { kind: "pause" }, hidden: { kind: "color-change", filament: 5 } }] }))).toContain(
      "Don't add pauses to it as it is: in Snapmaker Orca, adding one deletes the pauses at layers 6, 18 and 25 and the change to filament 5 at layer 41, which the layer slider doesn't show. To print it, use a version with fewer colors.",
    );
  });

  it("says to leave the slider alone when the plan adds no pause and the slider hides something", () => {
    const hiddenPause = (layer: number) => ({ layer, shown: { kind: "color-change" as const, filament: 6 }, hidden: { kind: "pause" as const } });
    const pauses = [pauseOn(40), pauseOn(50)];
    const one = noteFor(byChange({ pauses, hiddenMarks: [hiddenPause(40)] }));
    expect(one).toContain("Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pause at layer 40, which is still in the project, and any change there deletes it.");
    expect(one).not.toContain("add a pause");
    expect(noteFor(byChange({ pauses, hiddenMarks: [hiddenPause(40), hiddenPause(50)] }))).toContain("it doesn't show the pauses at layers 40 and 50, which are still in the project, and any change there deletes them.");
    const change = { layer: 40, shown: { kind: "pause" as const }, hidden: { kind: "color-change" as const, filament: 5 } };
    expect(noteFor(byChange({ pauses, hiddenMarks: [change] }))).toContain("it doesn't show the change to filament 5 at layer 40, which is still");
    // Hidden custom G-code isn't named, and a plate with nothing hidden gets no line.
    expect(noteFor(byChange({ pauses, hiddenMarks: [{ layer: 40, shown: { kind: "pause" }, hidden: { kind: "custom" } }] }))).not.toContain("layer slider");
    expect(noteFor(byChange({ pauses }))).not.toContain("layer slider");
  });

  /** One color per layer from layer 1 up, each change marked on its layer. */
  const stack = (colors: number[], over: Partial<PlateFilaments> = {}): PlateFilaments => {
    const filaments = [...new Set(colors)].sort((a, b) => a - b).map((slot): PlateFilamentUse => {
      const spans: Array<{ from: number; to: number; firstLayer: number; lastLayer: number }> = [];
      colors.forEach((color, i) => {
        const last = spans[spans.length - 1];
        if (color !== slot) return;
        if (last?.lastLayer === i) Object.assign(last, { lastLayer: i + 1, to: (i + 1) / 5 });
        else spans.push({ from: i / 5, to: (i + 1) / 5, firstLayer: i + 1, lastLayer: i + 1 });
      });
      return { ...use(slot, spans[0]!.from, spans[spans.length - 1]!.to, spans[0]!.firstLayer, spans[spans.length - 1]!.lastLayer), ...(spans.length > 1 ? { spans } : {}) };
    });
    return { plate: 1, filaments, mostAtOnce: 1, markedLayers: colors.flatMap((c, i) => (i > 0 && c !== colors[i - 1] ? [i + 1] : [])), ...over };
  };
  const steps = (plan: ReturnType<typeof planFilamentSwaps>) => plan!.shared.map((h) => [h.filaments, h.swaps.map((s) => s.suggestedLayer ?? s.pauses.map((p) => p.layer))]);

  it("unloads a filament and loads it again when that is what leaves room for the pauses", () => {
    const plate = stack([1, 2, 2, 3, 4, 5, 5, 1]);
    const plan = planFilamentSwaps(plate, 4)!;
    expect(plan.load).toEqual([1, 2, 4, 5]);
    expect(steps(plan)).toEqual([[[1, 3, 1], [3, 7]]]);
    expect(plan.savedPauses).toBeUndefined();
    expect(noteFor(plate)).toBe(
      "Plate 1 uses 5 filaments but no more than 1 at the same height, so some of them take turns on a toolhead. In Snapmaker Orca, add pauses on layers 3 and 7. Load filaments 1, 2, 4 and 5 to start. " +
        "At the pause on layer 3, take out filament 1 and load filament 3. At the pause on layer 7, take out filament 3 and put filament 1 back. Load each one on the toolhead you just emptied. " +
        "These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print: between one pause and the next, only the filaments loaded then should print. " +
        "When you send the print, filament 3 isn't loaded yet, so it can't be matched by its color: put it on the same toolhead as filament 1 yourself.",
    );
    // A pause the file has is used, and only the other one asked for.
    expect(steps(planFilamentSwaps({ ...plate, pauses: [pauseOn(3)], markedLayers: [2, 3, 4, 5, 6, 8] }, 4))).toEqual([[[1, 3, 1], [[3], 7]]]);
    // One free layer less, and there is no way.
    const taken = { ...plate, markedLayers: [2, 4, 5, 6, 7, 8] };
    expect(noteFor(taken)).toContain("any2orca found no way to print this plate");
    expect(planFilamentSwaps(taken, 4)!.shared.flatMap((h) => h.swaps).some((s) => s.suggestedLayer === null)).toBe(true);
  });

  it("plans, or finds no way, when more filaments come back than there are toolheads", () => {
    // All five come back, so none is done before the next one starts.
    const room = stack([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    const plan = planFilamentSwaps(room, 4)!;
    expect(plan.shared.flatMap((h) => h.swaps).every((s) => typeof s.suggestedLayer === "number" && !room.markedLayers!.includes(s.suggestedLayer))).toBe(true);
    expect(noteFor(room)).toMatch(/In Snapmaker Orca, add pauses on layers .* back\./);
    const tight = stack([1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
    const hiddenMarks = [{ layer: 6, shown: { kind: "color-change" as const, filament: 1 }, hidden: { kind: "pause" as const } }];
    expect(noteFor(tight)).toContain("any2orca found no way to print this plate");
    expect(noteFor({ ...tight, hiddenMarks })).toContain("adding one deletes the pause at layer 6, which the layer slider doesn't show.");
  });

  it("claims nothing about a plate too large to search", () => {
    const colors = Array.from({ length: 3000 }, (_, i) => (i % 7) + 1);
    const started = Date.now();
    expect(planFilamentSwaps(stack(colors), 4)).toBeNull();
    expect(planFilamentSwaps(stack(colors.slice(0, 390)), 4)).not.toBeNull();
    expect(Date.now() - started).toBeLessThan(5000);
    expect(noteFor(stack(colors))).not.toContain("no way");
  });

  it("bounds the search for a plate with many filaments and pauses", () => {
    const count = 600;
    const filaments = Array.from({ length: count }, (_, i) => use(i + 1, i / 5, (i + 3) / 5, i + 1, i + 3));
    const started = Date.now();
    planFilamentSwaps({ plate: 1, filaments, mostAtOnce: 3, pauses: Array.from({ length: 600 }, (_, i) => pauseOn(i + 2)) }, 3);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("says a filament that prints on one layer between two others is on that layer", () => {
    const one: PlateFilaments = {
      plate: 1,
      filaments: [use(1, 0, 20, 1, 100), use(2, 0, 20, 1, 100), use(3, 0, 20, 1, 100), use(4, 0, 2, 1, 10), use(5, 4, 4.2, 21, 21), use(6, 6, 20, 31, 100)],
      mostAtOnce: 4,
    };
    expect(noteFor(one)).toContain("Filaments 4, 5 and 6 share one: filament 4 prints up to layer 10, filament 5 on layer 21 and filament 6 from layer 31. ");
  });

  it("says it found no way when only one of the changes has no free layer", () => {
    const full = byChange({ markedLayers: [11, 21, 31, ...Array.from({ length: 11 }, (_, i) => 41 + i)] });
    expect(swapsOf(full)).toEqual([
      [3, 5, { first: 31, last: 41 }, 0, 40],
      [4, 6, { first: 41, last: 51 }, 0, null],
    ]);
    const text = noteFor(full);
    expect(text).toContain("any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for");
    expect(text).not.toContain("add a pause");
    expect(text).not.toContain("These layer numbers");
  });

  it("gives the heights between two color changes when the layers aren't known, and no plan when there is no room", () => {
    const heights = (plate: PlateFilaments) => ({ ...plate, markedLayers: undefined, filaments: plate.filaments.map(({ firstLayer: _first, lastLayer: _last, ...f }) => f) }) as PlateFilaments;
    const room = noteFor(heights(byChange({})));
    expect(room).toContain("add a pause on a layer between 6 mm and 8 mm that has no color change to replace filament 3 with 5, and one on a layer between 8 mm and 10 mm that has no color change to replace filament 4 with 6.");
    // Filament 5 comes in right where 4 ends: the only layer between them has 5's own color change.
    const tight: PlateFilaments = {
      plate: 1,
      filaments: [[1, 0, 20], [2, 0, 20], [3, 0, 20], [4, 0, 8], [5, 8, 20]].map(([slot, from, to]) => ({ slot: slot!, uses: [slot === 5 ? "layer-change" : "object"], from: from!, to: to! })),
      mostAtOnce: 4,
    };
    // Without layers it can't tell whether another order works, so it doesn't say that none does.
    expect(planFilamentSwaps(tight, 4)).toBeNull();
    expect(noteFor(tight)).toContain("so this plate needs filament changes at pauses, which you set up in Snapmaker Orca.");
  });

  it("uses a toolhead nothing has printed on yet before sharing one", () => {
    // Three filaments from the start, a fourth from 10 mm, a fifth from 20 mm: only the fifth shares.
    const plate: PlateFilaments = { plate: 1, filaments: [use(1, 0, 30, 1, 150), use(2, 0, 30, 1, 150), use(3, 0, 5, 1, 25), use(4, 10, 30, 51, 150), use(5, 20, 30, 101, 150)], mostAtOnce: 4 };
    expect(planFilamentSwaps(plate, 4)!.shared.map((h) => h.filaments)).toEqual([[3, 5]]);
  });

  it("gives heights when the plate's layers aren't known", () => {
    const plate: PlateFilaments = { ...cow, filaments: cow.filaments.map((f) => use(f.slot, f.from, f.to)), pauses: [{ height: 13, kind: "pause" }] };
    const plan = planFilamentSwaps(plate, 4)!;
    expect(plan.shared[0]!.swaps[0]!.pauseLayers).toBeUndefined();
    expect(plan.shared[0]!.swaps[0]!.pauses).toEqual(plate.pauses);
    expect(noteFor(plate)).toContain(
      "Filament 5 prints up to 12.66 mm and filament 3 from 14.65 mm, and the project already has a pause at 13 mm, between the two. " +
        "These heights are worked out from the file, not from a slice, so check the sliced preview before you print: filament 5 should end below the pause and filament 3 start above it. Load filaments",
    );
    // No layer numbers here, so nothing about them changing.
    expect(noteFor(plate)).not.toContain("layer height");
  });

  it("has no plan for a plate that fits on the toolheads, or one that needs more at once than there are", () => {
    expect(planFilamentSwaps({ ...cow, filaments: cow.filaments.slice(0, 4) }, 4)).toBeNull();
    expect(planFilamentSwaps({ ...cow, mostAtOnce: 5 }, 4)).toBeNull();
    expect(planFilamentSwaps(cow, 0)).toBeNull();
    // A support filament used the whole height takes a toolhead for the whole print.
    const supported: PlateFilaments = { ...cow, filaments: [...cow.filaments, { slot: 6, uses: ["support"], from: 0, to: 21.513, firstLayer: 1, lastLayer: 228 }], mostAtOnce: 5 };
    expect(planFilamentSwaps(supported, 4)).toBeNull();
  });
});
