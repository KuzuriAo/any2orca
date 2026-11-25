---
"any2orca": minor
---

Features: **`profileListing()` builds the worker's `listProfiles()` answer from a catalog.** `profileListing(source, { snapmakerOrcaVersion, nozzleDiameter })` returns the `ProfileListing` a page gets from its worker: the release's profiles, every release the catalog holds, and `filamentModes`, the nozzle sizes each filament naming option has presets for. The worker calls the same function, so a unit test of a page's settings logic can run on exactly what the worker sends, with no worker and no browser. `ProfileListing` is now exported from `any2orca` as well as `any2orca/worker`. The new example `examples/profile-listing` shows it: a page's filament choices per nozzle size, tested on the real listing. Converted files don't change.
