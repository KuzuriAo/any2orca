# CLI reference

`any2orca convert`, `diff`, `inspect`, `presets`, `profiles`, `nozzle` and `telemetry`. Every command also answers `--help`; this page adds what `--help` doesn't cover, and documents it in one place.

A converted file names Snapmaker's own printer, print and filament presets, so Snapmaker Orca opens it ready to slice; there's no preset to pick first. If Snapmaker Orca asks whether to keep the project's presets, keep them.

```sh
npx any2orca convert model.3mf      # no install needed
npm install -g any2orca             # or install it once
```

## `any2orca convert <files...> [options]`

Converts one or more `.3mf` files, one at a time, never in parallel.

- **Zip files.** A `.zip` bundling several `.3mf` files (a "download all variants" archive) is expanded into a batch automatically. Each entry inside it converts as its own file.
- **Wildcards.** `*` and `?` in a file name (`convert "models/*.3mf"`) are expanded by the command itself, so they work in Command Prompt and PowerShell too. They match files by file name only, not folder names or subfolders, up to 5,000 matches. A pattern that matches nothing is an error.

| Flag | Default | Meaning |
|---|---|---|
| `--profile <id>` | auto-matched | Use this profile instead of matching one. See [`any2orca profiles`](#any2orca-profiles-options). |
| `--snapmaker-orca-version <x.y.z>` | the newest | Convert for this Snapmaker Orca release: its profiles, stock values and version line. Pick the release you slice with; its command line stops at a value an older release doesn't accept. A release any2orca doesn't have is refused, with the list. See [Snapmaker Orca releases](snapmaker-orca-releases.md). |
| `--preset <name\|file>` | unset | Convert with your own print settings: a saved preset's name, or a presets file holding one preset. Converts onto the preset's profile and writes its settings over the creator's. Not with `--profile`. See [Presets](presets.md). |
| `--above-stock keep\|stock` | unset | A `--preset` file's speeds or accelerations above stock: keep them all, or use Snapmaker's stock value for all. A saved preset was decided when it was saved. |
| `--keep <setting,...>` | unset | A `--preset` file: keep only these settings above stock; the rest use stock. |
| `--use-stock <setting,...>` | unset | Use Snapmaker's stock value for these print speeds instead of the creator's faster ones, e.g. `outer_wall_speed`. |
| `--keep-higher <setting,...>` | unset | Keep the creator's value for these settings even when it's higher than stock: accelerations, travel speed, or `filament_max_volumetric_speed` (not capped at 22/40). The U1's machine limits still apply. `--explain` shows the flag next to each value it applies to. |
| `--filament-compliance <mode>` | unset | `snapmaker`, `polymaker` or `generic`: set each filament to a preset Snapmaker Orca ships, with that preset's own settings, for marketplace uploads such as Snapmaker Space. Colors and order stay. See [Filament presets](#filament-presets). |
| `--print-settings changed\|file` | `changed` | Which of the file's print settings to take: only those it marks as changed, or, on a project saved again in a second slicer, also the creator's unmarked choices. See [Which print settings are taken](#which-print-settings-are-taken). |
| `--high-flow` | off | All four toolheads have the Snapmaker Liber High Flow Hotend. Ignored, with a note, on a nozzle size with no high-flow option. See [High-flow hotends](#high-flow-hotends). |
| `--high-flow-toolheads <list>` | unset | Only these toolheads have the Liber High Flow Hotend, numbered 1 to 4, e.g. `1` or `1,3`. Otherwise the same as `--high-flow`; use one or the other. |
| `--hardened-nozzle` | off | Your U1 has hardened steel nozzles instead of the stock stainless steel 0.4. The file records it, so Snapmaker Orca warns about abrasive filaments (carbon or glass fiber) correctly. Only changes 0.4 nozzle conversions: Snapmaker makes the other sizes only in hardened steel. |
| `--nozzle <size\|match>` | the saved size, else `0.4` | The nozzle size your U1 has, which the file is converted for: `0.2`, `0.4`, `0.6` or `0.8`, or `match` for the size its creator used. Refused together with a `--profile` or preset of another size. See [Nozzle size](#nozzle-size). |
| `--layer-height <mm>` | the creator's layers | One layer height for the whole project. Refused together with `--profile` or a preset, which name their own layer height. See [Layer height](#layer-height). |
| `--explain` | off | After each file, print what the conversion changed, grouped by why. See [What changed](what-changed.md). |
| `--explain-json` | off | Also write that record, with every settings difference, as `<output>.what-changed.json` next to each output. |
| `--max-unpacked <size>` | `2GB` | The most a project may unpack to, e.g. `4GB` or `3000MB`, up to `16GB`. For a very large project; converting needs about twice that much memory. A project over the limit is refused with the reason, and one over 1 GB converts with a warning. |
| `--report` | off | After each file, print a problem report to copy into a bug report, between two marker lines and followed by the link to the bug report form: versions, where it ran, what the project is (slicer, printer, filaments, plates), the options, the result or the error's code and step, and the notes. Text only and nothing is sent; it holds no file name, object names or paths ([Privacy](privacy.md#the-problem-report)). |
| `--no-stamp` | off | Leave the small version note (`Metadata/any2orca.json`) out of the converted file. It says which any2orca version, profile catalog and options made the file, so it can be recognized if a bug turns up; see [the output stamp](output-stamp.md). The file works the same without it. |
| `--out-dir <dir>` | next to each input | Created if missing. |
| `--suffix <text>` | `_U1` | Output filename suffix. `""` removes it; refused if that would make the output overwrite the input. |
| `--skip-existing` | off | Skip a file whose output already exists. For resuming an interrupted batch. |
| `--watch <dir>` | unset | Watch this folder, converting each new `.3mf`/`.zip` as it settles, until Ctrl+C. Takes no `<files...>`. Requires `--out-dir` pointing somewhere else; `--archive-dir` must be somewhere else too. |
| `--archive-dir <dir>` | unset | After a file fully converts, move the original here (created if missing). |
| `--log-file <path>` | unset | Append every log line, timestamped, to this file too. |
| `--quiet` | off | No terminal output. Requires `--log-file`, so errors still go somewhere. |
| `--dry-run` | off | Show which profile each file would use; write nothing. |
| `--verbose` | off | Also show the matched profile, each filament, the filaments each plate uses and the full conversion log. |
| `--profiles-dir <dir>` | the bundled catalog | Use a profile catalog folder instead. |
| `--dry-run-telemetry` | off | Print the usage-stats event for each file instead of sending it. |
| `--stats-endpoint <url>` | `$ANY2ORCA_STATS_ENDPOINT` | Send opted-in stats to your own collector. Must be `https://`, or `http://localhost` for testing one. `ANY2ORCA_STATS_ENDPOINT` is only read when stats are on, so a bad value can't stop a conversion while stats are off. |

### Filament presets

`--filament-compliance` sets each filament to a preset Snapmaker Orca ships for the nozzle size converted to, with that preset's own settings. The notes say which filaments changed and what they replaced.

| Mode | What each filament gets |
|---|---|
| `snapmaker` | Snapmaker's preset for its product line: plain PLA becomes Snapmaker PLA SnapSpeed, Matte stays Matte. Where Snapmaker has no preset for a line, Generic is used. A Polymaker PLA gets one of Polymaker's presets |
| `polymaker` | One of Polymaker's presets for every PLA, whoever made it. The rest get what `snapmaker` gives them, with a note naming them |
| `generic` | The Generic preset for its product line |
| unset | Nothing changes: the creator's filaments, names and settings stay, apart from the [two cases below](#filaments-that-change-in-every-mode) |

Where no preset fits a filament, it stays as the creator had it.

#### Polymaker's presets

Snapmaker Orca ships three, for the 0.4 mm nozzle only:

| Preset | The PLA it's for |
|---|---|
| Silk PLA Family | Silk PLA |
| Tough PLA Family | PolyMax, PLA Pro and tough PLA |
| General PLA Family | Any other PLA |

- **Under `snapmaker`,** a filament counts as Polymaker's by the maker the project names for it, or by a name such as PolyTerra, PolyLite or Panchroma. A Polymaker filament that none of the three fits follows the same order as the rest.
- **Under `polymaker`,** none of the three fits PETG, ABS, filled or wood PLA, or any filament on the 0.2, 0.6 and 0.8 mm nozzles.

#### Snapmaker Space

Snapmaker Space's written review rules name Snapmaker, Generic and Polymaker as the filament brands it accepts. They also list more than four colors on a plate as a reason to turn a file down, unless the print pauses at filament changes. With any of the modes on, the notes say when a plate has more than four colors. A plate that already pauses at every change isn't named.

#### Filaments that change in every mode

Two kinds of filament get values from a U1 preset even when the option is unset. The first note names them.

- **Another diameter.** A filament the creator's printer took at another diameter (Bambu's H3C has a 2.85 mm TPU tool) is set to Snapmaker's preset for its material, or Generic's under `generic`, with that preset's settings. Its values were tuned for that filament, and the U1 takes 1.75 mm, so the note asks you to load 1.75 mm filament.
- **Another nozzle size.** A filament tuned for another nozzle size than the file is for (the creator printed with 0.6 mm nozzles, you have 0.4) takes the U1 preset's calibration for its material at your size: flow ratio, max volumetric speed, pressure advance, retraction and cooling. It keeps its name, color, temperatures and other filament facts, so a preset of your own can be chosen in Snapmaker Orca.

### Which print settings are taken

- **`--print-settings changed`** (the default) takes only the settings the file marks as changed from its printer's own preset. The rest use the U1 profile's tuned values.
- **`--print-settings file`** is for a project saved again in a second slicer that left the creator's choices unmarked. It takes those choices too: walls, shells, infill, seams, supports, ironing, fuzzy skin and the like.

OrcaSlicer, opening a Bambu Studio project, can name its presets after that file and mark only what is changed after that. any2orca recognizes the file by that and by OrcaSlicer's version line. With `changed`, such a project gets a note naming the values that were replaced; with `file`, a note says what was kept.

On any other file, `file` changes nothing, since what the file doesn't mark is its printer's own preset, and a note says so.

Either way, speeds and accelerations keep their own rules, line widths are kept only for the same nozzle size, and the U1's machine limits still apply. See the [print-settings example](../examples/print-settings).

### High-flow hotends

With `--high-flow`, or `--high-flow-toolheads` for only some toolheads, the file records which ones have the Liber High Flow Hotend, so Snapmaker Orca matches your printer:

- **Filaments.** A filament printing on a high-flow toolhead uses its high-flow values: temperature, max volumetric speed, pressure advance and the rest.
- **Speeds.** Snapmaker's high-flow speeds apply on the profiles that have them (0.20mm Standard on the 0.4 nozzle today). A speed the creator changed is theirs here too: the one they set for a high-flow nozzle, or their standard one if they printed with that.
- **Which filament is on which toolhead.** Filament N prints on toolhead N. Filaments 5 and up are swapped onto a toolhead when printing, so with only some toolheads high flow they stay standard, with a note.

Without either option the file is for standard hotends, whatever the creator printed with. A speed they set for a high-flow nozzle is then used only where it's slower than Snapmaker's stock speed.

Some projects print with both kinds of nozzle, such as one filament on a standard nozzle and another on a high-flow one. Standard toolheads then get the speeds set for the standard nozzle, and high-flow toolheads the ones set for the high-flow nozzle.

### Nozzle size

The file is converted for one nozzle size on all four toolheads, as Snapmaker Orca allows. The profile, its layer heights and the filament values are the U1's for that size, and the file records it. The U1's firmware refuses a file whose nozzle size isn't the one installed.

- **A project made for another size** is converted anyway, with a note.
- **A project that mixes sizes** (Bambu Studio's multi-diameter mode) gets a note naming the filaments that were on other sizes.
- **`--nozzle match`** converts each file for the size its creator used, as any2orca did before 0.12.

Save your size once with [`any2orca nozzle`](#any2orca-nozzle).

### Layer height

The creator's layers stay unless you pass `--layer-height`. Snapmaker Orca slices them as they are, with no warning, even outside the range Snapmaker's profiles use for your nozzle, so a note says when some fall outside it:

| Nozzle | The range Snapmaker's profiles use |
|---|---|
| 0.2 mm | 0.04 to 0.14 mm |
| 0.4 mm | 0.08 to 0.32 mm |
| 0.6 mm | 0.12 to 0.42 mm |
| 0.8 mm | 0.16 to 0.56 mm |

Layers thinner than that can be deliberate, as in filament paintings, which print at 0.04 mm on the 0.4 mm nozzle.

`--layer-height <mm>` uses one layer height instead. It replaces the creator's variable layer heights and the layer heights set on objects or for ranges of an object's height. A note says what it replaced, and the file's version note records the height. The height has to be one the U1's profiles for your nozzle have: `any2orca profiles --nozzle 0.6` lists them (0.18, 0.24 and 0.3 mm for the 0.6 mm nozzle).

### Exit codes

`0` if every input converted; `1` if any input failed, or if the arguments themselves are invalid (caught before anything runs). `--watch` runs until Ctrl+C and has no exit code of its own.

### The state file

With `--watch`, `--archive-dir` or `--skip-existing`, a small file records each input's outcome, so the same unchanged file isn't redone on the next run:

- **Location:** `.any2orca-state.json` in the output directory (`--out-dir`, or next to the inputs).
- **Format:** `{ "<input filename>": { "fingerprint": "<size>:<mtimeMs>", "outcome": "succeeded" | "failed-once" | "permanently-failed" } }`. The fingerprint is the file's size and modification time, not a content hash, so even a same-size edit (fixing a typo in a plate name) is seen as changed.
- **`succeeded`**: skipped on a later run as long as the fingerprint matches.
- **`failed-once`**: the first time an unchanged file fails with a problem in the file itself (a corrupt archive, an unknown `--profile`). It's tried once more, in case it was still being copied in.
- **`permanently-failed`**: the same unchanged file failed that way twice, never for a transient problem (disk full, an unreadable catalog). Skipped on later runs until the file actually changes or you fix and replace it.
- A path is compared by the file itself, not its spelling: an output that is the input under another case or through a symlink is refused, and two inputs with the same name in one batch can't overwrite each other's output (the second is refused; give them different names or convert them separately).
- Never written for `--dry-run`, which has nothing to record.

### Patterns

A folder that gets new files over time:

```sh
any2orca convert --watch ./exports --out-dir ./converted
```

A one-shot batch on a schedule, e.g. cron, with `--archive-dir` so nothing needs rescanning next time:

```sh
*/5 * * * *  any2orca convert ./exports/*.3mf --archive-dir ./exports/done --out-dir ./converted --log-file ./any2orca.log --quiet
```

### Slicing the converted file in a script

A script that converts a project, slices it with Snapmaker Orca's command line (`--slice`) and sends the result to a printer has nobody looking at the plate in between. Two things to build in:

- **Convert for the release the script slices with** (`--snapmaker-orca-version`). The command line stops on a value from a newer release that the app only shows a notice for; see [Snapmaker Orca releases](snapmaker-orca-releases.md).
- **Check the slicer's exit code, and expect the prime tower to be the reason now and then.** any2orca puts the prime tower of every plate at the release's own position, 15 mm and 220 mm from the plate's corner. It doesn't carry the position the creator chose, and it doesn't check the tower against the objects. Most plates are fine with that, and only a plate that prints with two or more filaments has a tower.

When the tower does meet an object:

- **In the app,** you see a conflict after slicing and drag the tower away.
- **On the command line,** the slice ends instead. Snapmaker Orca 2.4.1 logs `gcode path conflicts found between WipeTower and <object>`, writes no G-code for the plate, and exits with 155 on macOS (its own code -101, "G-code conflicts detected after slicing").

So treat any exit code other than 0 from the slicer as "a person opens this file in Snapmaker Orca", and never queue a plate that has no G-code. For a tower conflict the fix in the app is to move the tower or the object and save the project.

## `any2orca diff <a.3mf> <b.3mf> [options]`

Compares project settings, grouped and named the way Snapmaker Orca shows them. It takes two projects, or one project and something to compare it with. It reads project files of up to 512 MB.

| Flag | Meaning |
|---|---|
| `--against-stock [<profile id>]` | Compare one project with Snapmaker's stock profile. |
| `--against-preset <name\|file>` | Compare one project with a preset as it converts. |
| `--group print\|filament\|machine\|other` | Only this group. Repeatable. |
| `--all` | Include settings that are the same. |
| `--sort attention\|setting\|status` | The order. The default, `attention`, puts values above the U1's limits first, then those above stock. |
| `--json` | Print the full result as JSON. |
| `--snapmaker-orca-version <x.y.z>` | Compare with that release's stock profiles. Default: the newest. |
| `--profiles-dir <dir>` | Use a profile catalog folder instead of the bundled one. |

Exit codes: `0` no differences, `1` differences, `2` an error.

What it's for and how it decides what's a difference: [Compare 3MF settings](compare-settings.md).

## `any2orca inspect <file.3mf> [options]`

Shows what a project holds, read the way `convert` reads it, without converting or writing anything. It reads source projects and converted ones alike; `convert`'s notes say the same for the converted file, in words.

| Flag | Meaning |
|---|---|
| `--swap-sheet` | Print only the steps for each plate that changes filaments at pauses. See [Steps to copy or print](#steps-to-copy-or-print). |
| `--color-list` | Print only the colors each plate prints in, by layer. See [Colors to share](#colors-to-share). |
| `--json` | Print the whole reading as JSON. See [JSON output](#json-output). |
| `--max-unpacked <size>` | As on `convert`. |

Exit codes: `0` read, `2` a file that can't be read or a usage error.

```
any2orca inspect model.3mf
```

```
model.3mf
  Printer         Bambu Lab X1 Carbon (bambu)
  Process preset  0.20mm Standard @BBL X1C
  Nozzle          0.4 mm
  ...
  Plates
    Plate 3: 2 objects, filaments 1, 2, 3
      1: objects, 0 to 25.6 mm (layers 1 to 128)
      2: objects, 0 to 25.6 mm (layers 1 to 128)
      3: paint, 0 to 25.6 mm (layers 1 to 128)
```

It prints:

- **The project:** the printer and slicer version it was saved for, its process preset, nozzle size and layer height.
- **Every filament:** its slot, color, material and preset name, and the product color name where the preset and color match a known filament.
- **Each plate:** its objects and the filaments it uses, how each is used (its objects, parts, paint, a filament set for a range of heights, supports, a tool change at a layer) and the heights it is used between.
- **How many filaments a plate needs at the same height,** when that is fewer than it uses, since the U1 prints with four at a time. That number is an estimate from the model, not a slice.

### Plates with more than four filaments

A plate with more filaments than the U1 has toolheads, but no more at the same height, gets how it prints on them. This one is from a project with five filaments on one plate and a pause at 12 mm:

```
    Plate 2: 2 objects, filaments 1, 2, 3, 4, 5, 2 at the same height
      ...
      Layers: 0.2 mm
      Pause: layer 60 (12 mm)
      On the U1's 4 toolheads: load 1, 2, 3, 4 to start
        filaments 4, then 5 share a toolhead: 4 to 5, a pause on a layer from 25 to 100: in place at layer 60 (12 mm)
```

- **What to load, and what shares a toolhead.** It lists the filaments to load at the start, and those that share a toolhead one after the other. A filament that comes back higher up can be unloaded and loaded again, and is then listed twice on its toolhead.
- **Where the pauses go.** For each change it gives the pause the project already has, or the layer to add one on. That layer is one without a color change or other custom G-code, since Snapmaker Orca's layer slider holds one mark per layer. Changes that can share a stop get the same layer.
- **When no plan works,** even with a pause on every free layer, it says that it found no way to print the plate, and not to add any pauses.
- **Marks the slider doesn't show.** It lists the ones hidden by an earlier mark on the same layer. Any edit on the slider deletes them.
- **A plate printed object by object** gets no pauses and no plan: the slicer applies no pauses then.

### Layers

Where a plate's layers can be worked out from the file, each filament gets the layers it prints on, numbered from 1 as Snapmaker Orca's layer slider numbers them, and the plate's pauses are listed with their layers.

- **How they're worked out.** The way Snapmaker Orca 2.4.1 builds them, variable layer heights and a layer height set for a range of heights included. They come from the file, not from a slice, so check the sliced preview before printing.
- **When they can't be numbered.** A plate with a raft, supports with their own layer heights, Snapmaker's mixed-filament layer modes or precise Z height gets its heights in mm instead.
- **The `Layers` line** is the thinnest and thickest layer the plate prints, the first layer aside, to compare with [the range for your nozzle](#layer-height). Where a plate's layers can't be numbered, it comes from the layer heights the file sets.

### Steps to copy or print

`--swap-sheet` prints what to do for each plate that changes filaments at pauses, in order, with a box to tick before each step: what to set in Snapmaker Orca, what to load, what to set when you send the print, and what to take out and load at each pause. To keep it, send it to a file or a printer: `any2orca inspect model.3mf --swap-sheet > steps.txt`.

```
Filament changes for plate 2
The number after a filament's name is its number in Snapmaker Orca.

In Snapmaker Orca
[ ] Add a pause on layer 3 (0.6 mm).
[ ] Add a pause on layer 7 (1.4 mm).
[ ] Slice the plate and look through the preview: between one pause and the next, only the filaments loaded then should print.

Load before you start
[ ] PolyTerra PLA #000000 (1)
[ ] PolyLite PLA #FFFFFF (2)
[ ] Basic Red (4): Bambu PLA Basic
[ ] PolyLite ABS #5B6579 (5)

When you send the print
[ ] Put PolyLite PETG #0056B8 (3) on the same toolhead as PolyTerra PLA #000000 (1).

Pause 1: layer 3 (0.6 mm)
[ ] Take out PolyTerra PLA #000000 (1) and load PolyLite PETG #0056B8 (3) in its place. Keep PolyTerra PLA #000000 (1): it comes back at pause 2.
[ ] Resume the print.

Pause 2: layer 7 (1.4 mm)
[ ] Take out PolyLite PETG #0056B8 (3) and put PolyTerra PLA #000000 (1) back in its place.
[ ] Resume the print.
```

- **Filament names.** A filament goes by its product color name where the preset and color match a known one, and otherwise by its preset and color.
- **Pauses.** Every pause is listed, also one with nothing to change, with its layer and its height in mm. The layer is left out on a plate whose [layers aren't numbered](#layers). The height is left out for a pause to add on a plate whose layer thickness changes 100 times or more, as variable layer heights can make it.
- **No sheet.** A plate that has more than four filaments and no sheet gets a line that says why.

### Colors to share

`--color-list` prints the colors each plate prints in, from the first layer up, to paste beside a model you share:

```
Layer 1: Basic Black
Layer 5 (0.56 mm): Bambu PLA Matte #8BD5EE
Layer 11 (1.04 mm): Pause
Layer 12 (1.12 mm): Basic Black
```

- **Layers and heights.** Each line has the layer a color starts on and the height that layer ends at, as a slicer's layer slider shows them, worked out from the file's own layers. A list made before a height range changed the thickness of the first layers has layer numbers that no longer fit the file, though its heights do; this one has both.
- **What's listed.** A color that comes back is listed again, and a change to the color already printing isn't. Of two changes on one layer, the last one counts. The pauses are the ones the project has, also those the layer slider doesn't show.
- **Filament names** are as on the steps, without their numbers unless two would read the same.
- **No list.** The list is for a plate where each layer is one color. A plate that colors its objects, parts, paint or supports differently gets a line that says so instead, as does one whose layers aren't numbered or that prints object by object.

### JSON output

`--json` prints an object with:

| Field | What it holds |
|---|---|
| `format`, `version`, `file` | `"any2orca-inspect"`, `1` and the file's name |
| `inspection` | What the library's `inspect()` returns, every object with its plate and footprint included |
| `toolheads`, `swapPlans` | The library's `planFilamentSwaps()` for each plate that needs a plan, when one does |
| `swapSheets` | With `--swap-sheet`: the library's `swapSheet()` for each plate with steps |
| `colorLists` | With `--color-list`: the library's `colorList()` for each plate with a list. Its `steps` are each a `color` (`layer`, `height`, `filament` number, `name` and `color`) or a `pause` (`layer` and `height`) |

## `any2orca presets`

```
any2orca presets add <name> <tuned.3mf> [--above-stock keep|stock | --keep <settings>] [--force]
any2orca presets list [--json]
any2orca presets show <name> [--json]
any2orca presets remove <name>
any2orca presets export [<name>...] [--out <file>] [--force]
any2orca presets import <file> [--above-stock keep|stock | --keep <settings>] [--force]
```

Makes a preset from a project you tuned in Snapmaker Orca (only the print settings you changed from its U1 profile), keeps your presets, and shares them as `any2orca-presets.json` files.

- **Values above stock.** `add` and `import` list any speeds or accelerations above stock and need a choice for them: `--above-stock keep`, `--above-stock stock`, or `--keep <setting,...>` to keep only some.
- **Where they're saved:** `presets/` inside the [config folder](#config-file).
- **`--snapmaker-orca-version <x.y.z>`** checks a preset against that release's profiles (default: the newest).
- **`--profiles-dir <dir>`** uses a profile catalog folder instead of the bundled one.

Exit codes: `0` done, `1` an error, or for `import`, any preset skipped. What a preset holds and leaves out: [Presets](presets.md).

## `any2orca profiles [options]`

Lists the profiles `convert --profile <id>` accepts, sorted by id, for the newest Snapmaker Orca release or the one given, and names the other releases any2orca has.

| Flag | Meaning |
|---|---|
| `--nozzle <mm>` | Only list profiles for this nozzle diameter, e.g. `0.4`. |
| `--snapmaker-orca-version <x.y.z>` | List that release's profiles instead of the newest's. |
| `--profiles-dir <dir>` | Use a profile catalog folder instead of the bundled one. |

Each row shows the profile's id, display name, nozzle diameter and quality (Standard or High Quality). `(manual-select only)` marks a profile that shares its layer height with another at the same nozzle size, so `convert`'s automatic matching never picks it; it's still a valid `--profile` value. `(high-flow speeds)` marks a profile with its own tuning for `--high-flow`.

## `any2orca nozzle`

```
any2orca nozzle
any2orca nozzle <size> | match
any2orca nozzle clear
```

Says which nozzle size your U1 has, so you don't pass `--nozzle` on every `convert`. The U1's stock nozzles are 0.4 mm, so that's the default.

- **No argument, or `show`:** the saved size, or the default.
- **`<size>`:** save `0.2`, `0.4`, `0.6` or `0.8` (mm). Every `convert` without `--nozzle` is then for that size.
- **`match`:** convert each file for the size its creator used.
- **`clear`:** forget the saved size.

The choice is kept in the [config file](#config-file). Snapmaker Orca takes one nozzle size for all four toolheads; when a release allows a different size per toolhead, its profile catalog will say so, and per-toolhead sizes can follow.

## `any2orca telemetry`

```
any2orca telemetry show
any2orca telemetry on | off
any2orca telemetry clear
any2orca telemetry update-check on | off
```

- **`show`** prints everything this tool can contact and why: whether usage stats are on, the collector address if any, every field the stats event carries (read straight from its schema, so this can't drift from what's actually sent), what's never sent, whether the update check is on, and the log of every stats event actually sent from this machine.
- **`on` / `off`** sets your stats choice. Off by default everywhere. Turning it on doesn't send anything by itself unless a collector is configured (`ANY2ORCA_STATS_ENDPOINT`, or `--stats-endpoint` on a given run); `show` says so explicitly when that's the case.
- **`clear`** deletes the local log of sent events. Doesn't change whether stats are on.
- **`update-check on | off`** turns the once-a-day npm version check on or off. On by default.

### Environment variables

| Variable | Effect |
|---|---|
| `ANY2ORCA_TELEMETRY=1` / `0` | Force stats on or off for this run, overriding the saved choice. `0` always wins over everything, including an explicit `on`. |
| `DO_NOT_TRACK=1` | Always turns stats off, same as `ANY2ORCA_TELEMETRY=0`. |
| `ANY2ORCA_STATS_ENDPOINT=<https url>` | Where opted-in stats are sent. Unset means nothing is ever sent, regardless of the on/off choice. |
| `NO_UPDATE_NOTIFIER=1` | Turns the update check off for this run. Same as `--no-update-notifier` or `telemetry update-check off`. |
| `ANY2ORCA_CONFIG_DIR=<dir>` | Where the config file, and the sent-stats log, are stored. Defaults to `%APPDATA%\any2orca` on Windows, otherwise `$XDG_CONFIG_HOME/any2orca` or `~/.config/any2orca`. |
| `CI` (set to anything) | Turns the update check off. The npm-registry request is never made in CI. |

### The first-run prompt

The first time `convert` runs interactively (a real terminal, not `--dry-run`, not already configured by an environment variable or a prior choice) with somewhere for stats to go, it asks once: *"Help improve any2orca by sharing anonymous usage stats? [y/N]"*. Default is no. Skipped entirely in a non-interactive shell, in CI, or if there's no `ANY2ORCA_STATS_ENDPOINT` configured yet.

### Config file

`config.json` in the config directory above:

```json
{
  "stats": { "choice": "on", "decidedOn": "2026-10-15" },
  "updateCheck": { "enabled": true, "lastCheckedAt": 1760000000000, "latest": "0.1.0", "outputAffecting": "..." },
  "nozzle": "0.6"
}
```

`nozzle` is the size saved with [`any2orca nozzle`](#any2orca-nozzle), or `"match"`; absent means 0.4.

Written atomically (temp file, then renamed into place), so an interrupted write can't corrupt it. A missing or unreadable file is treated as "no choice made yet," not an error.

## See also

- [`packages/core/README.md`](../packages/core/README.md): the library and Web Worker API, and the full "what leaves your machine" table.
- [Integration guide](integration-guide.md): using the library in a pipeline instead of the CLI.
- [Output stamp](output-stamp.md): the `Metadata/any2orca.json` every converted file gets, with the version and profile used.
