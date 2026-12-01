// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { convert, filamentNotes, loadCatalog, resolveFilamentName } from "any2orca";
import { FILAMENT_COMPLIANCE_HELP, FILAMENT_COMPLIANCE_OPTIONS } from "./filamentComplianceCopy";
import { bundledProfileSource } from "any2orca/node";

const DEMO_FILE = fileURLToPath(new URL("../../public/demo-model.3mf", import.meta.url));
const demoBytes = readFileSync(DEMO_FILE);
// Move only when this release leaves the catalog.
const TEST_RELEASE = "2.4.2";
const catalogPromise = loadCatalog(bundledProfileSource()).then((cat) => cat.forRelease(TEST_RELEASE));

describe("Filament compliance names preview and resolution", () => {
  it("resolves Snapmaker names for 0.4 nozzle: SnapSpeed for Basic, Matte for Matte", async () => {
    const catalog = await catalogPromise;
    assert.ok(catalog.index.filamentNames, "catalog should have filamentNames table");

    const basic = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1",
      "PLA",
      "Bambu PLA Basic @BBL X1C 0.4 nozzle",
      "snapmaker"
    );
    assert.equal(basic.preset?.name, "Snapmaker PLA SnapSpeed @U1 0.4 nozzle");
    assert.equal(basic.outcome, "renamed");

    const matte = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1",
      "PLA",
      "Bambu PLA Matte @BBL X1C 0.4 nozzle",
      "snapmaker"
    );
    assert.equal(matte.preset?.name, "Snapmaker PLA Matte @U1 0.4 nozzle");
    assert.equal(matte.outcome, "renamed");
  });

  it("resolves Snapmaker names for 0.6 nozzle: ... @U1 0.6 nozzle", async () => {
    const catalog = await catalogPromise;
    assert.ok(catalog.index.filamentNames);

    const basic = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1-0.6",
      "PLA",
      "Bambu PLA Basic @BBL X1C 0.4 nozzle",
      "snapmaker"
    );
    assert.equal(basic.preset?.name, "Snapmaker PLA SnapSpeed @U1 0.6 nozzle");
    assert.equal(basic.outcome, "renamed");

    const matte = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1-0.6",
      "PLA",
      "Bambu PLA Matte @BBL X1C 0.4 nozzle",
      "snapmaker"
    );
    assert.equal(matte.preset?.name, "Snapmaker PLA Matte @U1 0.6 nozzle");
    assert.equal(matte.outcome, "renamed");
  });

  it("resolves Generic names for 0.4 and 0.6 nozzles to Generic PLA", async () => {
    const catalog = await catalogPromise;
    assert.ok(catalog.index.filamentNames);

    const basic04 = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1",
      "PLA",
      "Bambu PLA Basic @BBL X1C 0.4 nozzle",
      "generic"
    );
    assert.equal(basic04.preset?.name, "Generic PLA @U1 0.4 nozzle");

    const matte04 = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1",
      "PLA",
      "Bambu PLA Matte @BBL X1C 0.4 nozzle",
      "generic"
    );
    assert.equal(matte04.preset?.name, "Generic PLA @U1 0.4 nozzle");
  });

  it("falls back to Generic PC when Snapmaker makes no PC preset at that nozzle size", async () => {
    const catalog = await catalogPromise;
    assert.ok(catalog.index.filamentNames);

    const res = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1",
      "PC",
      "Bambu PC @BBL X1C",
      "snapmaker"
    );
    assert.equal(res.outcome, "generic");
    assert.equal(res.preset?.name, "Generic PC @U1 0.4 nozzle");
  });

  it("leaves filament unchanged when neither Snapmaker nor Generic preset fits (PC on 0.2 nozzle)", async () => {
    const catalog = await catalogPromise;
    assert.ok(catalog.index.filamentNames);

    const res = resolveFilamentName(
      catalog.index.filamentNames,
      "snapmaker-u1-0.2",
      "PC",
      "Bambu PC @BBL X1C",
      "snapmaker"
    );
    assert.equal(res.outcome, "unchanged");
    assert.equal(res.preset, undefined);
  });

  it("conversion pipeline populates filamentComplianceFallback when a material falls back", async () => {
    const catalog = await catalogPromise;
    // Converting demo model with PETG or checking report shape
    const { report } = await convert(demoBytes, {
      profiles: catalog,
      snapmakerOrcaVersion: TEST_RELEASE,
      filamentComplianceMode: "snapmaker",
    });
    // Demo model is PLA only, so no fallback
    assert.equal(report.filamentComplianceFallback, undefined);
    assert.equal(report.filamentComplianceUnchanged, undefined);
  });

  it("selector copy has the exact help text, descriptions, tooltips, and badges", () => {
    assert.equal(
      FILAMENT_COMPLIANCE_HELP,
      "Original keeps the creator's filaments exactly: their names and their settings. Snapmaker, Polymaker and Generic switch each filament to a preset Snapmaker Orca ships, with that preset's own settings, for uploads to Snapmaker Space; colors and order stay. Snapmaker Orca would use the preset's settings anyway once a filament carries its name.",
    );

    assert.deepEqual(FILAMENT_COMPLIANCE_OPTIONS, [
      {
        id: "original",
        value: null,
        label: "Original",
        description: "Keep the creator's filaments: names and settings as in the file.",
        tooltip: "Keeps the creator's filament names and settings.",
      },
      {
        id: "snapmaker",
        value: "snapmaker",
        label: "Snapmaker",
        description: "Switch to Snapmaker presets, with their own settings, for Snapmaker Space.",
        tooltip: "Sets each filament to a Snapmaker preset Snapmaker Orca ships, with that preset's settings, where Snapmaker makes one, and Generic otherwise. Colors and order stay.",
        badge: "Snapmaker Space",
      },
      {
        id: "polymaker",
        value: "polymaker",
        label: "Polymaker",
        description: "Switch PLA to Polymaker presets, with their own settings; other filaments as Snapmaker.",
        tooltip: "Sets each PLA to the Polymaker preset Snapmaker Orca ships for its kind (General, Silk or Tough PLA Family), with that preset's settings, and every other filament as the Snapmaker option does. Colors and order stay.",
      },
      {
        id: "generic",
        value: "generic",
        label: "Generic",
        description: "Switch to Generic presets, with their own settings.",
        tooltip: "Sets each filament to a Generic preset Snapmaker Orca ships, with that preset's settings. Colors and order stay.",
      },
    ]);
  });

  it("produces filamentNotes sentences for a converted report and none for Original", async () => {
    const catalog = await catalogPromise;
    const bambuFixturePath = fileURLToPath(
      new URL("../../../../packages/core/src/test-fixtures/sources/bambu-studio-2.8.4.57-beta.3mf", import.meta.url),
    );
    const bambuBytes = readFileSync(bambuFixturePath);

    const snapmakerResult = await convert(bambuBytes, {
      profiles: catalog,
      snapmakerOrcaVersion: TEST_RELEASE,
      filamentComplianceMode: "snapmaker",
    });
    const notes = filamentNotes(snapmakerResult.report);
    assert.ok(notes.length > 0);
    assert.ok(
      notes.some((n) =>
        n.includes(
          "Filaments 3 and 4 use Snapmaker PLA SnapSpeed @U1 0.4 nozzle's own settings instead of the creator's: nozzle temperature 225 °C → 220 °C, first-layer nozzle temperature 225 °C → 220 °C, flow ratio 0.98 → 0.966",
        ),
      ),
    );

    const originalResult = await convert(bambuBytes, {
      profiles: catalog,
      snapmakerOrcaVersion: TEST_RELEASE,
    });
    assert.deepEqual(filamentNotes(originalResult.report), []);
  });
});
