// SPDX-License-Identifier: MIT
// Prints what a settings page gets from the worker's listProfiles(), built from the catalog with no worker
// running: the releases, each nozzle size's profiles, and the filament choices a page offers for it.
//
//   node listing.mjs [--snapmaker-orca-version 2.4.0]
//
// Exits 2 for a release the catalog doesn't hold.
import { parseArgs } from "node:util";
import { Any2orcaError, plainText, profileListing } from "any2orca";
import { bundledProfileSource } from "any2orca/node";
import { filamentOptions } from "./filamentOptions.mjs";

const fail = (message) => {
  console.error(plainText(message));
  process.exit(2);
};

let args;
try {
  args = parseArgs({ options: { "snapmaker-orca-version": { type: "string" } } });
} catch (error) {
  fail(error.message);
}
const snapmakerOrcaVersion = args.values["snapmaker-orca-version"];

let listing;
try {
  // The same call the worker makes for listProfiles(): the newest release unless one is named.
  listing = await profileListing(bundledProfileSource(), snapmakerOrcaVersion === undefined ? {} : { snapmakerOrcaVersion });
} catch (error) {
  fail(error instanceof Any2orcaError ? error.message : `The profile catalog can't be read: ${error.message}`);
}

const others = listing.releases.filter((release) => release.version !== listing.slicer.version).map((release) => release.version);
console.log(`${listing.slicer.name} ${listing.slicer.version}, profile data ${listing.dataVersion}${others.length ? ` (the catalog also holds ${others.join(", ")})` : ""}`);
for (const size of [...new Set(listing.profiles.map((profile) => profile.nozzleDiameter))].sort()) {
  const heights = listing.profiles.filter((profile) => profile.nozzleDiameter === size).map((profile) => profile.layerHeight);
  const layers = [...new Set(heights)].sort((a, b) => a - b).join(", ");
  console.log(`  ${size} mm nozzle: ${heights.length} profiles, with ${layers} mm layers`);
  const options = filamentOptions(listing, size);
  console.log(`    Filament choices: ${options.filter((option) => option.enabled).map((option) => option.label).join(", ")}`);
  for (const option of options.filter((o) => !o.enabled)) console.log(`    ${option.label} is grayed out: ${option.why}`);
}
