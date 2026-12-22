// SPDX-License-Identifier: AGPL-3.0-or-later
// The plate view says which filaments the selected plate uses, and marks a plate that needs more at the same height
// than the U1 prints with. The project is the shared scene's seven-plate save: six filaments, a painted face on
// plate 3, and five objects on five filaments on plate 6.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { colorList, colorListText, inspect, planFilamentSwaps, swapSheet, swapSheetText } from "any2orca";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { SCHEMES, convertAndWait, demoModel, file, openProject, removeSavePicker, waitForAnimations } from "./helpers";

const sevenPlates = readFileSync(
  fileURLToPath(new URL("../../../packages/core/src/test-fixtures/sources/bambu-studio-2.9.1.70-polymaker-prime-tower.3mf", import.meta.url)),
);

test.beforeEach(async ({ page }) => {
  await removeSavePicker(page);
  await page.goto("/");
});

const slotsShown = (page: import("@playwright/test").Page) =>
  page.locator('[data-testid="plate-filaments"] .plate-filament-slot').evaluateAll((els) => els.map((el) => el.textContent ?? ""));

test("the plate view lists the selected plate's filaments and marks the plate that needs five at once", async ({ page }) => {
  await openProject(page, "seven-plates.3mf", sevenPlates);

  const row = page.getByTestId("plate-filaments");
  await expect(row).toBeVisible();
  await expect(row.locator(".plate-filaments-label")).toHaveText("Plate 1 uses");
  expect(await slotsShown(page)).toEqual(["filament 1", "filament 2", "filament 3"]);
  await expect(page.getByTestId("plate-filaments-flag")).toHaveCount(0);

  // Plate 3's third filament is painted on a face of its cube.
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 3" }).click();
  expect(await slotsShown(page)).toEqual(["filament 1", "filament 2", "filament 3"]);

  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  expect(await slotsShown(page)).toEqual(["filament 4"]);

  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 6" }).click();
  await expect(row.locator(".plate-filaments-label")).toHaveText("Plate 6 uses");
  expect(await slotsShown(page)).toEqual(["filament 1", "filament 2", "filament 3", "filament 5", "filament 6"]);
  const flag = page.getByTestId("plate-filaments-flag");
  await expect(flag).toHaveText("Needs 5 filaments at the same height; the U1 prints with 4");
  await expect(flag).toHaveClass(/is-over/);

  // Each swatch has its filament's color from the project.
  const colors = await row.locator(".plate-filament-dot").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(colors).toEqual(["rgb(0, 0, 0)", "rgb(255, 255, 255)", "rgb(0, 86, 184)", "rgb(91, 101, 121)", "rgb(236, 0, 140)"]);
});

test("after converting, the plate view still lists them and the notes show filament color chips for the plate that can't print as it is", async ({ page }) => {
  await openProject(page, "seven-plates.3mf", sevenPlates);
  await convertAndWait(page);

  const banner = page.getByTestId("status-warning");
  await expect(banner).toContainText("Plate 6 needs 5 filaments at the same height");
  const warningChips = banner.getByTestId("warning-filaments").first();
  await expect(warningChips).toBeVisible();
  const warningSlots = await warningChips
    .locator(".warning-filament-slot")
    .evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(warningSlots).toEqual(["filament 1", "filament 2", "filament 3", "filament 5", "filament 6"]);
  const warningColors = await warningChips
    .locator(".warning-filament-dot")
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(warningColors).toEqual(["rgb(0, 0, 0)", "rgb(255, 255, 255)", "rgb(0, 86, 184)", "rgb(91, 101, 121)", "rgb(236, 0, 140)"]);

  await waitForAnimations(page);
  const axeResults = await new AxeBuilder({ page }).include('[data-testid="status-warning"]').analyze();
  expect(axeResults.violations).toEqual([]);

  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 6" }).click();
  expect(await slotsShown(page)).toEqual(["filament 1", "filament 2", "filament 3", "filament 5", "filament 6"]);
  await expect(page.getByTestId("plate-filaments-flag")).toHaveText("Needs 5 filaments at the same height; the U1 prints with 4");
});

test("the demo project's plates show their filaments with no mark", async ({ page }) => {
  await openProject(page, "demo-model.3mf", demoModel);
  await expect(page.getByTestId("plate-filaments")).toBeVisible();
  expect((await slotsShown(page)).length).toBeGreaterThan(0);
  await expect(page.getByTestId("plate-filaments-flag")).toHaveCount(0);
});

test("the plate view with its filament row and mark has no accessibility violations @appearance", async ({ page }) => {
  await openProject(page, "seven-plates.3mf", sevenPlates);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 6" }).click();
  await expect(page.getByTestId("plate-filaments-flag")).toBeVisible();
  // The tab just clicked fades to its active color; a check in the middle of that reads a color it never rests on.
  await waitForAnimations(page);
  const results = await new AxeBuilder({ page }).include(".visualizer-container").analyze();
  expect(results.violations).toEqual([]);
});

function buildSeventeenFilamentFixture(): Buffer {
  const entries = unzipSync(new Uint8Array(sevenPlates));
  const settingsKey = "Metadata/project_settings.config";
  const settings = JSON.parse(strFromU8(entries[settingsKey])) as Record<string, unknown>;
  const n = (settings.filament_colour as unknown[]).length;
  const count = 17;
  for (const [key, value] of Object.entries(settings)) {
    if (!Array.isArray(value)) continue;
    if (key === "flush_volumes_matrix" && value.length === n * n) {
      settings[key] = Array.from({ length: count * count }, (_, i) => (Math.floor(i / count) === i % count ? "0" : "300"));
    } else if (key === "filament_colour" && value.length === n) {
      settings[key] = [...value, ...Array.from({ length: count - n }, (_, idx) => (n + idx === 16 ? "#FF6600" : "#CCCCCC"))];
    } else if (value.length === n) {
      settings[key] = [...value, ...Array.from({ length: count - n }, () => value[0])];
    } else if (value.length === 2 * n) {
      settings[key] = [...value, ...Array.from({ length: count - n }, () => [value[0], value[1]]).flat()];
    }
  }
  entries[settingsKey] = strToU8(JSON.stringify(settings));
  const objKey = "3D/Objects/object_6.model";
  entries[objKey] = strToU8(strFromU8(entries[objKey]).replaceAll('paint_color="0C"', 'paint_color="EC"'));
  return Buffer.from(zipSync(entries, { level: 0 }));
}

test("the filament 17 warning shows color chips for both filament 1 and filament 17", async ({ page }) => {
  const seventeenFilaments = buildSeventeenFilamentFixture();
  await openProject(page, "seventeen-filaments.3mf", seventeenFilaments);
  await convertAndWait(page);

  const banner = page.getByTestId("status-warning");
  await expect(banner).toContainText("Check plate 3 before printing.");
  await expect(banner).toContainText("can skip filament 17 on some layers when filament 1 is on the same plate");

  const firstChips = banner.getByTestId("warning-filaments").first();
  await expect(firstChips).toBeVisible();
  const slots = await firstChips
    .locator(".warning-filament-slot")
    .evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(slots).toEqual(["filament 1", "filament 17"]);
  const colors = await firstChips
    .locator(".warning-filament-dot")
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(colors).toEqual(["rgb(0, 0, 0)", "rgb(255, 102, 0)"]);
});

test("opening the filament detail modal by keyboard from a plate or banner chip returns focus on Escape and Close", async ({ page }) => {
  await openProject(page, "seven-plates.3mf", sevenPlates);

  const dialog = page.locator('[role="dialog"][aria-labelledby="filament-modal-title"]');

  // Keyboard-only flow from plate view chip -> Enter -> Escape -> focus returns to chip
  const plateChip = page.locator('[data-testid="plate-filaments"] .plate-filament-btn', { hasText: "filament 3" });
  await plateChip.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Filament slot 3 (in the source file)");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(plateChip).toBeFocused();

  // Keyboard-only flow from warning banner chip -> Enter -> Close button -> focus returns to chip
  await convertAndWait(page);
  const bannerChip = page.locator('[data-testid="status-warning"] .warning-filament-btn', { hasText: "filament 6" });
  await bannerChip.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Filament slot 6 (in the source file)");
  await dialog.getByRole("button", { name: "Close filament details" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(bannerChip).toBeFocused();
});

test("in the batch view, plate chips open the right file's filament modal and conversion notes show chips", async ({ page }) => {
  await page.getByTestId("file-input").setInputFiles([
    file("batch-demo.3mf", demoModel),
    file("batch-seven.3mf", sevenPlates),
  ]);
  await expect(page.getByRole("button", { name: /Convert All/i })).toBeVisible();

  // Expand the second staged file (sevenPlates) and click filament 6 on Plate 6
  const secondExpandBtn = page.locator(".card-expand-btn").nth(1);
  await secondExpandBtn.click();
  const secondCard = page.locator(".staged-card").nth(1);
  await secondCard.locator(".plate-tabs .tab-btn", { hasText: "Plate 6" }).click();
  const slot6Chip = secondCard.locator('[data-testid="plate-filaments"] .plate-filament-btn', { hasText: "filament 6" });
  await slot6Chip.click();

  const dialog = page.locator('[role="dialog"][aria-labelledby="filament-modal-title"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Filament slot 6 (in the source file)");
  await expect(dialog).toContainText("#EC008C");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(slot6Chip).toBeFocused();

  // Convert batch and verify second file's Conversion Notes show filament chips
  await page.getByRole("button", { name: /Convert All/i }).click();
  await expect(page.getByTestId("download-batch-zip")).toBeVisible({ timeout: 30_000 });
  const batchWarningChips = secondCard.getByTestId("batch-warning-filaments").first();
  await expect(batchWarningChips).toBeVisible();
  const batchSlots = await batchWarningChips
    .locator(".batch-warning-filament-slot")
    .evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(batchSlots).toEqual(["filament 1", "filament 2", "filament 3", "filament 5", "filament 6"]);
});

function buildSwapPlanFixture(withPause: boolean): Buffer {
  const entries = unzipSync(new Uint8Array(sevenPlates));
  const toolChangesXml = [
    [5, 1],
    [10, 2],
    [15, 3],
    [20, 5],
  ]
    .map(([z, extruder]) => `<layer top_z="${z}" type="2" extruder="${extruder}" color="" extra="" gcode=""/>`)
    .join("\n");
  const pauseXml = withPause
    ? `<layer top_z="12" type="1" extruder="1" color="" extra="" gcode="M601"/>\n`
    : "";
  const customGcode = `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="2"/>\n${toolChangesXml}\n${pauseXml}<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n`;
  entries["Metadata/custom_gcode_per_layer.xml"] = strToU8(customGcode);
  return Buffer.from(zipSync(entries, { level: 0 }));
}

test("plate view shows the swap plan with filament chips before and after converting, with and without a pause, and keyboard focus returns from chips", async ({ page }) => {
  // 1. With a pause already at layer 60
  await openProject(page, "swap-with-pause.3mf", buildSwapPlanFixture(true));
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();

  const plan = page.getByTestId("plate-swap-plan");
  await expect(plan).toBeVisible();
  await expect(page.getByTestId("plate-filaments-flag")).toHaveCount(0);

  const loadLine = page.getByTestId("swap-plan-load");
  await expect(loadLine).toContainText("Load");
  await expect(loadLine).toContainText("to start");
  const loadSlots = await loadLine.locator(".plate-filament-slot").evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(loadSlots).toEqual(["filament 1", "filament 2", "filament 3", "filament 4"]);

  const stepLine = page.getByTestId("swap-plan-step");
  await expect(stepLine).toHaveCount(1);
  const stepSlots = await stepLine.locator(".plate-filament-slot").evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(stepSlots).toEqual(["filament 4", "filament 5"]);
  await expect(stepLine).toContainText("pause on a layer from 25 to 100");
  await expect(stepLine).toContainText("already at layer 60");
  expect((await plan.textContent()) ?? "").not.toMatch(/toolhead\s+\d/i);

  // Keyboard through a swap plan chip: Enter opens modal, Escape returns focus to the chip
  const chip5 = stepLine.locator(".plate-filament-btn", { hasText: "filament 5" });
  await chip5.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator('[role="dialog"][aria-labelledby="filament-modal-title"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Filament slot 5 (in the source file)");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(chip5).toBeFocused();

  // Convert and verify both the plate swap plan and the banner note + chips
  await convertAndWait(page);
  const banner = page.getByTestId("status-warning");
  await expect(banner).toContainText("Plate 2 uses 5 filaments");
  await expect(banner).toContainText("already has a pause at layer 60");
  const plate2Note = banner.locator(".warning-item", { hasText: "Plate 2 uses 5 filaments" });
  const plate2Chips = await plate2Note
    .locator(".warning-filament-slot")
    .evaluateAll((els) => els.map((el) => el.textContent ?? ""));
  expect(plate2Chips).toEqual(["filament 1", "filament 2", "filament 3", "filament 4", "filament 5"]);

  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-plan-step")).toContainText("already at layer 60");

  // 2. Without a pause: names the one layer to add a pause on
  await openProject(page, "swap-without-pause.3mf", buildSwapPlanFixture(false));
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-plan-step")).toContainText("add a pause on layer 99 in Snapmaker Orca");
});

test("swap plan and banner note pass axe and wrap cleanly in light and dark themes at 1440px and 390px @appearance", async ({ page }) => {
  const fixture = buildSwapPlanFixture(true);
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await openProject(page, "swap-with-pause.3mf", fixture);
    await convertAndWait(page);
    await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
    await expect(page.getByTestId("plate-swap-plan")).toBeVisible();

    for (const width of [1440, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await waitForAnimations(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `no horizontal overflow at ${width}px (${scheme})`).toBeLessThanOrEqual(0);
      const plateAxe = await new AxeBuilder({ page }).include(".visualizer-container").analyze();
      expect(plateAxe.violations, `axe clean on plate view at ${width}px (${scheme})`).toEqual([]);
      const bannerAxe = await new AxeBuilder({ page }).include('[data-testid="status-warning"]').analyze();
      expect(bannerAxe.violations, `axe clean on banner at ${width}px (${scheme})`).toEqual([]);
    }
  }
});

test("plate view renders a saved-pauses plan that repeats the same pair twice and shows hidden-pause guidance", async ({ page }) => {
  const entries = unzipSync(new Uint8Array(sevenPlates));
  const layers: Array<[number, number, number]> = [
    [2, 2, 1],
    [4, 2, 2],
    [6, 2, 3],
    [8, 2, 5],
    [8, 1, 1],
    [10, 2, 1],
    [12, 2, 2],
    [14, 2, 3],
    [16, 2, 4],
    [16, 1, 1],
    [18, 2, 1],
    [20, 2, 2],
    [22, 2, 3],
    [24, 2, 5],
    [24, 1, 1],
  ];
  const xml = layers
    .map(([z, type, ext]) => `<layer top_z="${z}" type="${type}" extruder="${ext}" color="" extra="" gcode="${type === 1 ? "M601" : ""}"/>`)
    .join("\n");
  entries["Metadata/custom_gcode_per_layer.xml"] = strToU8(
    `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="2"/>\n${xml}\n<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n`,
  );
  const fixture = Buffer.from(zipSync(entries, { level: 0 }));

  await openProject(page, "repeated-pair-saved-pauses.3mf", fixture);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();

  await expect(page.getByTestId("swap-plan-saved")).toHaveText("The project's pauses already work as saved.");
  const steps = page.getByTestId("swap-plan-step");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("already at layer 40");
  await expect(steps.nth(1)).toContainText("already at layer 80");
  await expect(steps.nth(2)).toContainText("already at layer 120");
  await expect(page.getByTestId("swap-plan-hidden")).toHaveText(
    "Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show the pauses at layers 40, 80 and 120, which are still in the project, and any change there deletes them.",
  );
});

test("Copy steps puts exact swapSheetText on clipboard, and buttons are hidden when there is no sheet", async ({ page }) => {
  const fixture = buildSwapPlanFixture(true);
  const insp = inspect(new Uint8Array(fixture));
  const plate2 = insp.plateFilaments!.find((p) => p.plate === 2)!;
  const plan = planFilamentSwaps(plate2, 4, insp.layerHeight ?? undefined)!;
  const expectedText = swapSheetText(swapSheet(plan, plate2, insp.filaments)!);

  await page.addInitScript(() => {
    (window as any).__copiedSteps = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as any).__copiedSteps = text;
        },
      },
      configurable: true,
    });
  });
  await page.goto("/");

  await openProject(page, "swap-with-pause.3mf", fixture);

  // Plate 1 fits on 4 toolheads: no buttons
  await expect(page.getByTestId("swap-sheet-copy")).toHaveCount(0);
  await expect(page.getByTestId("swap-sheet-print")).toHaveCount(0);

  // Plate 6 needs 5 at once: no buttons
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 6" }).click();
  await expect(page.getByTestId("swap-sheet-copy")).toHaveCount(0);
  await expect(page.getByTestId("swap-sheet-print")).toHaveCount(0);

  // Plate 2 has a swap sheet: both buttons appear and Copy steps writes exact text
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-sheet-copy")).toBeVisible();
  await expect(page.getByTestId("swap-sheet-print")).toBeVisible();
  await page.getByTestId("swap-sheet-copy").click();
  await expect(page.getByTestId("swap-sheet-copy-status")).toHaveText("Copied.");
  const copied = await page.evaluate(() => (window as any).__copiedSteps);
  expect(copied).toBe(expectedText);

  // No-way plate: no buttons
  const noWayEntries = unzipSync(new Uint8Array(sevenPlates));
  const blockedXml = [
    [5.0, 1],
    [5.2, 2],
    [5.4, 3],
    [5.6, 5],
  ]
    .map(([z, ext]) => `<layer top_z="${z}" type="2" extruder="${ext}" color="" extra="" gcode=""/>`)
    .join("\n");
  noWayEntries["Metadata/custom_gcode_per_layer.xml"] = strToU8(
    `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="2"/>\n${blockedXml}\n<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n`,
  );
  await openProject(page, "no-way.3mf", Buffer.from(zipSync(noWayEntries, { level: 0 })));
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-plan-no-way")).toBeVisible();
  await expect(page.getByTestId("swap-sheet-copy")).toHaveCount(0);
  await expect(page.getByTestId("swap-sheet-print")).toHaveCount(0);
});

test("Print steps renders only the sheet in print media with boxes, swatches, and cleans up on afterprint", async ({ page }) => {
  const fixture = buildSwapPlanFixture(true);
  const insp = inspect(new Uint8Array(fixture));
  const plate2 = insp.plateFilaments!.find((p) => p.plate === 2)!;
  const plan = planFilamentSwaps(plate2, 4, insp.layerHeight ?? undefined)!;
  const sheet = swapSheet(plan, plate2, insp.filaments)!;

  await page.addInitScript(() => {
    (window as any).__printCalls = 0;
    window.print = () => {
      (window as any).__printCalls += 1;
    };
  });
  await page.goto("/");

  await openProject(page, "swap-with-pause.3mf", fixture);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();

  await page.getByTestId("swap-sheet-print").click();
  expect(await page.evaluate(() => (window as any).__printCalls)).toBe(1);

  await page.emulateMedia({ media: "print" });

  const sheetPage = page.getByTestId("swap-sheet-page");
  await expect(sheetPage).toBeVisible();
  await expect(page.locator("#app")).toBeHidden();
  const minHeights = await page.evaluate(() => ({
    html: getComputedStyle(document.documentElement).minHeight,
    body: getComputedStyle(document.body).minHeight,
  }));
  expect(minHeights).toEqual({ html: "0px", body: "0px" });

  await expect(sheetPage.getByTestId("swap-sheet-file")).toHaveText("swap-with-pause.3mf");
  await expect(sheetPage.locator("h1")).toHaveText(sheet.title);
  await expect(sheetPage).toContainText("The number after a filament's name is its number in Snapmaker Orca.");

  const expectedSteps = sheet.sections.flatMap((s) => s.steps);
  const stepEls = sheetPage.locator(".swap-sheet-step");
  await expect(stepEls).toHaveCount(expectedSteps.length);
  for (let i = 0; i < expectedSteps.length; i++) {
    const step = expectedSteps[i];
    const el = stepEls.nth(i);
    await expect(el.locator(".swap-sheet-step-text")).toHaveText(step.text);
    await expect(el.getByTestId("swap-sheet-box")).toHaveCount(step.todo ? 1 : 0);
    const swatches = el.getByTestId("swap-sheet-swatch");
    await expect(swatches).toHaveCount(step.filaments.length);
    const slots = await swatches.evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute("data-slot"))));
    expect(slots).toEqual(step.filaments);
  }

  // afterprint removes the sheet and restores normal print of the page
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.getByTestId("swap-sheet-page")).toHaveCount(0);
  await expect(page.locator("#app")).toBeVisible();
});

test("filament name with HTML payload shows as plain text in the printed swap sheet", async ({ page }) => {
  const payload = "<img src=x onerror=window.__xss=1>";
  const entries = unzipSync(new Uint8Array(buildSwapPlanFixture(true)));
  const configKey = "Metadata/project_settings.config";
  const settings = JSON.parse(strFromU8(entries[configKey]));
  settings.filament_settings_id[4] = `${payload} @BBL X1C`;
  entries[configKey] = strToU8(JSON.stringify(settings));
  const xssFixture = Buffer.from(zipSync(entries, { level: 0 }));

  await page.addInitScript(() => {
    (window as any).__xss = 0;
    window.print = () => {};
  });
  await page.goto("/");

  await openProject(page, "xss-filament.3mf", xssFixture);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await page.getByTestId("swap-sheet-print").click();
  await page.emulateMedia({ media: "print" });

  const sheetPage = page.getByTestId("swap-sheet-page");
  await expect(sheetPage).toBeVisible();
  await expect(sheetPage).toContainText(payload);
  await expect(sheetPage.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__xss)).toBe(0);
});

function buildThreeColorLayerFixture(): Buffer {
  const entries = unzipSync(new Uint8Array(sevenPlates));
  const toolChangesXml = [
    [5, 1],
    [10, 2],
  ]
    .map(([z, extruder]) => `<layer top_z="${z}" type="2" extruder="${extruder}" color="" extra="" gcode=""/>`)
    .join("\n");
  entries["Metadata/custom_gcode_per_layer.xml"] = strToU8(
    `<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="2"/>\n${toolChangesXml}\n<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n`,
  );
  return Buffer.from(zipSync(entries, { level: 0 }));
}

test("Copy color list works for 4 filaments or fewer, matches colorListText before and after conversion, and shows HelpTip", async ({ page }) => {
  const fixture = buildThreeColorLayerFixture();
  const insp = inspect(new Uint8Array(fixture));
  const plate2 = insp.plateFilaments!.find((p) => p.plate === 2)!;
  const expectedText = colorListText(colorList(plate2, insp.filaments)!);

  await page.addInitScript(() => {
    (window as any).__copiedColorList = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as any).__copiedColorList = text;
        },
      },
      configurable: true,
    });
  });
  await page.goto("/");

  await openProject(page, "three-color-layers.3mf", fixture);

  // Plate 1 is one color: no Copy color list button
  await expect(page.getByTestId("color-list-copy")).toHaveCount(0);

  // Plate 2 has 3 colors by layer and no swap plan: only Copy color list appears
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-sheet-copy")).toHaveCount(0);
  await expect(page.getByTestId("swap-sheet-print")).toHaveCount(0);
  await expect(page.getByTestId("color-list-copy")).toBeVisible();

  await page.getByTestId("color-list-help").click();
  await expect(page.locator("[role=dialog], [id^=helptip-popover-color-list-]").first()).toContainText(
    "The colors by layer, to paste into your model's description.",
  );
  await page.keyboard.press("Escape");

  await page.getByTestId("color-list-copy").click();
  await expect(page.getByTestId("color-list-copy-status")).toHaveText("Copied.");
  expect(await page.evaluate(() => (window as any).__copiedColorList)).toBe(expectedText);

  // After converting, Copy color list still copies the exact same text from the opened file
  await convertAndWait(page);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await page.evaluate(() => {
    (window as any).__copiedColorList = "";
  });
  await page.getByTestId("color-list-copy").click();
  await expect(page.getByTestId("color-list-copy-status")).toHaveText("Copied.");
  expect(await page.evaluate(() => (window as any).__copiedColorList)).toBe(expectedText);
});

test("on a plate with both Copy steps and Copy color list, Copied. shows only for the selected button", async ({ page }) => {
  const fixture = buildSwapPlanFixture(true);
  const insp = inspect(new Uint8Array(fixture));
  const plate2 = insp.plateFilaments!.find((p) => p.plate === 2)!;
  const expectedColorList = colorListText(colorList(plate2, insp.filaments)!);

  await page.addInitScript(() => {
    (window as any).__lastCopied = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as any).__lastCopied = text;
        },
      },
      configurable: true,
    });
  });
  await page.goto("/");

  await openProject(page, "swap-and-colors.3mf", fixture);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();

  await expect(page.getByTestId("swap-sheet-copy")).toBeVisible();
  await expect(page.getByTestId("swap-sheet-print")).toBeVisible();
  await expect(page.getByTestId("color-list-copy")).toBeVisible();

  await page.getByTestId("swap-sheet-copy").click();
  await expect(page.getByTestId("swap-sheet-copy-status")).toHaveText("Copied.");
  await expect(page.getByTestId("color-list-copy-status")).toHaveText("");

  // Switching plates clears status; clicking Copy color list sets only its own status
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 1" }).click();
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await expect(page.getByTestId("swap-sheet-copy-status")).toHaveText("");

  await page.getByTestId("color-list-copy").click();
  await expect(page.getByTestId("color-list-copy-status")).toHaveText("Copied.");
  await expect(page.getByTestId("swap-sheet-copy-status")).toHaveText("");
  expect(await page.evaluate(() => (window as any).__lastCopied)).toBe(expectedColorList);
});

test("when Copy color list fails, the fallback text box shows the list with HTML payloads as plain text", async ({ page }) => {
  const payload = "<img src=x onerror=window.__xss=1>";
  const entries = unzipSync(new Uint8Array(buildThreeColorLayerFixture()));
  const configKey = "Metadata/project_settings.config";
  const settings = JSON.parse(strFromU8(entries[configKey]));
  settings.filament_settings_id[0] = `${payload} @BBL X1C`;
  entries[configKey] = strToU8(JSON.stringify(settings));
  const xssFixture = Buffer.from(zipSync(entries, { level: 0 }));

  const insp = inspect(new Uint8Array(xssFixture));
  const plate2 = insp.plateFilaments!.find((p) => p.plate === 2)!;
  const expectedText = colorListText(colorList(plate2, insp.filaments)!);

  await page.addInitScript(() => {
    (window as any).__xss = 0;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("clipboard denied");
        },
      },
      configurable: true,
    });
    document.execCommand = () => false;
  });
  await page.goto("/");

  await openProject(page, "xss-color-list.3mf", xssFixture);
  await page.locator(".plate-tabs .tab-btn", { hasText: "Plate 2" }).click();
  await page.getByTestId("color-list-copy").click();

  await expect(page.getByTestId("color-list-copy-status")).toHaveText(
    "Couldn't copy. Select the text below instead.",
  );
  const box = page.getByTestId("color-list-copy-text");
  await expect(box).toBeVisible();
  await expect(box).toHaveValue(expectedText);
  expect(await box.inputValue()).toContain(payload);
  expect(await page.evaluate(() => (window as any).__xss)).toBe(0);
});
