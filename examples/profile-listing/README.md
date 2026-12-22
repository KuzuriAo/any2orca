# The worker's listing, without a worker

A page that runs the conversion in a Web Worker gets its profiles, releases and filament options from `converter.listProfiles()`. `profileListing()` builds that same listing from a catalog: the worker calls it too, so the two can't differ. This example uses it to unit-test a settings page's logic on the real listing, with no worker and no browser.

- [`filamentOptions.mjs`](filamentOptions.mjs), about 30 lines: a page's filament choices for one nozzle size, and which to gray out with the reason to show.
- [`listing.mjs`](listing.mjs), about 45 lines: prints the listing for a release, using those choices.
- [`listing.test.mjs`](listing.test.mjs): the unit tests.

There is no build step.

## Run it

From the repository root:

```sh
npm install
npm run start -w @any2orca/example-profile-listing
```

`@any2orca/example-profile-listing` is this folder's name in the repository's workspaces, not a package on npm.

```
Snapmaker Orca 2.4.3, profile data 0.8.0 (the catalog also holds 2.4.2, 2.4.1, 2.4.0)
  0.2 mm nozzle: 3 profiles, with 0.08, 0.1, 0.12 mm layers
    Filament choices: Original, Snapmaker, Generic
    Polymaker is grayed out: Snapmaker Orca has Polymaker presets for the 0.4 mm nozzle only.
  0.4 mm nozzle: 8 profiles, with 0.08, 0.1, 0.12, 0.16, 0.2, 0.24, 0.28 mm layers
    Filament choices: Original, Snapmaker, Polymaker, Generic
  ...
```

For another release the catalog holds:

```sh
npm run start -w @any2orca/example-profile-listing -- --snapmaker-orca-version 2.4.0
```

It exits 2 for a release the catalog doesn't hold.

## The library call

```js
import { profileListing } from "any2orca";
import { bundledProfileSource } from "any2orca/node";

const listing = await profileListing(bundledProfileSource(), { snapmakerOrcaVersion: "2.4.1" });
listing.filamentModes; // { snapmaker: ["0.2", "0.4", "0.6", "0.8"], polymaker: ["0.4"], generic: ["0.2", "0.4", "0.6", "0.8"] }
listing.releases;      // every release the catalog holds, the newest (the default) first
listing.profiles;      // that release's profiles; pass nozzleDiameter for one nozzle size
```

It takes what `listProfiles()` takes in the worker (`snapmakerOrcaVersion`, `nozzleDiameter`) and returns the same `ProfileListing`. In a browser, pass the profile source or catalog the page already has in place of `bundledProfileSource()`.

## In your own tests

Keep the page's decisions in functions that take the listing, as `filamentOptions()` does, and test them on `profileListing()`'s answer:

```js
const listing = await profileListing(bundledProfileSource());
assert.deepEqual(
  filamentOptions(listing, "0.6").filter((option) => option.enabled).map((option) => option.label),
  ["Original", "Snapmaker", "Generic"],
);
```

When Snapmaker Orca ships presets for more nozzle sizes, the listing changes with the profile data, and a test like this says so before your users see it. `filamentModes` is absent for a catalog with no filament names; `filamentOptions()` then keeps every choice.

## Test it

```sh
npm test -w @any2orca/example-profile-listing
```
