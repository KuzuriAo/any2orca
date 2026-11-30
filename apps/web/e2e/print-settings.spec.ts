// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { convertAndWait, file, openProject, removeSavePicker, settingsOf, stampOf, waitForAnimations } from "./helpers";

const __dirname = dirname(fileURLToPath(import.meta.url));
const resetFixture = readFileSync(
  resolve(__dirname, "../../../packages/core/src/test-fixtures/sources/orcaslicer-2.5.3-reset.3mf"),
);
const freshResetFixture = readFileSync(
  resolve(__dirname, "../../../packages/core/src/test-fixtures/sources/orcaslicer-2.5.3-fresh-reset.3mf"),
);
const markedFixture = readFileSync(
  resolve(__dirname, "../../../packages/core/src/test-fixtures/sources/bambu-studio-2.8.4.57-beta.3mf"),
);

const RESAVED_NOTE_OPENING =
  "This project was saved again in a second slicer that doesn't mark the creator's print settings as changed";

async function downloadConverted(page: Page): Promise<Uint8Array> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("download-button").click(),
  ]);
  return new Uint8Array(readFileSync((await download.path())!));
}

test.beforeEach(async ({ page }) => {
  await removeSavePicker(page);
  await page.goto("/");
});

test("re-saved project shows unmarked-settings note and switch, and keeps creator settings when turned on", async ({ page }) => {
  await openProject(page, "orcaslicer-2.5.3-reset.3mf", resetFixture);
  await convertAndWait(page);

  const toggle = page.getByRole("switch", { name: "Keep this file's print settings", exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  const warningBanner = page.getByTestId("status-warning");
  await expect(warningBanner).toBeVisible();
  await expect(warningBanner).toContainText(RESAVED_NOTE_OPENING);

  // Default conversion uses U1 tuned values (2 wall loops)
  const defaultBytes = await downloadConverted(page);
  expect(settingsOf(defaultBytes).wall_loops).toBe("2");

  // Turn on via the in-place button beside the note
  const enableBtn = page.getByTestId("enable-file-print-settings");
  await expect(enableBtn).toBeVisible();
  await enableBtn.click();

  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(warningBanner).toContainText("Kept 20 of this file's print settings");
  await expect(page.getByTestId("enable-file-print-settings")).toHaveCount(0);

  const keptBytes = await downloadConverted(page);
  const keptSettings = settingsOf(keptBytes);
  expect(keptSettings.wall_loops).toBe("3");
  expect(keptSettings.top_surface_pattern).toBe("concentric");
  expect(keptSettings.sparse_infill_pattern).toBe("gyroid");

  const stamp = stampOf(keptBytes) as { options?: { printSettings?: string } } | null;
  expect(stamp?.options?.printSettings).toBe("file");

  // Reloading in the same session remembers the choice
  await page.reload();
  await openProject(page, "orcaslicer-2.5.3-reset.3mf", resetFixture);
  await convertAndWait(page);
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("status-warning")).toContainText("Kept 20 of this file's print settings");

  // Turning the switch back off re-converts to default values and restores the note
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("status-warning")).toContainText(RESAVED_NOTE_OPENING);
  await expect(page.getByTestId("enable-file-print-settings")).toBeVisible();
  const revertedBytes = await downloadConverted(page);
  expect(settingsOf(revertedBytes).wall_loops).toBe("2");
});

test("ordinary Bambu project hides the switch and shows no unmarked-settings note or button", async ({ page }) => {
  await openProject(page, "bambu-studio-2.8.4.57-beta.3mf", markedFixture);
  await convertAndWait(page);

  await expect(page.getByTestId("print-settings-toggle")).toHaveCount(0);
  await expect(page.getByTestId("enable-file-print-settings")).toHaveCount(0);
  const warningText = (await page.getByTestId("status-warning").count()) > 0
    ? await page.getByTestId("status-warning").textContent()
    : "";
  expect(warningText).not.toContain(RESAVED_NOTE_OPENING);
});

test("OrcaSlicer project saved with fresh settings that kept its marks hides the switch and converts its own values", async ({ page }) => {
  await openProject(page, "orcaslicer-2.5.3-fresh-reset.3mf", freshResetFixture);
  await convertAndWait(page);

  await expect(page.getByTestId("print-settings-toggle")).toHaveCount(0);
  await expect(page.getByTestId("enable-file-print-settings")).toHaveCount(0);
  const warningText = (await page.getByTestId("status-warning").count()) > 0
    ? await page.getByTestId("status-warning").textContent()
    : "";
  expect(warningText).not.toContain(RESAVED_NOTE_OPENING);

  const bytes = await downloadConverted(page);
  const settings = settingsOf(bytes);
  expect(settings.wall_loops).toBe("3");
  expect(settings.top_surface_pattern).toBe("concentric");
  expect(settings.sparse_infill_pattern).toBe("gyroid");
});

test("batch conversions show the switch when a re-saved file is present and apply it only to unmarked files", async ({ page }) => {
  await page.getByTestId("file-input").setInputFiles([
    file("orcaslicer-2.5.3-reset.3mf", resetFixture),
    file("bambu-studio-2.8.4.57-beta.3mf", markedFixture),
  ]);
  await expect(page.getByTestId("batch-view")).toBeVisible();

  const toggle = page.getByRole("switch", { name: "Keep this file's print settings", exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: /Convert All/ }).click();
  const zipButton = page.getByTestId("download-batch-zip");
  await expect(zipButton).toBeEnabled({ timeout: 60_000 });

  // Verify the downloaded batch ZIP keeps wall_loops = "3" for the reset file and omits printSettings: "file" on the ordinary file
  const [download] = await Promise.all([page.waitForEvent("download"), zipButton.click()]);
  const entries = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
  const resetEntry = Object.entries(entries).find(([name]) => name.includes("orcaslicer-2.5.3-reset") && name.endsWith(".3mf"));
  const markedEntry = Object.entries(entries).find(([name]) => name.includes("bambu-studio-2.8.4.57-beta") && name.endsWith(".3mf"));
  expect(resetEntry).toBeTruthy();
  expect(markedEntry).toBeTruthy();
  expect(settingsOf(resetEntry![1]).wall_loops).toBe("3");
  const markedStamp = stampOf(markedEntry![1]) as { options?: { printSettings?: string } } | null;
  expect(markedStamp?.options?.printSettings).not.toBe("file");

  // Expand the reset fixture card if collapsed and verify Kept 20 note
  const resetHeader = page.locator('[id^="batch-header-"]').filter({ hasText: "orcaslicer-2.5.3-reset.3mf" }).first();
  if ((await resetHeader.getAttribute("aria-expanded")) !== "true") {
    await resetHeader.click();
  }
  await expect(page.locator(".warning-note-box").first()).toContainText("Kept 20 of this file's print settings");
});

test("unmarked-settings note wraps cleanly at 390 px and passes axe in light and dark themes", { tag: "@appearance" }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openProject(page, "orcaslicer-2.5.3-reset.3mf", resetFixture);
  await convertAndWait(page);

  const warningBanner = page.getByTestId("status-warning");
  await expect(warningBanner).toBeVisible();
  await expect(warningBanner).toContainText(RESAVED_NOTE_OPENING);

  // No horizontal overflow at 390 px
  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(hasOverflow).toBe(false);

  // Help popover opens and describes the option
  await page.getByTestId("helptip-btn-print-settings").click();
  await expect(page.locator("#helptip-popover-print-settings")).toBeVisible();
  await page.keyboard.press("Escape");

  for (const theme of ["dark", "light"] as const) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await waitForAnimations(page);
    const violations = (await new AxeBuilder({ page }).include("[data-testid='status-warning']").analyze()).violations;
    expect(violations).toEqual([]);
  }
});
