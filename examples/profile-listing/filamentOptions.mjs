// SPDX-License-Identifier: MIT
// A settings page's filament choices for one nozzle size, from the listing its worker sends
// (`converter.listProfiles()`): which options to offer, and which to gray out, with the reason to show.
// It has no worker and no page in it, so a unit test can run it on the real listing.
import { FILAMENT_COMPLIANCE_MODES } from "any2orca";

const LABELS = { snapmaker: "Snapmaker", polymaker: "Polymaker", generic: "Generic" };
const labelOf = (mode) => (Object.hasOwn(LABELS, mode) ? LABELS[mode] : mode);
const listOf = (sizes) => (sizes.length < 2 ? sizes.join("") : `${sizes.slice(0, -1).join(", ")} and ${sizes.at(-1)}`);

/**
 * The choices in the order to show them: Original (the creator's filaments, kept as they are) first, then the
 * library's options.
 *
 * @param {import("any2orca").ProfileListing} listing what `listProfiles()` returned for the release in use
 * @param {string} nozzleSize the nozzle size the user converts for, such as "0.4"
 * @returns {{ mode?: string, label: string, enabled: boolean, why?: string }[]}
 */
export function filamentOptions(listing, nozzleSize) {
  const options = FILAMENT_COMPLIANCE_MODES.map((mode) => {
    const label = labelOf(mode);
    const sizes = listing.filamentModes?.[mode];
    // A catalog with no filament names lists no sizes, so there is nothing to gray the option out by: keep it.
    if (!Array.isArray(sizes) || sizes.includes(nozzleSize)) return { mode, label, enabled: true };
    const why = sizes.length === 0 ? `This Snapmaker Orca release has no ${label} presets.` : `Snapmaker Orca has ${label} presets for the ${listOf(sizes)} mm nozzle only.`;
    return { mode, label, enabled: false, why };
  });
  return [{ label: "Original", enabled: true }, ...options];
}
