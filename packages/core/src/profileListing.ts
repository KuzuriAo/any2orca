// SPDX-License-Identifier: MIT
import { Any2orcaError } from "./errors.js";
import { FILAMENT_COMPLIANCE_MODES, filamentModeNozzleSizes, type FilamentComplianceMode } from "./engine/filamentComplianceNames.js";
import { loadCatalog, type ProfileCatalog, type ProfileSource, type ProfileSummary, type SlicerRelease } from "./profiles.js";

/**
 * What a settings page needs to offer profiles, releases and filament options: the answer of the worker's
 * `listProfiles()`, and of `profileListing()` from `any2orca` for code that holds a catalog.
 */
export interface ProfileListing {
  /** The release's profiles, or those for one nozzle size when the listing was asked for one. */
  profiles: ProfileSummary[];
  /** The catalog's version, e.g. "0.1.0". */
  dataVersion: string;
  /** The Snapmaker Orca release these profiles are for. */
  slicer: { name: string; version: string };
  /** The catalog's default profile: the one a conversion uses when matching finds no other. */
  defaultProfileId: string;
  /** Every Snapmaker Orca release the catalog holds, newest (the default) first: for a version picker. */
  releases: SlicerRelease[];
  /**
   * The nozzle sizes each filament naming option has presets of its own for, in this release, lowest first: for
   * example `polymaker: ["0.4"]`, so a UI can gray an option out on the other sizes and say why. The same as
   * `filamentModeNozzleSizes` gives on a page that holds the catalog. Absent when the catalog has no filament names.
   */
  filamentModes?: Partial<Record<FilamentComplianceMode, string[]>>;
}

/**
 * Builds the listing the worker's `listProfiles()` returns, from a catalog: the profiles for the newest release or
 * the one given (and for one nozzle size, with `nozzleDiameter`), every release the catalog holds, and where each
 * filament naming option has presets. The worker calls this same function, so a unit test of a page's settings
 * logic can use exactly what the worker sends, with no worker running:
 *
 *   const listing = await profileListing(bundledProfileSource(), { snapmakerOrcaVersion: "2.4.1" });
 *   listing.filamentModes?.polymaker; // ["0.4"]
 *
 * Throws {@link Any2orcaError} `release_not_found` for a release the catalog doesn't hold.
 */
export async function profileListing(
  source: ProfileSource | ProfileCatalog,
  filter: { nozzleDiameter?: string; snapmakerOrcaVersion?: string } = {},
): Promise<ProfileListing> {
  const top = await loadCatalog(source);
  // A worker's caller sends the filter in a message, so its fields are checked here and not trusted to be strings.
  const { snapmakerOrcaVersion, nozzleDiameter } = filter as { snapmakerOrcaVersion?: unknown; nozzleDiameter?: unknown };
  if (snapmakerOrcaVersion !== undefined && typeof snapmakerOrcaVersion !== "string") {
    throw new Any2orcaError("release_not_found", "The Snapmaker Orca version must be a version string.");
  }
  const catalog = snapmakerOrcaVersion === undefined ? top : await top.forRelease(snapmakerOrcaVersion);
  const { dataVersion, slicer, defaultProfileId } = catalog.index;
  // Where each filament naming option has presets of its own: the release's own filament names.
  const table = catalog.index.filamentNames;
  const filamentModes = table ? Object.fromEntries(FILAMENT_COMPLIANCE_MODES.map((mode) => [mode, filamentModeNozzleSizes(table, mode)])) : undefined;
  return {
    profiles: catalog.list(typeof nozzleDiameter === "string" ? { nozzleDiameter } : {}),
    dataVersion,
    slicer,
    defaultProfileId,
    releases: top.releases(),
    ...(filamentModes ? { filamentModes } : {}),
  };
}
