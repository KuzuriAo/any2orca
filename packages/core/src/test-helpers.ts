// SPDX-License-Identifier: MIT
// Test-only helpers (excluded from the build).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirProfileSource } from "./node.js";
import { ProfileIndexSchema, type ProfileSource } from "./profiles.js";
import type { FilamentNameTable } from "./engine/filamentComplianceNames.js";

/** The generated catalog in packages/profiles/data. */
export const PROFILES_DATA_DIR = fileURLToPath(new URL("../../profiles/data/", import.meta.url));

const topIndex = JSON.parse(readFileSync(join(PROFILES_DATA_DIR, "index.json"), "utf-8")) as {
  slicer: { version: string };
  releases?: { version: string }[];
};

/** The newest Snapmaker Orca release the catalog holds: the one at the top of data/, the default. */
export const NEWEST_RELEASE: string = topIndex.slicer.version;

/** Every release the catalog holds, newest first. */
export const CATALOG_RELEASES: readonly string[] = (topIndex.releases ?? [{ version: NEWEST_RELEASE }]).map((r) => r.version);

/**
 * The release tests convert with when what they check (preset names, the release a note names) depends on the
 * release. Pinned, so a new Snapmaker Orca release doesn't change what they expect; the newest release's own
 * output is checked by outputRecord.test.ts. Move it only when this release leaves the catalog.
 */
export const TEST_RELEASE = "2.4.2";

/** The newest release's templates in packages/profiles: the release at the top of data/. */
export const NEWEST_TEMPLATES_DIR = join(PROFILES_DATA_DIR, "..", "releases", NEWEST_RELEASE, "templates");

export function testProfileSource(): ProfileSource {
  return dirProfileSource(PROFILES_DATA_DIR);
}

/** Convert options for {@link TEST_RELEASE}: the generated catalog, with that release chosen. */
export function testReleaseOptions(): { profiles: ProfileSource; snapmakerOrcaVersion: string } {
  return { profiles: testProfileSource(), snapmakerOrcaVersion: TEST_RELEASE };
}

/** A release's folder in the generated catalog: data/ for the newest, data/releases/<version>/ for an older one. */
export function releaseDataDir(release: string): string {
  if (!CATALOG_RELEASES.includes(release)) throw new Error(`packages/profiles/data holds no Snapmaker Orca ${release} (it holds ${CATALOG_RELEASES.join(", ")})`);
  return release === NEWEST_RELEASE ? PROFILES_DATA_DIR : join(PROFILES_DATA_DIR, "releases", release);
}

export function readFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url)));
}

export function readCatalogJson(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, `file://${PROFILES_DATA_DIR}`), "utf-8"));
}

/** A file of one release's catalog, by its path inside that release's folder (`index.json`, `filament-presets.json`). */
export function readReleaseJson(release: string, path: string): unknown {
  return JSON.parse(readFileSync(join(releaseDataDir(release), path), "utf-8"));
}

/** A release's filament names (its index.json `filamentNames`), validated as the core validates them. */
export function testFilamentNames(release: string = TEST_RELEASE): FilamentNameTable {
  const index = ProfileIndexSchema.parse(readReleaseJson(release, "index.json"));
  if (!index.filamentNames) throw new Error(`Snapmaker Orca ${release}'s index.json has no filamentNames`);
  return index.filamentNames;
}
