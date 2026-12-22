<img width="1280" height="720" alt="any2orca: Bambu Studio &amp; PrusaSlicer to Snapmaker U1. Also OrcaSlicer, Creality Print, Anycubic Slicer Next, ElegooSlicer, Flash Studio and QIDI Studio projects. No uploads. No account. Just convert." src="docs/assets/readme-cover.png" />


Convert Bambu Studio, OrcaSlicer, Creality Print, Anycubic Slicer Next, ElegooSlicer, Flash Studio, QIDI Studio and PrusaSlicer `.3mf` projects for the Snapmaker U1 (Snapmaker Orca), **entirely on your own machine.** Projects downloaded from MakerWorld, Creality Cloud, Makeronline, Nexprint and QIDI Maker convert too. Your file is never uploaded: the conversion runs in your browser, your terminal or your own code.

[![CI](https://github.com/KuzuriAo/any2orca/actions/workflows/ci.yml/badge.svg)](https://github.com/KuzuriAo/any2orca/actions/workflows/ci.yml)

## Supported slicers

| Slicer | Printers (examples) | Tested with |
|---|---|---|
| **Bambu Studio** | X1C, P1S, P2S, H2C, H2D, A1 and A1 Mini series, and MakerWorld downloads | 2.8 |
| **OrcaSlicer** | Bambu Lab and Sovol printers, and the others it has profiles for | 2.5 |
| **Creality Print** | K1, K2 Plus, Ender series, and Creality Cloud downloads | 7.3 |
| **Anycubic Slicer Next** | Kobra series, and Makeronline downloads | 2.0 |
| **ElegooSlicer** | Centauri Carbon 2, and Nexprint downloads | 1.5 |
| **Flash Studio** | Creator 5 Pro | 1.7 |
| **QIDI Studio** | Q1 Pro, Plus4, X series, and QIDI Maker downloads | 2.7 |
| **PrusaSlicer** | Original Prusa XL, MK4, CORE One | 2.2 to 2.9, see [PrusaSlicer projects](docs/prusaslicer.md) |

Every filament, its color and its order are kept, whatever the slicer.

A project opened in another slicer and saved again can lose the marks that say which print settings its creator changed. OrcaSlicer can do this to a Bambu Studio project, depending on how it's set up. any2orca recognizes such a file by what that save leaves in it: the conversion's notes say so, and the option to keep the file's print settings keeps them. On any other file the option changes nothing.

Projects that other slicers save in Bambu Studio's format, such as the slicers built on OrcaSlicer, are read the same way, but they aren't tested. Found one that converts, or one that doesn't? [Tell me about it](https://github.com/KuzuriAo/any2orca/issues/new?template=other_slicer.yml).

A project from a slicer built on PrusaSlicer with settings of its own, such as SuperSlicer, gets a message naming the slicer, and nothing is converted.

## Use it

| | |
|---|---|
| **In the browser** | Open [any2orca.com](https://any2orca.com), drop a `.3mf`, download the converted file. Nothing to install. |
| **Presets** | Your own print settings on other people's models: `any2orca presets add "My settings" tuned.3mf`, then `any2orca convert *.3mf --preset "My settings"`: [Presets](docs/presets.md). |
| **Compare settings** | `any2orca diff a.3mf b.3mf`, `any2orca diff model_U1.3mf --against-stock` on a converted file to see what a creator changed from Snapmaker's stock profile, or `--against-preset` to see what your preset would change: [Compare 3MF settings](docs/compare-settings.md). |
| **Look inside a project** | `any2orca inspect model.3mf` shows its printer, filaments, and each plate's objects and the filaments it uses, without converting it; `--json` for scripts, `--swap-sheet` for the steps of a print that changes filaments at pauses, `--color-list` for the colors by layer, to share with a model: [CLI reference](docs/cli.md). |
| **On the command line** | `npx any2orca convert model.3mf`, or `npm install -g any2orca`. Windows, macOS and Linux. Batches, watch folders and scripting: [CLI reference](docs/cli.md). |
| **In your own code** | `npm install any2orca any2orca-profiles`. A library for Node and browsers, plus a ready-made Web Worker: [`packages/core`](packages/core/README.md) and the [API reference](https://docs.any2orca.com). |
| **On your own server** | The web app is a folder of static files you can host anywhere, even offline: [run the web app yourself](docs/run-the-web-app.md). |
| **On your own site** | A link, a manifest, a `postMessage` hand-off or the embedded library: [integration guide](docs/integration-guide.md). |

## What a conversion does

- **Keeps your project intact.** Painted multi-color meshes are carried over byte for byte (a PrusaSlicer project's mesh is rewritten into Snapmaker Orca's layout, painting included), every filament slot stays (none are dropped or merged), and the creator's tuning is kept.
- **Fits the U1.** Objects are recentered on the U1's bed, spaced to its clearance, and matched to the right Snapmaker profile for your nozzle size (0.4 mm unless you say otherwise) and the layer height. A project made for another nozzle size, or one that mixes sizes, is converted for yours, with a note. When no profile matches your layer height exactly, the file keeps its own.
- **Handles the hotend and filament choices.** Say which of the four toolheads have the Snapmaker Liber High Flow Hotend, and optionally set each filament to a Snapmaker, Polymaker or Generic preset, with that preset's own settings, for marketplace uploads such as Snapmaker Space.
- **Tells you what it did.** Anything worth knowing, like objects moved closer together to fit, is shown with the result.
- **Says which version made it.** Each converted file carries one small note, [`Metadata/any2orca.json`](docs/output-stamp.md), with the any2orca version, profile and options. It exists so a file can be recognized if a bug is later found and fixed, and so bug reports are exact: paste it into an issue and I can see how the file was made, without your model. It holds nothing about you or your model, and you can leave it out (`--no-stamp`, or the checkbox in the web app).

## Your files stay yours

The library makes no network requests of its own; it loads profile data only from a source you give it. The CLI makes at most a daily version check, and anonymous usage stats only if you turn them on. The web app is a static site. [docs/privacy.md](docs/privacy.md) lists exactly what each part does and how to check it yourself, in a minute, in your own browser.

## What's in this repository

| | | License |
|---|---|---|
| [`packages/core`](packages/core) | `any2orca` on npm: the library, Web Worker and CLI | MIT |
| [`packages/profiles`](packages/profiles) | `any2orca-profiles` on npm: the printer profile catalog, tracking Snapmaker Orca's own presets | AGPL-3.0-or-later |
| [`apps/web`](apps/web) | The web app: a static site you can host yourself | AGPL-3.0-or-later |
| [`examples`](examples) | Working, tested examples: a batch script, a publish step, presets, a settings audit, What changed reports, reading the version note, a minimal UI, an embed, a browser extension, server configs, a stats collector | MIT |
| [`docs`](docs) | Guides and reference | |

Start with [docs/README.md](docs/README.md). Building your own front end, with or without an AI coding agent: [docs/build-your-own-ui.md](docs/build-your-own-ui.md). Looking for ideas of what to build or integrate: [docs/ideas.md](docs/ideas.md). Projects built on any2orca, and how to get yours listed: [docs/showcase.md](docs/showcase.md).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers how to build and test, and why a profile update is a good first contribution. Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems: [SECURITY.md](SECURITY.md).

## History

any2orca continues bambu2orca (a web app) and its `@kuzuri.ao/b2o` command-line tool, whose conversion ran on a server. It's the same converter, now run locally: no account, no key, no quota, and nothing you convert is sent anywhere.

Some output changed on purpose with the move. Settings the creator never changed now get Snapmaker's real stock values (the old profiles carried personal tuning), files use Snapmaker's stock machine G-code, the 0.4 nozzle is recorded as stainless steel, speeds and filament flow are capped to what the U1 handles, and each file carries a small version note. The [changelog](packages/core/CHANGELOG.md) lists every change.

## Support

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/kuzuriao/)

any2orca is free, with nothing held back for paying users. If it saves you time, you can leave a tip on [Ko-fi](https://ko-fi.com/kuzuriao/).

## License

The packages aren't all under the same license. [`LICENSE`](LICENSE) has the table, and [`NOTICE`](NOTICE) credits the third-party data. The profile data is AGPL-3.0-or-later because it is derived from Snapmaker's AGPL presets.

any2orca is an independent project. It is not affiliated with, endorsed by, or sponsored by Snapmaker, Bambu Lab, Creality, Anycubic, ELEGOO, Flashforge, QIDI, Prusa Research, OrcaSlicer or any other brand or vendor of printers, slicers or filament; their names are used only to say what any2orca works with.
