# any2orca

## 0.27.0

### Output-affecting

- a project printed with a high-flow nozzle is set up for the U1's standard hotends unless you mark toolheads as having the Liber High Flow Hotend. A speed the creator changed for their high-flow nozzle reaches a standard toolhead where it's slower than Snapmaker's stock speed (an outer wall slowed to 50 mm/s prints at 50, not 200). A faster one goes only to the toolheads you mark, and a note says when there are some to gain. Filaments use the values the file has for a standard nozzle, such as a max volumetric speed of 16 mm³/s instead of the high-flow 25. On a toolhead you mark, the speeds the creator changed are now theirs: the ones they set for a high-flow nozzle, or, from a standard nozzle, the same speed as on the other toolheads (overhang speeds went back to the source printer's default before). Speeds set for one object or a height range follow the same rule. From a project that prints with both kinds of nozzle, standard toolheads get the speeds set for the standard one and marked toolheads the speeds set for the high-flow one. On a printer that changes nozzles (an H3C, a P3C or an H2C), what counts is the nozzle type each plate's filaments are set to print on, not what else is in the rack.
- Print speeds a creator changed are kept from every current Bambu printer. Bambu Studio stores a speed once per nozzle type, and any2orca only read the X1C's two (standard and high flow). A project from an H3C, P3C, H2C, X2D, H2D, H2S or P2S can have three to seven, so a changed wall, infill, bridge, support, first layer or overhang speed went back to Snapmaker's stock value, with a note. Each value is now found by its nozzle type's name. Four related fixes: a speed set for a height range no longer makes Snapmaker Orca 2.4.0 refuse the file, a speed set for one object only on a printer's second nozzle is kept, accelerations and travel speed are read from the right nozzle type when the first filament has fewer values than the others, and so are an X2D project's filament settings when its filaments have different numbers of values.

### Fixes

- When you compare settings, the note about a two-nozzle printer's values no longer says each nozzle has only a standard and a high-flow one: an H2C, H2D or X2D can have more.

### Other

- Every function, type and constant the library exports now has a description, in the API reference and in your editor.

## 0.26.0

### Features

- **Snapmaker filaments get their color name.** A filament on one of Snapmaker's own presets now shows its color's name, such as "Snapmaker Matte Ivory White" or "Snapmaker PETG HF Black", where its hex code matches one Snapmaker publishes for that product. The names appear on the site, in `inspect`, in the swap steps and in the color list, and in `colorName` for your own code. No converted file changes.
- **Polymaker filaments get their color name.** A filament on a Polymaker preset now shows its color's name, such as "PolyLite Blue", "PolyTerra Forest Green" or "Polymaker PETG Red", where its hex code matches one on Polymaker's product page. any2orca already had Polymaker's colors, but under the store's product names, which no slicer's preset uses. No converted file changes.
- **More Bambu filaments get their color name.** The names now use the hex codes in the tables Bambu publishes for each product line, so ABS, ASA, PETG, TPU, Silk+ and others are matched, where most used to show a hex code. Each name says its line, such as "PETG HF Green" or "Silk+ Candy Green", where some said only "Green"; the PLA Basic and PLA Matte names stay as they were, apart from two spellings ("Basic Blue Gray" and "Matte Lilac Purple"). A color that isn't Bambu's still shows its hex code: any2orca never guesses the nearest name. The names appear on the site, in `inspect`, in the swap steps and in the color list, and in `colorName` for your own code. No converted file changes.
- **Bambu's gradient and multicolor filaments get their name.** A project saved with one, such as PLA Silk Gilded Rose or PLA Basic Ocean to Meadow, now shows "Silk Gilded Rose" or "Basic Ocean to Meadow", where every one of its colors matches. No converted file changes.

## 0.25.0

### Features

- **The colors a print uses by layer, to share with the model.** `any2orca inspect model.3mf --color-list` lists each color with the layer it starts on and the height that layer ends at, and the project's pauses, ready to paste into a post or a description. It reads the file's own layers, so the numbers are right above a base of thicker layers, where a list made earlier is off. With `--json` the same list comes as data (`colorLists`). For your own code, `colorList()` gives the steps and `colorListText()` the text. No converted file changes.
- **The steps for a print that changes filaments at pauses, to copy or print.** `any2orca inspect model.3mf --swap-sheet` lists what to do for each such plate, in order, with a box to tick before each step: the pauses to add in Snapmaker Orca, what to load, what to set when you send the print, and what to take out and load at each pause. Filaments go by name, and a filament that is taken out and comes back later says so at both pauses. For your own code, `swapSheet()` gives the steps as data, each with the filaments it is about, and `swapSheetText()` gives the text. Each plate also has `layerRuns`, its layers as runs of equally thick ones, which give the height of any layer. No converted file changes.

### Fixes

- **A filament set for a range of heights replaces the object's own there.** any2orca counted the object's filament as printing to the top of the object, also where a height range gives those layers another one. So a plate that prints one color at a time could look like it needs two or three at the same height, and its note could ask for more filament changes than the print needs. Each layer now counts for the filament set at its middle, as in the slicer, and a range's filament for the same layers the slice gives it. No converted file changes.

## 0.24.0

### Fixes

- **A plate whose pauses already work isn't asked for another one.** A color can be unloaded at a pause and come back later on the plate. any2orca counted it as loaded the whole time in between, so it could ask for a pause the project doesn't need, or say that the plate can't print. It now checks the project's own pauses: when every filament can keep one toolhead for the whole print, the note says that the pauses work and what to replace at each one. When they don't work, it looks for pauses to add so that a filament can be taken out and put back, and the note gives the steps in order: what to load to start, and what to take out and load, or put back, at each pause. These notes no longer mention changing the layer height. For your own code, `spans` lists the separate runs of such a filament, and a plan read off the project's pauses has `savedPauses`. A toolhead's `filaments` can then list one twice. No converted file changes.
- **A note says when adding a pause would delete another one.** Snapmaker Orca's layer slider shows one mark per layer. When a pause and a color change share a layer, it hides the later one in the file, and any edit on the slider deletes it, without a message. When a plate needs a pause added, any2orca no longer relies on a hidden one, and the note says to add every pause it lists. For a hidden color change, it says how to put the change back. The note says so on a plate with four filaments or fewer too. When a plate doesn't print even with a pause on every free layer, the note now says that any2orca found no way to print it, not to add pauses, and to use a version with fewer colors. A plate that needs too many filaments at the same height no longer suggests moving objects when that can't help, as with one object or copies of one; `plateFilaments` has the new `mostAtOnceInOneObject`. When a plate needs no new pause, it says not to change anything on the slider. `any2orca inspect` lists every hidden mark, and `plateFilaments` has them as `hiddenMarks`. No converted file changes.

## 0.23.0

### Output-affecting

- **Files are now made for Snapmaker Orca 2.4.3 by default.** Each one says `Snapmaker_Orca-2.4.3`. Only that version changes: Snapmaker's U1 settings, print profiles and filament presets are the same as in 2.4.2. Snapmaker Orca 2.4.3 still has the filament 17 problem, so the note about it applies to it too. Every file converts differently; to keep converting for 2.4.2, pass `--snapmaker-orca-version 2.4.2` (or `snapmakerOrcaVersion: "2.4.2"`), or pick it in the web app.

### Other

- Pins any2orca-profiles 0.8.0.

## 0.22.0

### Fixes

- **The note for a missing pause names one layer to add it on.** It used to give a range, which usually ended on a layer with a color change, and Snapmaker Orca can't add a pause there: its layer slider holds one mark per layer. The layer it names now has no color change, pause or other custom G-code, and changes that can share a stop get the same layer, so the print stops as few times as it can. When every layer between two filaments is taken, the note says that no layer is free there. A note about several pauses now says which filament to replace with which at each one. `any2orca inspect` gives the same layers. For your own code, each change in `planFilamentSwaps()` and `report.swapPlans` has the new `suggestedLayer`, and each plate in `plateFilaments` has the new `markedLayers`. No converted file changes.
- **Color changes at a layer are read on the layers Snapmaker Orca prints them on.** On a plate that changes filament at set layers, a filament now ends on the layer before the next one starts. It used to count one layer more, so a plate could look like it needs one more filament at the same height than it does, and its note could say that it can't print when it can. A color that comes back later on the plate, a first color replaced on layer 1, several changes on one layer (the last one counts) and a change saved at a height between two layers (it takes effect on the upper one) are now read the way Snapmaker Orca prints them too. Where the plate's layers can be worked out from the file, how many filaments it needs at the same height is counted in those layers, also when they aren't all the same height. This changes the notes, `any2orca inspect` and `plateFilaments`. No converted file changes.

## 0.21.1

### Other

- **The zip reader is fflate 0.8.4.** It refuses a file whose zip directory claims more data than the file holds before anything is unpacked, so a crafted file like that now gets the message for a damaged download instead of the "too large" or "zip bomb" message. Its release notes also list a fix for a hang on some broken zip files. No converted file changes: on 484 test projects it reads and writes the same bytes as before.

## 0.21.0

### Output-affecting

- **Objects that touch or overlap on the plate keep their places against each other.** Linked print-in-place parts (a chain, a coil, a hinge) and assemblies printed in one go used to be spread apart with the rest of the plate, which pushed them into each other, and Snapmaker Orca refused to slice the file ("Conflicts of G-code paths have been found"). Now each such set of objects moves as one piece; only the gaps between separate parts change, as before. The same holds when a plate from a larger bed is pulled together to fit the U1. Plates printed one object at a time are spread apart object by object, as before: there no part can be linked to another, and Snapmaker Orca needs the clearance.

### Other

- **The npm package's keywords name the model platforms tested.** `makerworld`, `creality-cloud`, `makeronline` and `nexprint`, plus `qidi-studio` and `flash-studio`, so a search for a project's source finds the package. The README's slicer table names the same platforms. No converted file changes.

## 0.20.0

### Output-affecting

- **"Keep this file's print settings" (`printSettings: "file"`) applies only to a project saved again in a second slicer that left the creator's print settings unmarked.** In 0.19.0 it kept the print settings on its list from any file. On an ordinary project, though, the settings the file doesn't mark are its printer's own preset (a Bambu Lab X1 Carbon's, for one), not the creator's choices, so the option replaced the U1 profile's tuned values with them. Now it keeps them only from a file that shows it was saved that way: OrcaSlicer, opening another slicer's project, can name its presets after that file (`0.20mm Standard @BBL X1C(model.3mf)`) and mark only later changes, and its saves carry its version line. Both together are what's looked for. On any other file the option changes nothing, and a note says so. The note that names the replaced values follows the same rule: it comes for such a project, also when it was edited after it was opened (those edits are marked and carry over as usual), and it begins "This project was saved again in a second slicer that doesn't mark the creator's print settings as changed". In 0.19.0 it came for any file that marks no print settings while some of its values differ from the U1's: 17 real projects in the test corpus got it, and none of them was such a save. They, and every other file, get the notes they had before 0.19.0. Files converted without the option don't change.
- **The Snapmaker filament option uses the presets Snapmaker added in 2.4.2.** Converting for Snapmaker Orca 2.4.2, a PETG gets Snapmaker PETG, a PA gets Snapmaker Nylon, a marble PLA gets Snapmaker PLA Marble and a gradient PLA gets Snapmaker PLA Gradient, each with that preset's own settings, where they got Generic PETG, Generic PA, Generic PLA and Snapmaker PLA SnapSpeed before. Where the nozzle size has no such preset (Snapmaker Nylon has none for 0.2 mm), the option gives what it did before. Converting for 2.4.1 or 2.4.0, which don't have these presets, nothing changes. Snapmaker PLA Starlight, also new, isn't chosen for other makers' filaments: none of their product lines is clearly the same. In the profile data, a product line can now start at a release.
- **Snapmaker Orca 2.4.2's U1 profiles are added and are now the default.** Generated from Snapmaker's v2.4.2 profiles and checked against stock projects saved in 2.4.2, so files converted without choosing a release are made for 2.4.2: its stock values (internal solid infill becomes monotonic line, for example), its new settings (anchor solid infill, a 100% overhang speed, short-travel acceleration, cooling slowdown options, overlap area carving), Snapmaker's 2.4.2 start G-code and filament change G-code (a tool change now waits for the next filament's temperature), and the `Snapmaker_Orca-2.4.2` version line. On the 0.4 mm nozzle, Snapmaker renamed the filament presets in 2.4.2 (`Snapmaker PLA SnapSpeed @U1` is now `Snapmaker PLA SnapSpeed @U1 0.4 nozzle`), and files use the new names. The 100% overhang speed is written as 10 mm/s, the value Snapmaker Orca 2.4.2 uses: its U1 profiles set 50, but it doesn't read that value when it loads them. A creator's 100% overhang speed isn't carried over either: Snapmaker Orca 2.4.2 drops it from every file it loads, so "What changed?" lists it as a setting that always keeps the U1's value. The same 18 print profiles as 2.4.1; none renamed or retired. To keep converting for 2.4.1, pass `--snapmaker-orca-version 2.4.1` (or `snapmakerOrcaVersion: "2.4.1"`), or pick it in the web app. 2.4.1's and 2.4.0's profiles stay available, unchanged.

### Features

- **`inspect()` says whether a project was saved again with its print settings unmarked.** `Inspection.printSettingsUnmarked` is true for a project saved again in a second slicer that left the creator's print settings unmarked, the only kind of file `printSettings: "file"` changes, so a UI can offer that option for such a file alone. The print-settings example prints it. Two more test projects show OrcaSlicer saves that keep their marks: the shared scene saved in OrcaSlicer 2.5.3 and in 2.3.2, each started on an empty settings folder.
- **A filament preset's old name is read as that preset.** Snapmaker Orca 2.4.2 renamed the 0.4 mm nozzle's filament presets and opens a project that names one the old way as the renamed preset. any2orca now does the same: converting for 2.4.2, a filament named `Snapmaker PLA Basic @U1` (the name a project saved in 2.4.1 carries) is Snapmaker PLA Basic, so a filament option keeps it, under its new name, rather than matching it to another preset by its product line, and with Original it takes that preset's G-code. In the profile data, each printer's entry in `filamentNames` has `renamed`, a renamed preset's old names, each to its current name; in the library, `FilamentNameTable` gains the optional `renamed` field.

### Other

- Pins any2orca-profiles 0.7.0.

## 0.19.0

### Features

- **`printSettings: "file"` keeps the file's print settings, marked as changed or not.** By default any2orca takes only the print settings a file marks as changed from its printer's own preset, and the rest take the U1 profile's tuned values. A project saved again in a second slicer can hold the creator's choices without marking them: OrcaSlicer, opening a Bambu Studio project, treats the presets it loaded as its baseline and marks only what is changed after that. With `printSettings: "file"` (`--print-settings file` on the command line, `printSettings` in the worker's convert options) those choices are kept too: the print settings on Snapmaker Orca's Quality, Strength, Support and Others pages (walls, shells, infill, seams, supports, ironing, fuzzy skin and the like; `FILE_PRINT_SETTING_KEYS` lists them). Speeds, accelerations and jerk keep their own rules, the layer height still picks the profile, line widths are kept only when the nozzle size stays the same, and the U1's machine limits still apply. A note says how many were kept, "What changed?" lists them under your choices, and the output stamp records `options.printSettings: "file"`. The default is `"changed"`, so converted files don't change unless the option is used. The new example `examples/print-settings` converts a project both ways and shows what differs.
- **`profileListing()` builds the worker's `listProfiles()` answer from a catalog.** `profileListing(source, { snapmakerOrcaVersion, nozzleDiameter })` returns the `ProfileListing` a page gets from its worker: the release's profiles, every release the catalog holds, and `filamentModes`, the nozzle sizes each filament naming option has presets for. The worker calls the same function, so a unit test of a page's settings logic can run on exactly what the worker sends, with no worker and no browser. `ProfileListing` is now exported from `any2orca` as well as `any2orca/worker`. The new example `examples/profile-listing` shows it: a page's filament choices per nozzle size, tested on the real listing. Converted files don't change.

### Other

- **OrcaSlicer is a tested source slicer.** Projects saved by OrcaSlicer 2.5.3, with a Bambu Lab printer kept or with another maker's profile (a Sovol printer was checked), are read, converted and opened in Snapmaker Orca like the others, and two of its saves are now in the test projects. OrcaSlicer is named in the command line's help, the package description, the message for a project from a slicer that can't be converted, the READMEs and the docs. A project OrcaSlicer saved again from a Bambu Studio file marks none of the creator's settings as changed; the conversion's note says so, and `printSettings: "file"` keeps them. Converted files don't change.
- **A note when a file marks none of its print settings as changed.** Such a file, a project saved again in a second slicer for one, gets the U1 profile's values for settings the creator may have chosen, and the conversion used to say nothing about it. The note now names up to three of the values replaced, for example 'wall loops 3 → 2, top surface pattern "Concentric" → "Monotonic line", and 16 more', with choices by the names Snapmaker Orca shows (the settings catalog now has them, as `choiceLabels`), and says that the option to keep the file's print settings keeps them. A file whose values all match the U1's, or that marked nothing and carried nothing at all, gets the note it had before. Converted files don't change.

## 0.18.2

### Output-affecting

- **A filament set to a preset made for the standard hotend only no longer opens as modified in Snapmaker Orca.** On the U1's 0.4 mm nozzle a converted file holds two values for every filament setting, one for the standard hotend and one for the high-flow one. Some presets Snapmaker Orca ships are made for the standard hotend only: the Generic ones, the three Polymaker PLA Family presets and a few of Snapmaker's own, such as its TPU presets and PLA Basic. For a filament set to one of them by a filament option (`--filament-compliance`), or already named like one, the file listed `filament_flow_support` among the settings changed from the preset. Snapmaker Orca then marked the filament as modified, and editing another filament asked whether to keep a max volumetric speed with no old value. The file no longer lists it for a filament that is one of the U1's presets itself, so the filament opens as the preset it names. Every value in the file is the same as before; only that entry in `different_settings_to_system` goes. A filament that keeps the creator's name and values is listed as before, and so is everything on the other nozzle sizes.

## 0.18.1

### Other

- **A plate printed object by object that needs more filaments than the printer has toolheads no longer says its pauses are set up in Snapmaker Orca.** Snapmaker Orca applies no pauses to a plate printed object by object, so the note now says that and tells the reader to set the print sequence to by layer to use them. A plate printed by layer keeps its wording. Converted files don't change.

## 0.18.0

### Features

- **The worker's convert options take `layerHeight`, and its `listProfiles()` says where each filament naming option has presets.** `WorkerConvertOptions` now has `layerHeight`, which the worker already passed through to `convert()`, so a `WorkerProject` caller no longer gets a type error for a working option. `ProfileListing` gains `filamentModes`, the nozzle sizes each filament naming option has presets of its own for in that release (for example `polymaker: ["0.4"]`), the same as `filamentModeNozzleSizes` gives on a page that holds the catalog, so a page that only runs the worker can gray the Polymaker option out where it doesn't apply. The doc comment on the conversion's filament option now says what it does since 0.10.0: it sets each filament to a preset with that preset's own settings.

### Other

- **The Snapmaker Space note says what Space's rules list, for publishing, and leaves out a plate that already pauses at every filament change.** With a filament naming option on, the note now reads "To publish on Snapmaker Space: its review rules list more than four colors on one plate as a reason to turn a file down, unless the print pauses at filament changes or uses Full Spectrum. Plate 6 uses 5." It used to say that Space's review "turns down" such a file, but the only evidence is the written rules: a project with five colors on a plate was accepted at upload, and nothing is known about the later review. It also read like a second warning about the plate itself, which a plate note already gives. A plate whose plan for sharing toolheads finds a pause already at every filament change meets the rules' own exception, so it isn't named any more. The note about a preset name holding another maker's brand or printer model is gone: no conversion could give it, since the print and printer presets are the U1 profile's, a renamed filament carries a Snapmaker, Generic or Polymaker name, and a filament the option left as it was already has its own note. Converted files don't change.

## 0.17.0

### Features

- **A note when the creator's layers are thinner or thicker than the range Snapmaker's U1 profiles use for the nozzle, and an option to convert with one layer height.** Snapmaker Orca slices a layer height outside that range as it is, with no warning, and the conversion said nothing either. A project's variable layer heights, the layer heights set for ranges of an object's height and the layer heights set on objects stay as the creator set them whatever the nozzle size, so a 0.1 mm layer on the 0.6 mm nozzle (whose profiles use 0.12 to 0.42 mm) printed that way unnoticed, as did 0.2 mm layers on the 0.2 mm nozzle (whose profiles use 0.04 to 0.14 mm). Now a note under the new topic `layers` (in `NOTE_TOPICS`, after `profile`) says the project has layers as thin (or as thick) as a given height, the range the profiles use, that they stay as set, and how to use the range instead. Thin layers can be on purpose: filament paintings print at 0.04 mm on the 0.4 mm nozzle, so the note says so, and a layer height the creator changed is kept as set. Where the thin or thick layers come from an object's variable layer heights, it names the objects (the file stores the heights a layer height tool made, not the tool's settings) and says that a layer height set in Snapmaker Orca doesn't clear them. In a check of 447 real projects converted for each nozzle size, the note applies to 4 on the 0.4 mm nozzle (0.9%), 17 on 0.6 mm (3.9%), 23 on 0.8 mm (5.2%) and 40 on 0.2 mm (9.1%). The new `layerHeight` option (`--layer-height <mm>` on the command line) converts the project with one layer height, one of the heights the U1's profiles for the nozzle have, which replaces the creator's variable layer heights and the layer heights set for ranges of an object's height or on objects; a `layers` note says which were replaced, and the file's version note records the height. The layer notes are in `report.notes` only, not in the older `report.warnings`, so an app that shows the warnings adds the `layers` notes from `report.notes`. A height no profile of the nozzle has is refused, naming the ones that exist; it can't be combined with `profileId` or a preset. Without the option the creator's variable layer heights, ranges' layer heights and objects' layer heights are kept, as before. Checked in Snapmaker Orca 2.4.1: a project with variable layer heights on four objects, converted with `layerHeight: 0.18`, slices at 722 layers that are all exactly 0.18 mm. Library: `layerHeight` in the conversion options, and on each plate of `inspection.plateFilaments` and `report.plateFilaments` `layerHeights`, the thinnest and thickest layer it prints in mm (the first layer aside), with `variable` naming by id the objects whose layers vary. CLI: `convert --layer-height`, `inspect` prints a `Layers` line for each plate and `--json` carries `layerHeights`, and a problem report's plate line gives the layers. The new layer-height example shows a project's layers against the nozzle and converts it with one layer height.
- **A Polymaker filament option.** Next to Snapmaker and Generic, `filamentComplianceMode: "polymaker"` (`--filament-compliance polymaker` on the command line) sets each filament to a preset Snapmaker Orca ships, the way the other two do, with Polymaker's first. Every PLA gets Polymaker's preset for its kind, whoever made it: silk PLA gets Silk PLA Family; PolyMax, PLA Pro and tough PLA get Tough PLA Family; any other PLA gets General PLA Family. Snapmaker Orca ships those three for the 0.4 mm nozzle only. A filament none of them fits gets what the Snapmaker option gives it: PETG, ABS, ASA, TPU, filled or wood PLA, and every filament on the 0.2, 0.6 and 0.8 mm nozzles. `report.filamentComplianceBrandFallback` lists those, and a note says so ("Polymaker makes no U1 preset for PETG, ABS and ASA at this nozzle size, so those get the preset the Snapmaker option gives them."). On a nozzle size with no Polymaker preset at all, `report.filamentComplianceBrandSizes` gives the sizes that have them, and the note says it once: "Snapmaker Orca has Polymaker presets for the 0.4 mm nozzle only, so every filament gets the preset the Snapmaker option gives it." Colors and order stay, as with the other options. Snapmaker Space's written review rules name Polymaker next to Snapmaker and Generic as the filament brands it accepts. The Snapmaker and Generic options convert as before: in a check of 482 real projects, the Snapmaker option converts every one exactly as 0.16.0 did. For UIs: `FILAMENT_COMPLIANCE_MODES` lists the options in the order to show them after Original (Snapmaker, Polymaker, Generic), and `filamentModeHasPresets(table, mode, nozzleSize)` says whether an option has presets of its own for a nozzle size (Polymaker: 0.4 mm only), and `filamentModeNozzleSizes(table, mode)` which sizes those are, so a UI can gray it out elsewhere and say why. `resolveFilamentName` takes the new mode and sets `brandFallback` when it falls back. The version note records the option, and a version note's `filamentComplianceMode` now reads as stamped whatever short name a later release writes there (older releases read a Polymaker file's note as no note).

## 0.16.0

### Features

- **How a plate with more filaments than the U1 has toolheads prints on them.** A plate that uses five or more filaments but never more than four at the same height prints with a toolhead shared by two filaments, one after the other, with a pause between: at the pause the user unloads the first and loads the next, and the U1 purges and primes the new one on the prime tower. Until now the note only said such a plate "needs filament changes at pauses, which you set up in Snapmaker Orca". Now it says how: which filaments share a toolhead, where each prints, whether the project already has a pause between them and on which layer, where to add one if not, which filaments to load at the start, and that a filament coming in at a pause must be put on its toolhead by hand when sending the print (Snapmaker Orca's send screen matches filaments to toolheads by the loaded spools' colors, and that one isn't loaded yet). It also asks for a check of the sliced preview before printing, and says why: the layer numbers are worked out from the file, not from a slice, and a new layer height moves them. Layers are numbered from 1 as Snapmaker Orca's layer slider numbers them, worked out from the file the way Snapmaker Orca 2.4.1 builds them, variable layer heights and a layer height set for a range of heights (thicker first layers, say) included; for a plate whose layers the slicer builds its own way (a raft, supports with their own layer heights), the note gives heights in mm. A plate printed object by object gets no plan, since the slicer applies no pauses then. Checked against Snapmaker Orca 2.4.1's G-code of a real five-color project with a pause and of a color-by-layer print with thicker first layers, which the plan matches layer for layer, and against a print of the first on a U1; in a check of 482 real projects, 16 have such a plate, 6 of them with the pause already where it belongs. Converted files don't change. Library: `planFilamentSwaps()`, `report.swapPlans` (`SwapPlan`, `SharedToolhead`, `FilamentSwap`), and on each plate of `inspection.plateFilaments` and `report.plateFilaments` the filaments' `firstLayer` and `lastLayer`, the plate's `pauses` (`PlatePause`) and `byObject`. CLI: `inspect` prints each filament's layers, the plate's pauses and the plan, and `--json` carries `toolheads` and `swapPlans`. The plate-filaments example prints the plan.

## 0.15.0

### Output-affecting

- **The Snapmaker filament option gives a Polymaker PLA the Polymaker preset Snapmaker Orca ships for it.** Snapmaker Orca installs three Polymaker presets for the U1's 0.4 mm nozzle (General, Silk and Tough PLA Family), and Snapmaker Space's written review rules name Polymaker next to Snapmaker and Generic as the filament brands it accepts. Until now `--filament-compliance snapmaker` named a Polymaker PLA Snapmaker PLA SnapSpeed. Now a filament that is Polymaker's, by the maker the project names for it or by a name such as PolyTerra, PolyLite, PolyMax or Panchroma, becomes the Polymaker preset for its kind of PLA, with that preset's settings: silk lines take Silk PLA Family, PolyMax PLA and the PLA Pro lines Tough PLA Family, the other PLAs General PLA Family. A Polymaker filament none of the three fits (PETG, ABS, ASA, a filled PLA, any filament on another nozzle size) follows the same Snapmaker-then-Generic order as before, and a filament already on one of these presets keeps it. Files converted with the Snapmaker option that hold a Polymaker PLA change; files converted with Original or Generic don't. With either filament option on, the notes also say when a plate has more than four colors, which Snapmaker Space's review turns down unless the print pauses at filament changes. Library: `resolveFilamentName()` takes the source's vendor (`{ vendor }`) and returns the `brand` it chose for; `matchFilamentBrand()`; `inspection.filaments[].vendor`. Profiles: `filamentNames.brands` in each release's `index.json`.

### Other

- Pins any2orca-profiles 0.6.0.

## 0.14.1

### Fixes

- **The note about a filament 17 or higher names both filaments in its `slots`.** The note says which filament can be skipped and which filament it shares a plate with, but `slots` listed only the first (`[17]`), so an app drawing a color chip per named filament missed the second. `slots` now has both (`[1, 17]`); the note's text is unchanged.

## 0.14.0

### Features

- **`any2orca inspect <file.3mf>` shows what a project holds without converting it.** The command line could convert and compare, but not show what the web app shows when a file is dropped on it. `inspect` prints the printer and slicer version the project was saved for, its process preset, nozzle size and layer height, every filament with its color, material and preset name, and each plate's objects and the filaments it uses, with how each is used and between which heights. `--json` prints the whole reading as data (`"format": "any2orca-inspect"`, `"version": 1`; `inspection` is what the library's `inspect()` returns), and `--max-unpacked` raises the size limit as on `convert`. It reads source projects and converted ones alike, and exits 2 for a file it can't read.
- **Which filaments each plate uses.** A project can have more filaments than the U1 has toolheads, and until now nothing said which of them a plate needs. `inspect()` now reads it per plate: each filament the plate uses, how (its objects, a part, paint, a filament set for a range of heights, supports and raft, a tool change at a layer) and between which heights, with the most the plate needs at the same height. It counts what the slicer counts: a part's own filament or its object's, none of a part's own filament when it is painted all over, and tool changes at a layer only on a plate that otherwise prints with one filament. A conversion's notes say when a plate needs more filaments at the same height than the U1 prints with (it can't print as it is), when a plate uses more than four but never more than four at once (it prints with filament changes at pauses), and, for a project with more than four filaments, which ones each plate uses. The first two are things to act on before printing, so they come near the top of the notes under their own topic, `plate-filaments`, right after a filament the U1 can't take as it is, and at the top of `report.warnings`. Checked against Snapmaker Orca 2.4.1's own slices of converted projects: the same filaments, and the same number at one height, on every plate. The number is an estimate from the model's geometry, not a slice: a filament counts from the lowest to the highest point it is used at. Converted files don't change. Library: `inspection.plateFilaments` and `report.plateFilaments` (`PlateFilaments`, `PlateFilamentUse`, `FILAMENT_USES`). CLI: the notes on `convert`, and a line per plate under `--verbose`. A new example, `examples/plate-filaments`, prints a loading plan and exits 1 on a plate the U1 can't print as it is.
- **A problem report to copy into a bug report.** Reporting a file that converts incorrectly used to mean describing it by hand, or attaching a model that isn't yours to share. Now the web app has **Copy report** on the result and on an error, the command line has `convert --report`, and the library has `problemReport()`: a short text with the any2orca and profile data versions, where it ran, the source project's slicer, printer and process preset, how many plates, objects and filaments it has, each filament's material, color and preset name, which filaments each plate uses, the options, the profile it was converted with or the error's code and the step it stopped at, and the conversion's notes. It is built on your machine and sent nowhere; you paste it where you choose. It never holds the file's name, object or plate names, a path or an error's message: preset names are cut at the "(name.3mf)" Bambu Studio adds to an edited preset, and a note's text is included only when its wording can't quote the file (any other note is listed by its topic). The bug report form now takes it as one box. Library: `problemReport()`, `describeEnvironment()`, `describeUserAgent()`, `PLAIN_NOTES`. The batch-script example writes one for each file that fails.
- **A note when a plate uses filament 17 or higher together with the filament numbered 16 lower.** Snapmaker Orca 2.4.1 can leave a filament numbered 17 or higher out of some of its layers, with no message, when the filament 16 numbers below it prints on the same plate (17 with 1, 18 with 2), and 2.4.0's source builds its tool order the same way; a fix is proposed in Snapmaker/OrcaSlicer#1208. any2orca keeps every filament and its number, so the file doesn't change: the conversion's notes now name the plate and the two filaments, say what the release does, and give the way around it (separate plates, or a number from 1 to 16 for the higher-numbered filament), so the sliced preview gets a look before printing. A filament 17 or higher that is alone on its plate, or there without that partner, gets no note: in test slices it printed every layer. The note follows the release the file is converted for: each release's entry in the profile catalog now says the highest filament number it prints in every layer whatever else is on the plate, read from that release's own source code when the profile data is generated, so a release with the fix has no limit and gets no note. Library: `ProfileCatalog.sharedLayerFilamentLimit` (16 for 2.4.0 and 2.4.1, null for a release without the limit). Profiles: `slicer.sharedLayerFilamentLimit` in each release's `index.json`. Converted files don't change.

### Other

- **A Dockerfile for hosting the web app yourself.** `examples/self-hosting` gains a Dockerfile that builds the web app from the repository and serves it with the example's own nginx config, so a container has the same security headers, caching and 404 as the nginx and Apache configs there. Its tests check it against the repository on every run and, when asked for, build the image, run it and put the same header checks to the real web app. `docs/run-the-web-app.md` shows the two commands.
- Pins any2orca-profiles 0.5.0.

## 0.13.0

### Features

- `report.notes`, every note of a conversion in one list sorted by topic (`NOTE_TOPICS`: filament diameter, nozzle size, profile, filament presets, reading the file, settings, plates), each topic's headline first, each note once with the filament slots it names, in one style (a capital at the start, a period at the end, "0.4 mm"). It holds the sentences of `report.warnings`, `report.profileNotes` and `filamentNotes()`, which stay as they are, with their overlap now documented. The command line prints the notes with their topics (`note [nozzle]: ...`). Under `--nozzle match`, a filament tuned for another nozzle size now says it was converted with the U1's closest profile rather than "your nozzles". `filamentPresetNotes()` gives the filament naming option's sentences with their slots.

## 0.12.1

### Features

- **The worker's `matchProfile` takes the nozzle size.** `project.matchProfile({ nozzle: "0.6" })` from `any2orca/worker` picks among the profiles for that size, or for the creator's size with `"match"`, the same way `convert` does with the same option, so a page can show the profile a conversion will use without matching on its own thread.

### Other

- **The web app says which nozzle size a file was converted for, and its FAQ explains the nozzle setting.** The result line and What changed read "for 0.4 mm nozzles" (or the size chosen), in single and batch conversion, and a new FAQ answer says which size a file is made for and why a filament tuned for another nozzle size or diameter takes Snapmaker's preset's settings. The profile shown before converting now comes from the converter itself for every nozzle size.

## 0.12.0

### Output-affecting

- **Snapmaker Orca no longer opens a converted file with its first filament marked as modified.** Each filament's embedded preset (`Metadata/filament_settings_N.config`) held the source file's values as they were before the conversion laid them out for the U1: one value where the U1 keeps a standard and a high-flow value, no parent preset, and the filament's color as its default color. It didn't match the filament it was written for, and Snapmaker Orca marked the first filament modified whenever its name appeared only once in the file. Now each embedded preset holds what the file holds for its filament, with its parent in `inherits`. Only the embedded presets change; the project settings are the same.
- **Files are converted for the nozzle size your U1 has, 0.4 mm unless you say otherwise, instead of the size the creator used.** A MakerWorld project sliced for a 0.6 mm nozzle used to become a U1 0.6 conversion, which the U1's firmware refuses at print start when 0.4 mm nozzles are installed. Now the profile, its layer heights and the filament values are the U1's for your size, the creator's size is noted when it differs (with a What changed item under Your choices), and a project that mixes nozzle sizes (Bambu Studio's multi-diameter mode, as on the H3C) is converted for your size with a note naming the filaments that were on other sizes. A project that names no nozzle size is converted for your size too, matched by its layer height, where it used to get the catalog's default profile whatever its layer height. A filament the creator tuned for another nozzle size than the file is for keeps its name, color, temperatures and other filament facts, but takes the U1 preset's calibration for its material at your size (flow ratio, max volumetric speed, pressure advance, retraction, cooling), since those described the creator's nozzle; the first note names the filaments, and the color is unchanged so a preset of your own can be chosen in Snapmaker Orca. The size is one for all four toolheads, as Snapmaker Orca allows; a release that allows a different size per toolhead will say so in its profile catalog (`catalog.mixedNozzleSizes`), which is where per-toolhead sizes would start. Library: the `nozzle` option on `convert()` and `matchProfile()` (`"0.2"` to `"0.8"`, or `"match"` for the creator's size, the old behavior); `NOZZLE_CHOICES` and `DEFAULT_NOZZLE`; `report.nozzle` and `ProfileChoice.nozzle` say what was used; `inspection.nozzleDiameters` lists every size a project uses; the version note records `options.nozzle`. CLI: `--nozzle <size|match>` on `convert`, and `any2orca nozzle <size>` saves your size in the config file for every conversion. Refused together with a `--profile` or preset of another size.
- **A project with fewer than four filaments gets copies of its last filament for the U1's other toolheads, as Snapmaker Orca adds them when a project is switched to the U1.** The creator's filaments stay first, unchanged and in order; each copy has the last filament's preset and settings and a new color, the first of Snapmaker Orca's new-filament colors (teal, cream, red) the project doesn't already use. No object uses the copies, and What changed says how many were added. Snapmaker Orca sets every U1 project up for four toolheads when it opens one, and a file with fewer filaments opened with a "Customized Preset" notice naming no preset, and with one filament, with that filament marked modified.
- **In a project with exactly two filaments, the second one now gets Snapmaker's standard values for the filament settings the source file doesn't have.** It got Snapmaker's high-flow values instead, because a stock standard and high-flow pair was read as one value for each of the two filaments: a ramming flow of 40 at tool changes instead of 30 in every such file, and, in files without them, a max volumetric speed of 40 (capped to 22, with a note) instead of 20 and a pressure advance of 0.024 instead of 0.02. Projects with one, three or more filaments were right.
- **A Bambu Studio project mixing filaments with and without a high-flow value keeps the creator's filament settings.** Bambu Studio stores a value only for the nozzle variants each filament's preset has (Generic PLA has a standard value only), so four filaments can have seven values for one setting. Those lists were read as stale, and 20 filament settings, including nozzle temperatures, flow ratio, max volumetric speed, retraction and Z hop, got Snapmaker's stock values for every filament, with a warning: a max volumetric speed of 20 mm³/s for Generic PLA where the file has 12. Now each filament's values, its high-flow value included, are read from where the file says they are, as Bambu Studio reads them. Projects where every filament has the same number of values were right.
- **A filament the creator's printer took at another diameter is set to a U1 preset for its material, and every filament in a converted file is 1.75 mm.** A Bambu H3C project keeps 2.85 mm for a filament on its 2.85 mm TPU PrintTool, with values tuned for that filament in that tool (a flow ratio of 1.21, for one); left in the file, Snapmaker Orca computed the extrusion for filament nearly three times thicker, and the values would have been wrong for 1.75 mm filament anyway. That filament now takes Snapmaker's preset for its material (Generic's where Snapmaker has none, or when you chose the Generic option) with that preset's settings; its color, material and place in the order stay. The first note of the conversion says so and asks you to load 1.75 mm filament and check the preset's settings, since the creator's filament may print differently; What changed lists it under the firmware group. A filament whose material has no U1 preset keeps the creator's settings with its diameter set to 1.75 mm, with the same note.

### Fixes

- **Comparing settings (`any2orca diff`, and the full comparison in What changed) shows a Bambu Studio project's filament settings one filament at a time when its filaments have different numbers of values.** Bambu Studio stores a value only for the nozzle variants each filament's preset has (Generic PLA has a standard value only), and those settings were listed as one row covering every filament.

### Other

- **The web app has a "Your U1's nozzle size" setting.** Next to the Liber High Flow Hotend toggle: 0.2, 0.4, 0.6 or 0.8 mm, or "Match the file" for the size the creator used. It's remembered between visits, the profile picker lists the profiles for that size, and every conversion, batch conversion and preset match uses it. The help text says what it changes and that Snapmaker Orca uses one size for all four toolheads.

## 0.11.0

### Output-affecting

- **Snapmaker Orca no longer warns about modified G-code when it opens a converted file, and a filament named like another printer's preset stays usable with the U1.** Since 0.10.0 each filament's list of changed settings named every filament setting, its start and end G-code included, and Snapmaker Orca warns about every G-code setting such a list names. Now the list names only the settings that differ from the preset Snapmaker Orca resets the filament to, so the app keeps every value that differs and fills in the rest with the same values. Under Original, a filament whose name isn't one of Snapmaker Orca's U1 presets (a Bambu preset, say) gets the preset the Snapmaker option would choose as its parent (Snapmaker PLA Matte for a matte PLA, Generic where Snapmaker has none): its name and the creator's values stay, and Snapmaker Orca no longer resets it to another printer's preset of the same name, which listed only that maker's printers. A filament whose base is a U1 preset takes that preset's own filament G-code. A filament no U1 preset fits names what the creator changed, what the conversion changed and the printers it can be used with. In the test projects, the Snapmaker and Generic options change only the lists; Original also gains the parents, and its filament G-code changes only where the parent's differs from Snapmaker's stock comment (a comment too).
- **Snapmaker Orca keeps the nozzle type a converted file records.** The file records the U1's stock stainless steel 0.4 nozzle and the hardened steel 0.6, or hardened steel when you choose hardened nozzles, so Snapmaker Orca can warn when a filament is too abrasive for the nozzle. Snapmaker's own printer presets have the 0.4 and 0.6 swapped, and Snapmaker Orca's app reset the file's nozzle type to the installed preset's when it opened the file, so the warning followed the swapped value there; only the command line used the file's. Now the printer's entry in the list of changed settings names the nozzle type, so the app keeps it. Where the file and the installed preset agree, nothing changes; where they differ, the app shows the printer preset as modified.

### Other

- **any2orca needs Node 22 or newer.** Node 20 reached its end of life in April 2026 and no longer gets security fixes, so CI tests Node 22 and 24. Nothing in the library's API or the CLI changes.
- **The docs say that warning and error messages can be reworded in any release.** Branch on an error's `code`, or on whether `report.warnings` or `inspection.warnings` has any entries, never on the text. The library README, the two fields' doc comments and the publishing ideas say so.

## 0.10.0

### Output-affecting

- **The Snapmaker and Generic filament options set each filament to its preset's own settings, and every option keeps what the file says when Snapmaker Orca opens it.** Snapmaker Orca's app resets a filament whose name matches one of its presets to that preset's settings when it opens a project, while its command line uses the file's own values, so a relabeled file printed differently depending on how it was sliced (the creator's 225 °C in the file, Snapmaker's 220 °C in the app). Now a slot set to a Snapmaker or Generic preset takes that preset's own settings, standard and high-flow values and its start and end G-code included, from the profile catalog, so the file, the app and the command line agree; colors and order stay. `report.filamentPresets` lists each such slot and the creator's values it replaced, and the new `filamentNotes(report)` says it in words, the same sentences the web app and the CLI show. Original keeps the creator's filaments exactly, and every filament's list of changed settings now names every filament setting, so Snapmaker Orca keeps the creator's values even for a filament named like one of its presets. In the quick corpus, Original changes only that list (no setting's value); the Snapmaker option changes the filament settings of every project with a filament it renames. With a profile catalog that has no preset settings, the options change names only and say so.

### Other

- Pins any2orca-profiles 0.4.0.

## 0.9.2

### Fixes

- **A preset's values are checked against the Snapmaker Orca release it converts for.** The check used the strictest limits of every supported release together, so a value the chosen release accepts could be left out: a raft initial layer expansion of -1 (2.4.1's own stock value) or a bridge density above 100% when converting for 2.4.1. Each release's own limits now apply; a PrusaSlicer project, read before a release is chosen, is still checked against what every supported release accepts. Converted files don't change.

## 0.9.1

### Other

- **`VERSION` is typed as `string`.** It was typed as its own value ("0.9.0"), so its type changed with every release; its value is unchanged.

## 0.9.0

### Breaking

- **The public API is now the documented one, and from here on it only grows.** This release removes what was never meant to be public and opens the lists of values the library returns, so that adding a slicer, an error code or a conversion step never breaks code built on any2orca again. A check in CI compares the API's shape with a committed report. Everything that changed, and what to use instead:
  
  - **Lists of values the library returns can gain values.** `SourceVendor`, `Any2orcaErrorCode`, `ChangeReason`, `ConvertStage`, `MatchSource`, `DiffStatus`, `DiffAttention`, `ValueLayout`, `SourceFormat` and `SupportedNozzleDiameter` are now the known values or any other string. Code that maps every value, such as a `Record<SourceVendor, string>` or an exhaustive `switch`, needs a fallback for a value it doesn't recognize. The known values are exported next to each type: `SOURCE_VENDORS`, `ANY2ORCA_ERROR_CODES`, `CHANGE_REASONS`, `CONVERT_STAGES`, `MATCH_SOURCES`, `DIFF_STATUSES`, `DIFF_ATTENTIONS`, `VALUE_LAYOUTS`, `SOURCE_FORMATS` and `SUPPORTED_NOZZLE_DIAMETERS`, with a `Known...` type for each.
  - **The validation schemas are no longer exported,** so the library's types mention no validation library: `StatsEventSchema` is replaced by `parseStatsEvent()` (what a sender may send, exactly) and `receiveStatsEvent()` (what a collector stores: the same event, with a maker or match source the collector doesn't know yet stored as `"other"` instead of refused, so a collector a few releases behind still counts every conversion); `PresetSchema` and `PresetFileSchema` by `parsePresetFile()`, which already existed; `OutputStampSchema` by `decodeStamp()`, likewise. The types those schemas produced (`OutputStamp`, `ConvertObject`, `HighFlowHotends`, `Shifts`, `ProfileMatch`, `ProfileIndex`, `StatsEvent`) are plain interfaces now, with the same fields.
  - **Internal helpers are no longer exported:** `cleanWarnings`, `detectNozzleDiameter`, `isReleasePath`, `labelOf`, `lookupFilamentColorName`, `parseFilamentType`, `matchFilamentLine`, `normalizeTierName`, `parseTierName`, `pickProfile`, `presetFingerprint`, `recordStatsChoice`, `valueLayout`, and the constants `ABOVE_STOCK_DEFAULTS`, `BOOKKEEPING_KEYS`, `MAX_DIFF_KEYS`, `MAX_INDEX_BYTES`, `MAX_PROFILE_BYTES`, `NEVER_SENT`, `NO_STATS_CHOICE`, `PRESET_KEYS`, `PRESET_EXCLUDED_KEYS`, `REF_PATTERN`, `SETTINGS_CATALOG`, `SETTINGS_CATALOG_SOURCE` and `VALUE_LAYOUT_TEXT`, with the types `PickProfileResult`, `TierAwareProfileCandidate` and `LoadedProfile`. Use `matchProfile()` to pick a profile, as the docs always said. A catalog's `load()` and `prusaBundle()` methods, which the engine used, are no longer reachable either; for Snapmaker's stock settings as a diff side, use the new `stockDiffSide(profileId, catalog)`, the counterpart of `presetDiffSide()`; `listProfiles()`, `get()`, `list()`, `releases()`, `forRelease()`, `retiredSuccessor()` and `prusaBundles()` stay. If you used one of these, open an issue: adding one back is not a breaking change.
  - **A stamp from a newer any2orca still reads.** `decodeStamp()` accepts a source format it doesn't know, instead of reading the file as unstamped. Converted files don't change.

### Fixes

- **A partner link whose download stalls stops after 60 seconds, and you can cancel it.** When a site's `?manifest=` link points to a server that stops sending, the web app used to wait forever; it now stops after 60 seconds with nothing received and says so, and a Cancel button stops the download at any time and returns to the start screen. While it downloads, the heading says "Downloading files..." instead of "Inspecting 3MF archive...", and while it waits for a partner site's hand-off, "Waiting for the partner site...". Converted files don't change.

### Other

- **The NOTICE says what the settings catalog holds.** It now says plainly that the settings catalog includes Snapmaker Orca's setting labels and the names of its settings pages and sections, alongside facts about each setting. No code or converted file changes.

## 0.8.0

### Breaking

- **`SourceVendor` has a new value, `"qidi"`.** Code that maps every value, such as a `Record<SourceVendor, string>` or an exhaustive `switch`, needs an entry for it.

### Features

- **QIDI Studio projects are a supported source.** QIDI Studio saves in Bambu Studio's format, so its projects already converted; now they're tested (a QIDI Studio 2.7.2.73 save of the shared scene is a fixture) and named in the help, the README and the package description. The inspection's `sourceVendor` is `"qidi"` for them, read from the printer a filament preset names, since QIDI Studio writes its printer as "Q1 Pro". Converted files don't change.

## 0.7.3

### Output-affecting

- **A project with an empty plate converts with every plate's objects on their own plate.** The converter laid out only the plates that had objects, but the file keeps every plate, and Snapmaker Orca puts an object on the plate whose area it's in: in a project with plates 1, 3 and 4 used and plate 2 empty, the objects opened on plates 1, 2 and 3, so per-plate settings, names and pauses went with the wrong objects. Each plate now goes to the place of its own number on the U1's grid, over every plate the file has, and an empty plate stays empty; empty plates after the last used one also count toward the grid's width, as Snapmaker Orca counts them. The conversion notes each empty plate ("plate 2 has no objects in the project; it stays empty, so the other plates keep their numbers"), and the report's plate count includes them. A PrusaSlicer project with an empty bed between used ones is placed the same way, with each bed's pauses on its own plate. In a corpus of 1,568 projects, 3 move (each has an empty plate before a used one, or an empty last plate that widens the grid) and 12 change only their plate count; no other converted file changes.
- **Converting a converted file again gives no notes about "the creator", and a filament with no id of its own is written with an empty one.** A file already set up for the U1 lists every setting as changed, so the converter read its own high-flow layout back as a creator's change and said it didn't fit ("the creator changed filament_flow_support, but its values ... don't fit"); that layout is written for the U1's nozzles afterwards and is no longer read as a change. A project whose source has no filament ids (every PrusaSlicer project, and a few Bambu Studio family ones) was given one Snapmaker preset's id for its first filament and none for the rest; each filament now gets an empty id, as Snapmaker Orca writes for a filament not from its library, and relabeled filament names get their presets' own ids. In a corpus of 1,568 projects, the ids are the only change to converted files, in the 84 projects that had none; the notes changed only on re-conversion.

### Features

- **The report says where each plate sits on the U1, and the inspection how many plates there are.** `report.plateOrigins` gives each plate's position on the U1's plate grid, in mm from plate 1, empty plates included, so a plate view can draw each plate's objects without working out the grid itself. `inspect()` gains `plateCount`, the project's plates with empty ones included; `plates` still lists the ones with objects. For a PrusaSlicer project, `sourcePlateOrigins` now has an entry for every bed up to the last used one.

### Other

- **Converted files are written in about half the time.** The output is compressed at deflate level 3 instead of 6: on a sample of 192 real projects that wrote in 51% of the time, for files 1.7% larger. On a 1.4 GB project, compression was about 50 s of a 75 s conversion. Every file inside the converted project is unchanged; only the zip's compressed bytes differ, and Snapmaker Orca opens it the same way.
- **The web app shows empty plates.** The plate view has a tab for every plate in the project, an empty one marked as such ("Plate 2, empty"), and draws each plate's objects where the converted file puts them, using the report's plate positions; before converting, a project with an empty plate at the end is drawn on its own grid too.

## 0.7.2

### Other

- **The command line's help, the package description and the API reference name PrusaSlicer.** `any2orca --help` and the npm page listed five source slicers and left PrusaSlicer out, though PrusaSlicer projects have converted since 0.5.0. Converted files are unchanged.
- **The web app names PrusaSlicer everywhere it lists the supported slicers.** The FAQ answer about which files you can drop, the filament names setting and the example preset names now include Prusa, and a PrusaSlicer project is tested end to end in the page, including batch mode and the What changed panel. The README has a Supported slicers table.

## 0.7.1

### Output-affecting

- **A PrusaSlicer project with its Brim box unchecked converts with no brim.** PrusaSlicer's Brim checkbox is the brim width: unchecked is a width of 0, with the brim type left as it was ("outer only", say), and PrusaSlicer prints no brim. Snapmaker Orca draws a brim by its type alone, so the converted file had one: "outer only" with the U1's stock 5 mm width, or the stock automatic brim for a project from a PrusaSlicer old enough to have no brim type. A width of 0 now becomes Snapmaker Orca's "no brim". An object with its own brim width keeps its own brim, on or off. Converted PrusaSlicer files change where the box was unchecked; Bambu Studio family files don't.
- **A PrusaSlicer project's supports convert as PrusaSlicer shows them.** The Supports menu on PrusaSlicer's sidebar (none, everywhere, build plate only, or for support enforcers only) and the filaments supports print from are now carried as the project has them, even when they're the preset's own values. Before, only what differed from the preset came through, so a project that turned supports on got Snapmaker's stock tree supports instead of the snug or grid supports PrusaSlicer showed; an XL or MK4 Input Shaper preset's default, "for support enforcers only", became Snapmaker's stock "off", leaving painted enforcers unused; and a soluble-support preset's support filament and zero contact distance became any filament with a gap. When supports are on, the kind of support (tree for organic, normal for snug and grid) comes with them, for the project and for an object that turns supports on itself. A support or wipe tower filament number the project doesn't have is left to the stock value. Converted PrusaSlicer files with supports on, or on an enforcers-only preset, change; Bambu Studio family files don't.
- **An object placement that isn't a number is left as written.** A source project whose item transform has the right number of values but one that isn't a number (or is beyond what a number can hold) had that value written into the converted file as `NaN` or `Infinity`, with no warning. The placement is now left exactly as the source had it, and the conversion says so. Projects whose transforms are numbers, which is every project a slicer saves, convert byte for byte as before.

### Features

- **The inspection says where a PrusaSlicer project's beds sit.** `inspect()` gains an optional `sourcePlateOrigins`, each plate's offset from the first in the source project, keyed by plate number. PrusaSlicer 2.9 lays its beds out in rings with a gap of at most 100 mm and later rows above the first, not on Bambu Studio's grid, so a plate view that assumed that grid drew the objects of a PrusaSlicer project's third and fourth beds off the bed. Absent for the Bambu Studio family. The web app's plate view uses it, so each bed of such a project is drawn on its own plate. Converted files are unchanged.

### Fixes

- **A crafted project can't stall the converter.** Four more parsers scanned the rest of a file again for every tag that never ended: the lookup of an object's mesh block and of its placement (every source), the object names and plate entries (every source), the step that writes the recentered placements into the converted file (every source), and the PrusaSlicer print-preset lookup, which rescanned a long preset name for every "(" in it. A file built to have tens of thousands of such tags took minutes to hours; each reads the text in one pass now, and a regression test holds the time. Converted files are unchanged.
- **Projects with many filaments or many PrusaSlicer parts open and convert faster.** Four steps did work that grew with the square of the project's size: writing one filament preset per filament name, looking up each filament's color name, reading the parts of a PrusaSlicer object, and splitting PrusaSlicer's multi-part objects. Each now takes one pass. A 38 MB PrusaSlicer model with 200 multi-part objects splits in 27 ms instead of 3.5 seconds, with a third of the memory, and a project with thousands of filament slots opens without a pause. The split also reads a crafted mesh with tags that never end in one pass, where it took seconds. Every filament is still kept, in the file's order, and converted files are unchanged.
- **A damaged config or state file no longer stops the command line.** A `config.json` in the CLI's config folder whose update-check entry had the wrong shape stopped `convert`, `diff`, `presets` and `profiles` with a type error before any work was done; a `.any2orca-state.json` in an output folder holding something other than records did the same to a batch or watch run. Both files are now checked when read, and an entry of the wrong shape is ignored, as a missing one is.
- **PrusaSlicer 2.9.7 projects convert without an unknown-setting note, and a crafted bed number is skipped.** PrusaSlicer 2.9.7 adds one printer setting, used filament compensation (it scales the filament statistics, never the extrusion); it's now known, and like every printer setting the U1 keeps its own. A color-change block whose bed number isn't one of PrusaSlicer's beds (a negative one, in a crafted file) is skipped, as PrusaSlicer 2.9.7 now does, instead of being put on plate 1 or on a plate that doesn't exist.
- **The worker client settles every call, and a bundle can be handed over without a copy.** A reply from the worker that said a call failed but carried no readable error left that call waiting forever (a page showed "Converting..." for good); such a reply now rejects the call with `invalid_file`. `unwrapBundle` takes the same `transfer` option as `open`, so a caller can move a large bundle into the worker instead of copying it, and the worker no longer copies each entry a second time before handing it back.

### Other

- Pins any2orca-profiles 0.3.1, which holds the corrected NOTICE for the PrusaSlicer presets.
- The web app loads its Advanced tools when they're opened instead of with the first screen, so the first load is smaller.

## 0.7.0

### Output-affecting

- **A PrusaSlicer conversion carries only the print settings the creator changed.** `any2orca-profiles` now ships Prusa Research's print presets as ten PrusaSlicer releases shipped them, 2.2.0 to 2.9.6 (from the bundle in PrusaSlicer's own repository at each release tag, AGPL-3.0 like that package), with each release's built-in defaults, and the converter compares a PrusaSlicer project's print settings with its named preset from the release that saved the project (the newest at or below it), resolved through the preset's inheritance the way PrusaSlicer resolves it, with the built-in default standing in for a setting the preset leaves alone. Only the settings that differ are carried; Snapmaker's stock stands for the rest, as it does for a Bambu Studio family project, whose own list of changed settings the converter has always used. The report says which preset was compared and how many settings differed. A project on a preset the bundle doesn't have (a user's own, or a name an older PrusaSlicer wrote) is converted as before, every mapped print setting carried, and the report says so. Filament settings are carried whole for every source, as before. Profile sources that don't implement the new optional `readSource` keep the previous behavior, as does a site whose copy of the profile data has no bundles.

### Features

- **A PrusaSlicer project's beds become plates.** PrusaSlicer 2.9 can place objects on several beds, laid out on a grid around the printer's bed; each becomes a plate in the converted file, with its objects and its own pauses and color changes, and the report counts them. An object off every bed stays on plate 1, with a warning. A project saved before 2.9 has one bed and one plate, as before.
- **A PrusaSlicer project's bed size shows in the inspection.** The printer's bed shape and height are now read into the project (never transferred to the U1 file, which keeps its own), so `inspect()` and the web app's plate view show the source bed, an XL's 360 x 360 mm say, instead of a default. Converted files are unchanged by this.

### Fixes

- **A crafted PrusaSlicer project can't stall the converter.** Two of the PrusaSlicer reader's parsers (the per-object settings file, the color-change file) scanned the rest of the file again for every block that had no closing tag, so a file built to have hundreds of thousands of them took minutes; both now read the file in one pass, like the model parsers. A regression test holds the time.

### Other

- Pins any2orca-profiles 0.3.0, which holds the PrusaSlicer presets.

## 0.6.0

### Output-affecting

- **Six more PrusaSlicer settings are carried.** A trace of every dropped PrusaSlicer key through Bambu Studio's, OrcaSlicer's and Snapmaker Orca's rename tables found no missed rename, and six settings with the same meaning under another name, confirmed on both slicers' descriptions: "keep fan always on", automatic infill combination and its maximum layer height, a solid layer every N layers ("insert solid layers"), clockwise wall direction, support layers synchronized with the object (Snapmaker Orca's independent support layer height, inverted), and a filament's ramping lift (its Z-hop type). Only PrusaSlicer conversions change; the report's list of settings with no counterpart is shorter by those six.
- **A PrusaSlicer project's printer settings are the U1's.** The converter listed every mapped setting as changed by the creator, printer settings included, so a PrusaSlicer printer's retraction and single-extruder purge moves reached the file (Snapmaker Orca replaced them with its printer preset's on load, as the re-save of five converted files showed). Only print settings are listed now, as for a Bambu Studio family project, whose own list never names printer settings; the printer's values in a converted file are the U1 profile's.

## 0.5.0

### Output-affecting

- **The stamp records the source.** `Metadata/any2orca.json` in a converted file now has a `source` field: the project's format (`bambu-family` or `prusaslicer`) and the slicer version it was saved by. Nothing else in the file changes. A stamp without the field is from an earlier release and means the Bambu Studio family; `decodeStamp` reads both.

### Features

- **PrusaSlicer projects convert.** A project saved by PrusaSlicer (2.2 to 2.9.6 tested) is read like one from the Bambu Studio family: its settings are translated to Snapmaker Orca's keys (390 of them have a rule; the ones with no counterpart are listed in the report), every filament is kept with the color PrusaSlicer shows, an object's parts become Snapmaker Orca's parts with their own filaments and settings, painting (multi-color, seams, supports, fuzzy skin) is carried, a color change at a height becomes a pause there (the U1 stops for the swap; Snapmaker Orca writes no G-code for a color change of its own), variable layer heights are kept, and the printer's own settings stay the U1's. Layer-range settings aren't carried yet; the report says so. `inspect()` names Prusa Research printers, and a project from a slicer built on PrusaSlicer (SuperSlicer, an older AnycubicSlicer) is still refused by name.

## 0.4.1

### Features

- **Converting is faster, most of all on slower machines.** Writing the converted file took more than half of a large conversion's time: every mesh file was recompressed at the slowest setting, for a file a few percent smaller. The converter now uses a faster setting. A 102.6 MB real project converts in 30 seconds instead of 58 on the same laptop, with the file 0.2% larger; the saving is the same share of the time on any machine, so an older computer, or a phone running the web app, gains the most seconds. Every entry in the converted file is the same as before, byte for byte. Only the zip wrapper's bytes differ, so a hash of the whole file changes; the output is still the same for the same input and options.

## 0.4.0

### Features

- **The report lists every filament, with the name it had and the name it has.** `report.filaments` has one entry per slot, in the file's order: slot, color, type, the source preset name and the output name (the same, or what the naming option renamed it to). `any2orca convert --verbose` prints the list. Every filament stays, however many: the U1 loads four at a time, but a project can use many more, swapped in at the pauses planned in Snapmaker Orca, and that planning depends on the file's own order; a test now guards that nothing is dropped, merged or reordered.
- **The report says why a profile was matched.** `report.profileNotes` carries the matcher's sentences when an auto-match wasn't plain (the source nozzle has no U1 profile, say); empty for an exact match, a given profile id or a preset.
- **A project from a slicer the library doesn't convert has its own error code.** A readable project saved by PrusaSlicer, or a slicer built on it, now fails with `unsupported_slicer`, with the slicer's name in `error.slicer`, instead of `invalid_file`; the message is unchanged. A damaged file stays `invalid_file`, so an app can tell the two apart.

### Other

- **The model's own metadata is kept,** as before: designer, license, copyright, title, origin and description in `3D/3dmodel.model` stay as they were, and only `Application` changes. A test now says so, and the README too.
- **The worker docs say how to go on after a failed worker:** listen for its `error` event, make a new one, and open the other files again.

## 0.3.2

### Fixes

- **No policy violations under a strict content security policy.** zod, which the library uses to check its input, calls the `Function` constructor once to see whether it may compile faster parsers. A policy without `'unsafe-eval'` (a browser extension's, or a site's) refuses it, and zod falls back, but the browser reported a violation each time a page or worker loaded the library. The library now turns zod's compiled parsers off as it loads, before it creates any schema, so the call never runs. Converted files are byte-for-byte the same and conversions take the same time. zod's setting is shared by every copy of zod in the same page or worker; call `z.config({ jitless: false })` before importing any2orca to keep compiled parsers for your own schemas.
- **A zip that isn't a 3MF says so.** A zip with neither a 3MF project nor a 3MF inside it (a bundle of STL files, say) was refused as a 3MF that "holds only the model". It now gets its own message.
- **The Web Worker settles every call when the worker fails.** If the worker fails to load or stops (out of memory on a very large file, say), `createConverterWorker` now rejects every call in flight with a message saying so, and refuses later ones, instead of leaving them waiting forever.

### Other

- **Messages don't name the library,** so an app can show them as they are: the ones about a project from another slicer, a project too large, an archive with a repeated entry, an oversized model file, a retired profile and a catalog without filament names. The command line adds its own `any2orca profiles` hint for a retired profile.

## 0.3.1

### Fixes

- **A PrusaSlicer project now says so.** A project saved by PrusaSlicer, or a slicer built on it (an older AnycubicSlicer, for one), was refused as a 3MF that "holds only the model, with no print settings". It does have print settings, in another format, so the message now names the slicer the file says it came from and the five any2orca converts. Nothing else changes: those projects still aren't converted.

## 0.3.0

### Output-affecting

- **Files are now made for Snapmaker Orca 2.4.1 by default:** its stock U1 values, its 16 new settings (color penetration depth, support transition and prime tower interface options, first-layer travel acceleration and jerk, filament adhesiveness) and the `Snapmaker_Orca-2.4.1` version line. Every file converts differently from 0.2.0; re-convert to get 2.4.1's values. To keep converting for 2.4.0, pass `--snapmaker-orca-version 2.4.0` (or `snapmakerOrcaVersion: "2.4.0"`), or pick it in the web app.
- **A color penetration depth deeper than the shell has layers is lowered to fit,** as Snapmaker Orca 2.4.1 does when it opens the file, so it shows no warning.

### Profiles

- Uses any2orca-profiles 0.2.0, which holds Snapmaker Orca 2.4.1's U1 profiles (the default) and 2.4.0's.

### Features

- **Choose the Snapmaker Orca release a file is converted for:** `--snapmaker-orca-version <x.y.z>` on `convert`, `profiles`, `diff` and `presets`, and the `snapmakerOrcaVersion` option in the library and on the Web Worker's calls that read profiles. The default is the newest release the catalog holds. Pick the one you slice with: Snapmaker Orca's command line stops at a value an older release doesn't accept. `any2orca profiles` names the releases, and a release the catalog doesn't hold is refused with the list (a new error code, `release_not_found`).
- In the library: `ProfileCatalog.releases()` and `forRelease(version)`, an optional `release(path)` on `ProfileSource` (implemented by `fetchProfileSource`, `dirProfileSource` and `memoryProfileSource`), and `releases` in the Web Worker's `listProfiles()`, for a version picker.

### Fixes

- **A preset's values are checked against the limits every supported release accepts,** so a preset can't carry a value that one of them refuses: `support_threshold_angle` must be at least 1 (2.4.1's minimum) and `raft_first_layer_expansion` at least 0 (2.4.0's).

### Other

- The 0.1.0 changelog's note on slicing without `--allow-newer-file` is corrected: the command line of Snapmaker Orca 2.4.0 and 2.4.1 still needs `--allow-newer-file` for every project.

## 0.2.0

### Output-affecting

- **A filament's start and end G-code is now always the U1's own,** like every other kind of G-code. Source filament presets carry code for their own printer: Bambu's switches its chamber fan, and Creality Print 7.3's moves Z for the K2, with a variable Snapmaker Orca doesn't know, so those files didn't slice. Files converted from Bambu Studio and Creality Print change, and so does any other file whose filaments use those presets (an ElegooSlicer project with Bambu PLA, for example); re-convert them to get this. What changed counts the filament G-code with the printer settings that use the U1's own, and the filaments' line says their G-code is the U1's.

### Other

- **ElegooSlicer and Flash Studio (Flashforge's slicer) are named as supported sources** in the CLI's help, the README and the package description. Projects from both were already detected and converted. All five source slicers are now tested on one shared project, which converts, slices in Snapmaker Orca, and uploads to Snapmaker Space with Snapmaker filament names.

## 0.1.0

First release under the any2orca name, formerly bambu2orca and its `@kuzuri.ao/b2o` command-line tool. The whole conversion now runs on your own machine: no account, no API key, no quota, and nothing you convert is sent anywhere.

### Output-affecting

Compared with b2o 0.0.12 and the bambu2orca web app. Re-convert a file if you want these:

- **Snapmaker's real stock values.** Settings the creator never changed now get Snapmaker's stock value for the matched profile. The old profiles came from one captured project that carried personal tuning (for example an outer wall speed of 50 mm/s instead of Snapmaker's 200).
- **Snapmaker's stock machine G-code and printer settings,** including the start G-code's purifier and chamber control, even when the source file marks its own G-code or printer settings (retraction, z-hop, wipe and the rest of the printer preset) as changed, as every Snapmaker Orca save does. A filament's own retraction and G-code still come with the filament. Converted files carry no embedded print or machine presets, like Snapmaker Orca's own stock projects.
- **Settings that describe the U1 keep the U1's value** from Snapmaker's profiles (arc fitting off, and a few toolchanger and layout settings). Six values the old converter forced (raft first-layer expansion, single-extruder priming and four prime tower values) now follow Snapmaker's stock unless the creator changed them.
- **Speeds and accelerations** from the source are capped at the U1's machine limits. Accelerations and travel speed above Snapmaker's stock aren't carried over unless you choose to keep them; a creator's lower values are kept.
- **Filament max volumetric speed** is capped at 22 mm³/s, or 40 on a toolhead with the Snapmaker Liber High Flow Hotend. On the 0.4 nozzle each filament carries a standard and a high-flow value, as Snapmaker Orca 2.4 stores them. Lower values are kept.
- **Re-converting a Snapmaker Orca project keeps its filament tuning** for both the standard and the high-flow hotend: temperatures, flow ratio, pressure advance, retraction and the rest, including in projects that mix filaments with one value and with two. Before, the high-flow values were replaced by the standard ones, and in a mixed project these settings were reset to Snapmaker's stock values.
- **The 0.4 nozzle is stainless steel,** the U1's stock nozzle, so Snapmaker Orca warns about abrasive filaments correctly (Snapmaker's profiles say hardened steel until their 2.4.2). `--hardened-nozzle` records hardened nozzles.
- **The file says it was made for Snapmaker Orca 2.4.0.** Its `Application` line now reads `Snapmaker_Orca-2.4.0`, what Snapmaker Orca 2.4.0 writes in its own saves, instead of the source slicer's (for example `BambuStudio-02.08.02.61`), and the extra `OrcaSlicer` line is gone. The G-code is the same. (This note first said Snapmaker Orca's command line then slices converted files without `--allow-newer-file`. That holds only for a build with Snapmaker's pending command-line fix: the 2.4.0 and 2.4.1 releases still need `--allow-newer-file` for every project.)
- **Snapmaker and Generic filament names are real U1 presets.** `--filament-compliance snapmaker|generic` now names each filament after its product line (plain PLA, Bambu PLA Basic included, becomes Snapmaker PLA SnapSpeed; Matte stays Matte; Silk stays Silk), using the presets Snapmaker installs for the nozzle size converted to. Some of the old names didn't exist in Snapmaker Orca. The filament's id and vendor change with the name, as in Snapmaker Orca's own saves. Where Snapmaker makes no preset for a line (plain PETG, for example) the Generic one is used, and where neither exists for that nozzle size the creator's name stays; both are reported.
- **The Liber High Flow Hotend can be set per toolhead** (`--high-flow-toolheads 1,3`), and filaments on a high-flow toolhead now slice with their high-flow filament values (temperature, max volumetric speed up to 40, pressure advance and the rest). Before, every filament kept its standard values, so 22 mm³/s held back the high-flow speeds. Filament N prints on toolhead N; filaments 5 and up follow the toolheads only when all four are the same.
- **Reproducible output:** converting the same file with the same options gives byte-identical output, so checksums change only when the content does. Every entry in a converted file carries the same fixed time, so a file no longer records when it was converted.
- **Two-nozzle Bambu printers (H2D, H2C):** speeds and other print settings the creator changed are now carried over. These printers store such settings once per nozzle and per standard or high-flow hotend, and the old converter silently kept Snapmaker's stock value instead. Where the two nozzles disagree, the lower value is used, with a warning.
- **Overhang speeds** the creator changed are carried over, like their other speeds; before, they always took Snapmaker's stock value. Ones above stock can be set back with `--use-stock`.
- **Filament lists with stale entries** (more values than filaments, with no nozzle variants named, as in some Snapmaker Orca 2.3 saves) keep each filament's own first value, as Snapmaker Orca reads them, with one warning that lists the settings (not one per setting, which could run to dozens); before, values from different filaments were mixed. A list with too few values is reported instead of replaced silently.
- **An unusable layer height or a nozzle size with no U1 profile** is reported, and a layer height of 0 or below no longer picks the finest profile.
- **Flush volumes always fit the project's filaments,** written as Snapmaker Orca reads them. Converting a two-nozzle printer's project (H2D, H2C), or one whose flush volumes were resized, could give a file Snapmaker Orca's command line crashed on or partly ignored.
- **Embedded filament presets carry their own filament's id,** not the id of one of Snapmaker's stock PLA presets.
- **Objects are never pulled into each other** to fit a plate onto the U1's smaller bed; a plate that can't fit without that gets a warning to split it, instead of a file Snapmaker Orca refuses to slice.
- **A version note** in every converted file, `Metadata/any2orca.json`: the any2orca version, profile and options, so a file can be matched to a later fix and bug reports are exact. Leave it out with `--no-stamp` or `stamp: false`.

### Profiles

- Uses `any2orca-profiles` 0.1.0, the Snapmaker U1 catalog at Snapmaker Orca 2.4.0, now a package of its own.

### Breaking

- **For b2o users:** there are no API keys or quotas, and `--watch` takes its folder as its own argument (`--watch ./incoming`).

### Features

- **Presets:** save your own print settings from a project you tuned in Snapmaker Orca (`any2orca presets add`), convert anyone's model with them (`--preset`), and share them as a JSON file. A preset carries only what you changed from Snapmaker's stock profile.
- **Compare settings:** `any2orca diff a.3mf b.3mf`, `--against-stock` to see what a creator changed from Snapmaker's stock profile, or `--against-preset` to see what your preset would change. Values above stock or the U1's limits are marked; `--json` for scripts.
- **What changed:** `convert --explain` lists every change a conversion made, grouped by why, and `--explain-json` writes it next to the output. `--use-stock` and `--keep-higher` choose, per setting, between Snapmaker's stock value and a faster one from the file.
- **Paired values are explained.** In `diff` and What changed, a setting with two values (the U1's standard and Liber High Flow Hotend values, or another printer's per-nozzle ones) gets a note saying which is which, and a `layout` field in the JSON. `valueLayoutNotes()` gives the same notes for your own display.
- **Large projects.** Projects that unpack to up to 2 GB convert anywhere, the web app included; the command line and the library go further with `--max-unpacked` or `maxUnpackedBytes` (up to 16 GB). Above 1 GB a warning says converting takes a minute or two and a few GB of memory, and `inspect()` reports `unpackedBytes` so a UI can say so before converting. A project over the limit is refused with the `too_large` code.
- **A library and a Web Worker** for Node and browsers, the same engine the web app and the CLI use.
- **Windows, macOS and Linux.** The command line and the whole test suite run on all three. In Command Prompt and PowerShell, which leave wildcards to the program, `any2orca convert "models/*.3mf"` expands them itself (file names only, files only, at most 5,000 matches); saved presets and the config file live in `%APPDATA%\any2orca` on Windows.
- **Text from files is printed safely.** Conversion warnings, everything the CLI prints and its log file never carry terminal control codes or direction overrides from a file's names or values, and `plainText()` does the same for your own output. Presets files and version notes with such characters in their text are refused.

### Fixes

- **Projects with a very large mesh convert.** A single part file bigger than about 512 MB (a detailed sculpt, say) made the conversion fail with an internal error; large meshes are now read in pieces.
- **Sliced plate files (.gcode.3mf) are refused** with a message saying to convert the project they were sliced from. They hold G-code for the printer they were sliced for and usually no model, and a converted copy carried that G-code into a file labeled for the U1.
- **Stricter checks on crafted files:** a project that repeats an entry name or holds more data in an entry than it declares is refused, and models with more than 1,000 objects are refused before any work is done on them.
- **A setting the creator changed that can't be carried over** is now reported, with a warning, instead of being dropped silently. Filament settings, which are always carried over with the filament, no longer trigger this warning.
- **Safer batch and watch runs.** An output that is the input under another case or through a symlink is refused, as is `--archive-dir` on the watched folder or an input's own folder; two inputs with the same name no longer overwrite each other's output; a file that fails while it may still be copying in gets one retry. `--out-dir` is created if missing, an overwritten output says `(replaced)`, `--dry-run` names the profile, and file errors are sentences. `--json` output keeps unusual characters as JSON escapes.

## Before any2orca (as bambu2orca and b2o)

any2orca continues bambu2orca (the web app) and `@kuzuri.ao/b2o` (its CLI), whose conversion ran on a server. any2orca's first release changes some output on purpose; its "Output-affecting" list says what. Notable output-affecting changes from the earlier period, newest first, in case you have files made with the old tool:

- **2026-10-19 (b2o 0.0.12):** Per-object overrides with an empty entry, for example `inner_wall_speed` set to `50,nil` (Bambu Studio 2.8 writes these as one value per nozzle variant, even for single-nozzle printers), no longer reach the output: the first value is kept. Snapmaker Orca 2.4.0 refused to open a file containing one ("Deserializing nil into a non-nullable object"). Files made earlier that Snapmaker Orca 2.4.0 would not open can be re-converted.
- **2026-10-14:** Converted files use Snapmaker Orca 2.4.0's preset names (for example "0.20mm Standard @Snapmaker U1 (0.4 nozzle)"), so Snapmaker Orca 2.4.0 opens them on its own system preset. Files converted before then open in Snapmaker Orca 2.4.0 as "Project-inside presets"; re-convert them if you want them attached to the system preset.
- **2026-10-14:** When no profile exactly matches a file's layer height, the file keeps its own layer height instead of taking the nearest profile's.
- **2026-10-14:** Option for the Snapmaker Liber High Flow Hotend (all four toolheads).
- **2026-09:** The source file's brim setting is always kept. Before this, a source printer's default "auto" brim could become "no brim".
- **2026-09:** Bambu-only nozzle settings are removed, so they can't leak into U1 files.
- **2026-09:** Profiles synced to Snapmaker Orca 2.3.6.
- **2026-09:** Flush volumes are resized to the real filament count when a source file's own arrays don't match it.
- **2026-08:** Bambu Studio's "Painted" brim is mapped to Orca's own "painted" value instead of an unrelated Orca feature with the same internal name.
