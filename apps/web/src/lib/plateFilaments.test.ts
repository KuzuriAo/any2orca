// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planFilamentSwaps, type PlateFilaments } from "any2orca";
import {
  NEUTRAL_SWATCH,
  buildPlateColorList,
  buildPlateSwapSheet,
  U1_TOOLHEADS,
  formatSwapPlanHiddenMarks,
  formatSwapPlanNoWay,
  formatSwapPlanSteps,
  formatSwapPauseRange,
  formatSwapPauseStatus,
  plateFilamentSummary,
  swatchColor,
} from "./plateFilaments";

const uses = (n: number) => Array.from({ length: n }, (_, i) => ({ slot: i + 1, uses: ["object" as const], from: 0, to: 10 }));

describe("plateFilamentSummary", () => {
  it("returns null while the plate fits on the U1's toolheads", () => {
    assert.equal(plateFilamentSummary({ filaments: uses(1), mostAtOnce: 1 }, U1_TOOLHEADS), null);
    assert.equal(plateFilamentSummary({ filaments: uses(4), mostAtOnce: 4 }, U1_TOOLHEADS), null);
  });

  it("marks a plate with more than four filaments that never overlap more than four at once", () => {
    assert.deepEqual(plateFilamentSummary({ filaments: uses(5), mostAtOnce: 3 }, U1_TOOLHEADS), {
      kind: "needs-changes",
      text: "5 filaments, 3 at the same height: prints with filament changes at pauses",
    });
  });

  it("marks a plate that needs more than four filaments at the same height", () => {
    assert.deepEqual(plateFilamentSummary({ filaments: uses(5), mostAtOnce: 5 }, U1_TOOLHEADS), {
      kind: "too-many-at-once",
      text: "Needs 5 filaments at the same height; the U1 prints with 4",
    });
  });
});

describe("swap plan formatting", () => {
  it("formats pause layer ranges and single-layer windows", () => {
    assert.equal(
      formatSwapPauseRange({ after: 5, before: 20, pauseLayers: { first: 26, last: 100 } }),
      "pause on a layer from 26 to 100",
    );
    assert.equal(
      formatSwapPauseRange({ after: 5, before: 5.2, pauseLayers: { first: 26, last: 26 } }),
      "pause on layer 26",
    );
  });

  it("falls back to mm heights when layer numbers are unavailable", () => {
    assert.equal(
      formatSwapPauseRange({ after: 5, before: 20 }),
      "pause between 5 mm and 20 mm",
    );
    assert.equal(
      formatSwapPauseRange({ after: 5.25, before: 12.5 }),
      "pause between 5.25 mm and 12.5 mm",
    );
  });

  it("formats existing pauses and missing-pause status", () => {
    assert.equal(formatSwapPauseStatus({ pauses: [] }), "add a pause in Snapmaker Orca");
    assert.equal(
      formatSwapPauseStatus({ pauses: [{ height: 12, layer: 60, stopsBefore: 60, kind: "pause" }] }),
      "already at layer 60",
    );
    assert.equal(
      formatSwapPauseStatus({
        pauses: [
          { height: 10, layer: 50, stopsBefore: 50, kind: "pause" },
          { height: 12, layer: 60, stopsBefore: 60, kind: "pause" },
        ],
      }),
      "already at layers 50 and 60",
    );
    assert.equal(
      formatSwapPauseStatus({ pauses: [{ height: 12, kind: "pause" }] }),
      "already at 12 mm",
    );
  });

  it("formats swap plan steps for every pause and suggestedLayer case", () => {
    const withPause = formatSwapPlanSteps({
      shared: [
        {
          filaments: [4, 5],
          swaps: [
            {
              outgoing: 4,
              incoming: 5,
              after: 5,
              before: 20,
              pauseLayers: { first: 25, last: 100 },
              pauses: [{ height: 12, layer: 60, stopsBefore: 60, kind: "pause" }],
            },
          ],
        },
      ],
    });
    assert.equal(withPause[0].text, "pause on a layer from 25 to 100; already at layer 60");

    const suggestedOne = formatSwapPlanSteps({
      shared: [
        {
          filaments: [4, 5],
          swaps: [
            {
              outgoing: 4,
              incoming: 5,
              after: 5,
              before: 20,
              pauseLayers: { first: 25, last: 100 },
              pauses: [],
              suggestedLayer: 99,
            },
          ],
        },
      ],
    });
    assert.equal(suggestedOne[0].text, "add a pause on layer 99 in Snapmaker Orca");

    const sharedPause = formatSwapPlanSteps({
      shared: [
        {
          filaments: [3, 5],
          swaps: [
            {
              outgoing: 3,
              incoming: 5,
              after: 2,
              before: 2.4,
              pauseLayers: { first: 10, last: 12 },
              pauses: [],
              suggestedLayer: 11,
            },
          ],
        },
        {
          filaments: [4, 6],
          swaps: [
            {
              outgoing: 4,
              incoming: 6,
              after: 2,
              before: 2.4,
              pauseLayers: { first: 10, last: 12 },
              pauses: [],
              suggestedLayer: 11,
            },
          ],
        },
      ],
    });
    assert.deepEqual(
      sharedPause.map((s) => s.text),
      ["add a pause on layer 11 in Snapmaker Orca", "same pause, on layer 11"],
    );

    const noLayers = formatSwapPlanSteps({
      shared: [
        {
          filaments: [4, 5],
          swaps: [
            {
              outgoing: 4,
              incoming: 5,
              after: 5,
              before: 20,
              pauses: [],
            },
          ],
        },
      ],
    });
    assert.equal(noLayers[0].text, "pause between 5 mm and 20 mm; add a pause in Snapmaker Orca");
  });

  it("formats the no-way message when any swap has suggestedLayer: null", () => {
    const okPlan = {
      shared: [
        {
          filaments: [4, 5],
          swaps: [{ outgoing: 4, incoming: 5, after: 5, before: 20, pauses: [], suggestedLayer: 99 }],
        },
      ],
    };
    assert.equal(formatSwapPlanNoWay(okPlan), null);

    const blockedPlan = {
      shared: [
        {
          filaments: [4, 5],
          swaps: [{ outgoing: 4, incoming: 5, after: 5, before: 5.2, pauses: [], suggestedLayer: null }],
        },
      ],
    };
    assert.equal(
      formatSwapPlanNoWay(blockedPlan),
      "any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is. To print it, use a version with fewer colors.",
    );

    // Ignores hidden custom G-code marks
    assert.equal(
      formatSwapPlanNoWay(blockedPlan, [
        { layer: 8, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "custom" } },
      ]),
      "any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is. To print it, use a version with fewer colors.",
    );

    assert.equal(
      formatSwapPlanNoWay(blockedPlan, [
        { layer: 6, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
        { layer: 18, shown: { kind: "color-change", filament: 3 }, hidden: { kind: "pause" } },
        { layer: 25, shown: { kind: "color-change", filament: 5 }, hidden: { kind: "pause" } },
      ]),
      "any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is: in Snapmaker Orca, adding one deletes the pauses at layers 6, 18 and 25, which the layer slider doesn't show. To print it, use a version with fewer colors.",
    );

    assert.equal(
      formatSwapPlanNoWay(blockedPlan, [
        { layer: 19, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
        { layer: 12, shown: { kind: "pause" }, hidden: { kind: "color-change", filament: 5 } },
      ]),
      "any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is: in Snapmaker Orca, adding one deletes the pause at layer 19 and the change to filament 5 at layer 12, which the layer slider doesn't show. To print it, use a version with fewer colors.",
    );
  });

  it("formats hidden-mark guidance for Case A (no added pauses) and Case B (added pauses)", () => {
    const savedPlan = {
      savedPauses: true as const,
      shared: [
        {
          filaments: [4, 5, 4],
          swaps: [
            { outgoing: 4, incoming: 5, after: 8, before: 8.2, pauses: [{ height: 8.2, layer: 41, stopsBefore: 41, kind: "pause" as const }] },
            { outgoing: 5, incoming: 4, after: 12, before: 12.2, pauses: [{ height: 12.2, layer: 61, stopsBefore: 61, kind: "pause" as const }] },
          ],
        },
      ],
    };

    // Hidden custom G-code is ignored
    assert.deepEqual(
      formatSwapPlanHiddenMarks(savedPlan, [
        { layer: 7, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "custom" } },
      ]),
      [],
    );

    // Case A: single hidden pause
    assert.deepEqual(
      formatSwapPlanHiddenMarks(savedPlan, [
        { layer: 7, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
      ]),
      [
        "Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pause at layer 7, which is still in the project, and any change there deletes it.",
      ],
    );

    // Case A: several hidden pauses
    assert.deepEqual(
      formatSwapPlanHiddenMarks(savedPlan, [
        { layer: 18, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
        { layer: 19, shown: { kind: "color-change", filament: 3 }, hidden: { kind: "pause" } },
        { layer: 20, shown: { kind: "color-change", filament: 5 }, hidden: { kind: "pause" } },
      ]),
      [
        "Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pauses at layers 18, 19 and 20, which are still in the project, and any change there deletes them.",
      ],
    );

    // Case B: one added pause + one hidden pause
    const oneAdded = {
      shared: [
        {
          filaments: [4, 5],
          swaps: [{ outgoing: 4, incoming: 5, after: 5, before: 20, pauses: [], suggestedLayer: 99 }],
        },
      ],
    };
    assert.deepEqual(
      formatSwapPlanHiddenMarks(oneAdded, [
        { layer: 9, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
      ]),
      [
        "Add it even though the project already has a pause at layer 9: the layer slider doesn't show that one, and adding a pause deletes it.",
      ],
    );

    // Case B: several added pauses + several hidden pauses + all three hidden color-change shown kinds
    const twoAdded = {
      shared: [
        {
          filaments: [3, 5],
          swaps: [{ outgoing: 3, incoming: 5, after: 5, before: 10, pauses: [], suggestedLayer: 30 }],
        },
        {
          filaments: [4, 6],
          swaps: [{ outgoing: 4, incoming: 6, after: 12, before: 20, pauses: [], suggestedLayer: 70 }],
        },
      ],
    };
    assert.deepEqual(
      formatSwapPlanHiddenMarks(twoAdded, [
        { layer: 9, shown: { kind: "color-change", filament: 2 }, hidden: { kind: "pause" } },
        { layer: 20, shown: { kind: "color-change", filament: 3 }, hidden: { kind: "pause" } },
        { layer: 6, shown: { kind: "pause" }, hidden: { kind: "color-change", filament: 2 } },
        { layer: 14, shown: { kind: "custom" }, hidden: { kind: "color-change", filament: 2 } },
        { layer: 22, shown: { kind: "color-change", filament: 1 }, hidden: { kind: "color-change", filament: 2 } },
        { layer: 30, shown: { kind: "color-change", filament: 1 }, hidden: { kind: "custom" } },
      ]),
      [
        "Add all of these even though the project already has pauses at layers 9 and 20: the layer slider doesn't show those, and adding a pause deletes them.",
        "Then delete the pause on layer 6 and choose Change Filament there, to filament 2: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it.",
        "Then delete the custom G-code on layer 14 and choose Change Filament there, to filament 2: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it.",
        "Then on layer 22, choose Change Filament, to filament 2: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it.",
      ],
    );
  });
});

describe("swatchColor", () => {
  it("accepts plain 3-, 6- and 8-digit hex colors", () => {
    assert.equal(swatchColor("#abc"), "#abc");
    assert.equal(swatchColor("#0056B8"), "#0056B8");
    assert.equal(swatchColor("#0056B8FF"), "#0056B8FF");
  });

  it("falls back to neutral gray for anything else, including style injection attempts", () => {
    assert.equal(swatchColor(undefined), NEUTRAL_SWATCH);
    assert.equal(swatchColor(""), NEUTRAL_SWATCH);
    assert.equal(swatchColor("red"), NEUTRAL_SWATCH);
    assert.equal(swatchColor("#000000; background-image: url(https://evil.example)"), NEUTRAL_SWATCH);
    assert.equal(swatchColor("#12345"), NEUTRAL_SWATCH);
  });
});

describe("buildPlateSwapSheet", () => {
  const filaments = [1, 2, 3, 4, 5].map((slot) => ({
    slot,
    type: "PLA",
    color: "#112233",
    presetName: `Brand PLA ${slot} @BBL X1C`,
  }));

  it("returns a sheet for a plate with a working swap plan", () => {
    const plate: PlateFilaments = {
      plate: 2,
      filaments: [
        { slot: 1, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 2, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 3, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 4, uses: ["object"], from: 0, to: 5, firstLayer: 1, lastLayer: 25 },
        { slot: 5, uses: ["layer-change"], from: 15, to: 20, firstLayer: 76, lastLayer: 100 },
      ],
      mostAtOnce: 4,
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    const plan = planFilamentSwaps(plate, U1_TOOLHEADS, 0.2);
    const sheet = buildPlateSwapSheet(plan, plate, filaments);
    assert.ok(sheet !== null);
    assert.equal(sheet.plate, 2);
    assert.ok(sheet.sections.length > 0);
  });

  it("returns null for a plate that fits on four toolheads", () => {
    const plate: PlateFilaments = {
      plate: 1,
      filaments: uses(4),
      mostAtOnce: 4,
    };
    const plan = planFilamentSwaps(plate, U1_TOOLHEADS, 0.2);
    assert.equal(plan, null);
    assert.equal(buildPlateSwapSheet(plan, plate, filaments), null);
  });

  it("returns null for a plate that needs more than four filaments at once", () => {
    const plate: PlateFilaments = {
      plate: 6,
      filaments: uses(5),
      mostAtOnce: 5,
    };
    const plan = planFilamentSwaps(plate, U1_TOOLHEADS, 0.2);
    assert.equal(plan, null);
    assert.equal(buildPlateSwapSheet(plan, plate, filaments), null);
  });

  it("returns null for a plate with no way to print (suggestedLayer: null)", () => {
    const plate: PlateFilaments = {
      plate: 2,
      filaments: [
        { slot: 1, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 2, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 3, uses: ["object"], from: 0, to: 20, firstLayer: 1, lastLayer: 100 },
        { slot: 4, uses: ["object"], from: 0, to: 5, firstLayer: 1, lastLayer: 25 },
        { slot: 5, uses: ["layer-change"], from: 5.2, to: 20, firstLayer: 26, lastLayer: 100 },
      ],
      mostAtOnce: 4,
      markedLayers: [25, 26],
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    const plan = planFilamentSwaps(plate, U1_TOOLHEADS, 0.2);
    assert.ok(plan !== null);
    assert.equal(buildPlateSwapSheet(plan, plate, filaments), null);
  });
});

describe("buildPlateColorList", () => {
  const filaments = [1, 2, 3, 4].map((slot) => ({
    slot,
    type: "PLA",
    color: `#11223${slot}`,
    presetName: `Brand PLA ${slot} @BBL X1C`,
  }));

  it("returns a list for a plate with color changes and four filaments or fewer", () => {
    const plate: PlateFilaments = {
      plate: 2,
      filaments: [
        { slot: 1, uses: ["object"], from: 0, to: 1.8, firstLayer: 1, lastLayer: 9 },
        { slot: 2, uses: ["layer-change"], from: 2.0, to: 4.2, firstLayer: 10, lastLayer: 21 },
        { slot: 3, uses: ["layer-change"], from: 4.4, to: 6.0, firstLayer: 22, lastLayer: 30 },
      ],
      mostAtOnce: 1,
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    const list = buildPlateColorList(plate, filaments);
    assert.ok(list !== null);
    assert.equal(list.steps.length, 3);
  });

  it("returns null for a plate in one color with no pause", () => {
    const plate: PlateFilaments = {
      plate: 1,
      filaments: [{ slot: 1, uses: ["object"], from: 0, to: 10, firstLayer: 1, lastLayer: 50 }],
      mostAtOnce: 1,
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    assert.equal(buildPlateColorList(plate, filaments), null);
  });

  it("returns null for a painted plate", () => {
    const plate: PlateFilaments = {
      plate: 3,
      filaments: [
        { slot: 1, uses: ["object"], from: 0, to: 10, firstLayer: 1, lastLayer: 50 },
        { slot: 2, uses: ["paint"], from: 2, to: 8, firstLayer: 11, lastLayer: 40 },
      ],
      mostAtOnce: 2,
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    assert.equal(buildPlateColorList(plate, filaments), null);
  });

  it("returns null for a plate that prints object by object", () => {
    const plate: PlateFilaments = {
      plate: 4,
      filaments: [
        { slot: 1, uses: ["object"], from: 0, to: 1.8, firstLayer: 1, lastLayer: 9 },
        { slot: 2, uses: ["layer-change"], from: 2.0, to: 4.0, firstLayer: 10, lastLayer: 20 },
      ],
      mostAtOnce: 1,
      byObject: true,
      layerHeights: { thinnest: 0.2, thickest: 0.2 },
    };
    assert.equal(buildPlateColorList(plate, filaments), null);
  });
});
