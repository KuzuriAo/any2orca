// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { FILAMENT_COMPLIANCE_MODES, filamentModeNozzleSizes } from "./engine/filamentComplianceNames.js";
import { profileListing } from "./profileListing.js";
import { loadCatalog, memoryProfileSource } from "./profiles.js";
import { readCatalogJson, testProfileSource } from "./test-helpers.js";

describe("profileListing", () => {
  it("lists the newest release's profiles, every release, and where each filament option has presets", async () => {
    const top = await loadCatalog(testProfileSource());
    const listing = await profileListing(testProfileSource());
    expect(listing.profiles).toEqual(top.list());
    expect(listing.profiles.length).toBeGreaterThan(0);
    expect(listing.dataVersion).toBe(top.index.dataVersion);
    expect(listing.slicer).toEqual(top.index.slicer);
    expect(listing.defaultProfileId).toBe(top.index.defaultProfileId);
    expect(listing.releases).toEqual(top.releases());
    expect(listing.releases[0]).toMatchObject({ version: top.index.slicer.version, isDefault: true });
    expect(listing.filamentModes).toEqual({ snapmaker: ["0.2", "0.4", "0.6", "0.8"], polymaker: ["0.4"], generic: ["0.2", "0.4", "0.6", "0.8"] });
    // A catalog works as well as a source, and gives the same.
    expect(await profileListing(top)).toEqual(listing);
  });

  it("lists one release and one nozzle size when asked, with the filament options from that release's own names", async () => {
    const top = await loadCatalog(testProfileSource());
    expect(top.releases().length).toBeGreaterThan(1);
    for (const { version } of top.releases()) {
      const catalog = await top.forRelease(version);
      const listing = await profileListing(top, { snapmakerOrcaVersion: version, nozzleDiameter: "0.6" });
      expect(listing.slicer.version, version).toBe(version);
      expect(listing.releases, version).toEqual(top.releases());
      expect(listing.profiles, version).toEqual(catalog.list({ nozzleDiameter: "0.6" }));
      expect(listing.profiles.every((p) => p.nozzleDiameter === "0.6"), version).toBe(true);
      const table = catalog.index.filamentNames!;
      expect(listing.filamentModes, version).toEqual(Object.fromEntries(FILAMENT_COMPLIANCE_MODES.map((mode) => [mode, filamentModeNozzleSizes(table, mode)])));
    }
  });

  it("refuses a release the catalog doesn't hold, and a version or nozzle size that isn't text", async () => {
    await expect(profileListing(testProfileSource(), { snapmakerOrcaVersion: "1.0.0" })).rejects.toMatchObject({ code: "release_not_found" });
    await expect(profileListing(testProfileSource(), { snapmakerOrcaVersion: "../2.4.0" })).rejects.toMatchObject({ code: "release_not_found" });
    const hostile = { snapmakerOrcaVersion: { toString: () => "2.4.1" }, nozzleDiameter: ["0.6"] } as unknown as { snapmakerOrcaVersion: string; nozzleDiameter: string };
    await expect(profileListing(testProfileSource(), hostile)).rejects.toMatchObject({ code: "release_not_found", message: "The Snapmaker Orca version must be a version string." });
    // A nozzle size that isn't text is no filter at all.
    const unfiltered = await profileListing(testProfileSource(), { nozzleDiameter: 0.6 } as unknown as { nozzleDiameter: string });
    expect(unfiltered.profiles).toEqual((await profileListing(testProfileSource())).profiles);
    expect((await profileListing(testProfileSource(), { nozzleDiameter: "9.9" })).profiles).toEqual([]);
  });

  it("leaves filamentModes out for a catalog with no filament names", async () => {
    const { filamentNames: _names, releases: _releases, ...index } = readCatalogJson("index.json") as Record<string, unknown>;
    const listing = await profileListing(memoryProfileSource({ index, profiles: {} }));
    expect(listing.profiles.length).toBeGreaterThan(0);
    expect(listing.releases).toHaveLength(1);
    expect("filamentModes" in listing).toBe(false);
  });
});
