# any2orca-profiles

## 0.8.0

### Output-affecting

- **Snapmaker Orca 2.4.3's U1 profiles are added and are the default.** Generated from Snapmaker's v2.4.3 profiles and checked against stock projects saved in 2.4.3. Its U1 settings, print profiles and filament presets are the same as 2.4.2's: the same 18 print profiles under the same names, and no setting added, removed or given a new default. Snapmaker Orca 2.4.2's profiles stay available in `data/releases/2.4.2/`.

## 0.7.0

### Output-affecting

- **The Snapmaker filament option uses the presets Snapmaker added in 2.4.2.** Converting for Snapmaker Orca 2.4.2, a PETG gets Snapmaker PETG, a PA gets Snapmaker Nylon, a marble PLA gets Snapmaker PLA Marble and a gradient PLA gets Snapmaker PLA Gradient, each with that preset's own settings, where they got Generic PETG, Generic PA, Generic PLA and Snapmaker PLA SnapSpeed before. Where the nozzle size has no such preset (Snapmaker Nylon has none for 0.2 mm), the option gives what it did before. Converting for 2.4.1 or 2.4.0, which don't have these presets, nothing changes. Snapmaker PLA Starlight, also new, isn't chosen for other makers' filaments: none of their product lines is clearly the same. In the profile data, a product line can now start at a release.
- **Snapmaker Orca 2.4.2's U1 profiles are added and are now the default.** Generated from Snapmaker's v2.4.2 profiles and checked against stock projects saved in 2.4.2, so files converted without choosing a release are made for 2.4.2: its stock values (internal solid infill becomes monotonic line, for example), its new settings (anchor solid infill, a 100% overhang speed, short-travel acceleration, cooling slowdown options, overlap area carving), Snapmaker's 2.4.2 start G-code and filament change G-code (a tool change now waits for the next filament's temperature), and the `Snapmaker_Orca-2.4.2` version line. On the 0.4 mm nozzle, Snapmaker renamed the filament presets in 2.4.2 (`Snapmaker PLA SnapSpeed @U1` is now `Snapmaker PLA SnapSpeed @U1 0.4 nozzle`), and files use the new names. The 100% overhang speed is written as 10 mm/s, the value Snapmaker Orca 2.4.2 uses: its U1 profiles set 50, but it doesn't read that value when it loads them. The same 18 print profiles as 2.4.1; none renamed or retired. To keep converting for 2.4.1, pass `--snapmaker-orca-version 2.4.1` (or `snapmakerOrcaVersion: "2.4.1"`), or pick it in the web app. 2.4.1's and 2.4.0's profiles stay available, unchanged.

### Features

- **A filament preset's old name is read as that preset.** Snapmaker Orca 2.4.2 renamed the 0.4 mm nozzle's filament presets and opens a project that names one the old way as the renamed preset. any2orca now does the same: converting for 2.4.2, a filament named `Snapmaker PLA Basic @U1` (the name a project saved in 2.4.1 carries) is Snapmaker PLA Basic, so a filament option keeps it, under its new name, rather than matching it to another preset by its product line, and with Original it takes that preset's G-code. In the profile data, each printer's entry in `filamentNames` has `renamed`, a renamed preset's old names, each to its current name; in the library, `FilamentNameTable` gains the optional `renamed` field.

## 0.6.0

### Output-affecting

- **The Snapmaker filament option gives a Polymaker PLA the Polymaker preset Snapmaker Orca ships for it.** Snapmaker Orca installs three Polymaker presets for the U1's 0.4 mm nozzle (General, Silk and Tough PLA Family), and Snapmaker Space's written review rules name Polymaker next to Snapmaker and Generic as the filament brands it accepts. Until now `--filament-compliance snapmaker` named a Polymaker PLA Snapmaker PLA SnapSpeed. Now a filament that is Polymaker's, by the maker the project names for it or by a name such as PolyTerra, PolyLite, PolyMax or Panchroma, becomes the Polymaker preset for its kind of PLA, with that preset's settings: silk lines take Silk PLA Family, PolyMax PLA and the PLA Pro lines Tough PLA Family, the other PLAs General PLA Family. A Polymaker filament none of the three fits (PETG, ABS, ASA, a filled PLA, any filament on another nozzle size) follows the same Snapmaker-then-Generic order as before, and a filament already on one of these presets keeps it. Files converted with the Snapmaker option that hold a Polymaker PLA change; files converted with Original or Generic don't. With either filament option on, the notes also say when a plate has more than four colors, which Snapmaker Space's review turns down unless the print pauses at filament changes. Library: `resolveFilamentName()` takes the source's vendor (`{ vendor }`) and returns the `brand` it chose for; `matchFilamentBrand()`; `inspection.filaments[].vendor`. Profiles: `filamentNames.brands` in each release's `index.json`.

## 0.5.0

### Features

- **A note when a plate uses filament 17 or higher together with the filament numbered 16 lower.** Snapmaker Orca 2.4.1 can leave a filament numbered 17 or higher out of some of its layers, with no message, when the filament 16 numbers below it prints on the same plate (17 with 1, 18 with 2), and 2.4.0's source builds its tool order the same way; a fix is proposed in Snapmaker/OrcaSlicer#1208. any2orca keeps every filament and its number, so the file doesn't change: the conversion's notes now name the plate and the two filaments, say what the release does, and give the way around it (separate plates, or a number from 1 to 16 for the higher-numbered filament), so the sliced preview gets a look before printing. A filament 17 or higher that is alone on its plate, or there without that partner, gets no note: in test slices it printed every layer. The note follows the release the file is converted for: each release's entry in the profile catalog now says the highest filament number it prints in every layer whatever else is on the plate, read from that release's own source code when the profile data is generated, so a release with the fix has no limit and gets no note. Library: `ProfileCatalog.sharedLayerFilamentLimit` (16 for 2.4.0 and 2.4.1, null for a release without the limit). Profiles: `slicer.sharedLayerFilamentLimit` in each release's `index.json`. Converted files don't change.

## 0.4.0

### Profiles

- **The settings of every filament preset Snapmaker Orca installs for the U1.** Each release's data has `filament-presets.json`, named by the index's `filamentPresets`: for each nozzle size, every filament preset Snapmaker Orca installs (129 for Snapmaker Orca 2.4.1, Snapmaker and Generic alike), resolved the way Snapmaker Orca holds it, stored as the values each printer's presets share and each preset's own. The Snapmaker and Generic filament options write them.

## 0.3.1

### Other

- **The NOTICE names the PrusaSlicer presets' source.** It said the data came from Snapmaker Orca only; it now also names Prusa Research's vendor bundle in PrusaSlicer's repository, with the built-in defaults from PrusaSlicer's source, as the changelog of 0.3.0 does. The data is unchanged.

## 0.3.0

### Output-affecting

- **Prusa Research's print presets, for PrusaSlicer conversions.** `data/sources/prusaslicer/PrusaResearch-<version>.json`, one per PrusaSlicer release from 2.2.0 to 2.9.6 (ten), each the bundle PrusaSlicer ships in its own repository at that release tag (AGPL-3.0, like this package) with the release's built-in defaults from its source: the print presets as the bundle has them, own keys and `inherits`, unresolved. Listed in the top `index.json` under `sources`. any2orca 0.7.0 uses them to carry only the print settings a PrusaSlicer project's creator changed, so converted PrusaSlicer files change; nothing else in the catalog changes.

## 0.2.0

### Output-affecting

- **Snapmaker Orca 2.4.1's U1 profiles are added and are the default.** Generated from Snapmaker's v2.4.1 profiles and checked against stock projects saved in 2.4.1, so files converted with the default carry 2.4.1's stock values, its 16 new settings and its version line. The same 18 profiles as 2.4.0; none renamed or retired. Filament settings no filament preset sets, but which Snapmaker Orca writes once per filament (2.4.1's prime tower interface settings), are in the filament template, so a project carries one value per filament.

### Profiles

- **Snapmaker Orca 2.4.0's profiles stay available** in `data/releases/2.4.0/`, unchanged.

### Features

- **One folder per Snapmaker Orca release.** The newest is at the top of `data/`, so a copy made for an older any2orca keeps working and gets it; each older release is in `data/releases/<version>/`, laid out the same way. The top `index.json` lists them all in a new `releases` field (`version`, `application`, `path`).

## 0.1.0

### Profiles

- First release of the profile catalog as its own package. Snapmaker U1 profiles generated from Snapmaker's own profiles at Snapmaker Orca 2.4.0 (18 profiles across the 0.2, 0.4, 0.6 and 0.8mm nozzles), with Snapmaker's stock machine G-code and that release's built-in defaults. The 0.4 nozzle is recorded as stainless steel, the U1's stock nozzle (Snapmaker's profiles say hardened steel until their 2.4.2). Profile ids retired by Snapmaker's 2.4.0 consolidation still convert, using the profile that replaced them. The catalog also records Snapmaker Orca 2.4.0's own Application value, which converted files carry, and the filament presets Snapmaker installs for each nozzle size (profile set 02.03.03.03) with the product lines the Snapmaker and Generic naming options map onto them.

## Before any2orca (as part of bambu2orca)

The catalog was previously part of the hosted bambu2orca service. Its last state there, which this package starts from: Snapmaker U1 profiles tracking Snapmaker Orca 2.4.0, 18 profiles across the 0.2, 0.4, 0.6 and 0.8mm nozzles, with high-flow speeds for 0.20mm Standard (0.4mm). Profile ids retired by the 2.4.0 sync still convert, using the profile that replaced them.
