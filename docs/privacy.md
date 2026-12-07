# Privacy: what leaves your device, and how to check

The promise: **your 3MF file is never uploaded to any2orca or to anyone else.** It is converted in your browser, in your terminal (the CLI) or inside your own code (the library). This page says exactly what each part does on the network, and gives you ways to check it yourself, because a privacy promise is only worth something if you don't have to take it on trust.

## What each part does on the network

| | What it requests | Your file |
|---|---|---|
| **Library** (`any2orca`) | Nothing, ever. Profile data comes from a source you give it. | Stays in your process. |
| **CLI** (`any2orca`) | A once-a-day check of the npm registry for a newer version (sends the package name; interactive terminals only, never in CI). Anonymous usage stats only if you turn them on, and only to a collector address you set. See [the CLI reference](cli.md). | Never sent. |
| **Web app** | Its own static files: the page, scripts, fonts and the profile catalog (`index.json`, plus the one profile file your conversion uses), all from the same site. On any2orca.com only, also Cloudflare Web Analytics (below). | Never leaves the page. |
| **Hand-offs** (a `?manifest=` link or a `postMessage` from another site) | A manifest link fetches the files it names, from that host, only after you confirm, and without cookies. A `postMessage` hand-off moves bytes between two tabs in your browser. | Goes from the site that has it to your browser, never through any2orca. |

## The hosted site's page counts

any2orca.com uses [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/) to count page views and see where visitors come from. It sets no cookies and never sees your file. Cloudflare adds it to the hosted site; it isn't part of this repository, so a copy you build or host yourself includes no analytics. If you want page counts on your own copy, adding them is up to you.

Like any web host, the hosted site also sees ordinary request metadata for the pages and files it serves (IP address, browser, which file was requested), and I count requests for the profile files to estimate how often the converter is used. Links I post elsewhere point to an address like `any2orca.com/from-forum`, which sends you straight to the home page; I count requests for those addresses to see which places send visitors. None of that includes your file, because your file never makes a request.

## Check it yourself in a minute

In Chrome, Edge or Firefox:

1. Open the site, then open DevTools (`F12`) and go to the **Network** tab. Clear it.
2. Drop a `.3mf` file on the page and convert it.
3. Look at what was requested. You should see plain `GET` requests for the app's own files and for a profile file, all on the same site, and nothing whose **Request payload** holds your file.
4. Click any request and open **Payload** or **Request**. For a GET there is nothing to send.

On any2orca.com you'll also see Cloudflare's analytics script load from `static.cloudflareinsights.com` and send a small page-view report (a `POST` to `/cdn-cgi/rum`, a few hundred bytes). Open its payload: it holds page timings, the page address and the page you came from, never your file, which is megabytes. A copy you build yourself shows neither.

## Check the command line with networking off

Want to verify nothing leaves? Turn off networking and convert some files. For the command line, that is the whole test: switch off Wi-Fi or unplug the cable, then run `any2orca convert` on your projects. They convert normally, because everything the converter needs is already on your machine. A program that has to upload a file can't do it with no network.

If you'd rather not touch your connection, have the operating system deny the network to just that one command:

- **macOS:** `sandbox-exec -p '(version 1) (allow default) (deny network*)' any2orca convert project.3mf`
- **Linux:** `unshare -rn any2orca convert project.3mf`

To confirm the block works, run `curl https://example.com` the same way first. It should fail.

The web app needs the network to fetch its own files and the profile for your printer, so for that, use the DevTools check above.

## A check that runs on every change

The repository's browser tests include [`apps/web/e2e/privacy.spec.ts`](../apps/web/e2e/privacy.spec.ts). It opens the app, converts a file, and fails if any request, for the whole session, goes to another origin, or if any request has a body while opening or converting. It runs in CI for both skins, so a change that starts sending data fails before it can ship. A second test converts a file under a strict security policy and fails on any violation, once under the self-hosting policy and once under any2orca.com's own. It tests the code in this repository, so it doesn't see the analytics Cloudflare adds to the hosted site. Run it yourself:

```sh
npm ci
npm run test:e2e -w @any2orca/web
```

## What the hosted site's security policy does

any2orca.com sends a Content Security Policy with every page. It's kept in [`hosting/any2orca.com/_headers`](../hosting/any2orca.com/_headers), and a test checks it on every change. It tells the browser:

- **Run scripts only from any2orca.com,** plus Cloudflare's analytics script (above). Scripts from anywhere else, and scripts written into the page, don't run.
- **Don't show the page inside another site, run plugins, or submit forms anywhere.**
- **Fetch from any https site.** Hand-offs need this: a partner's `?manifest=` link can point to files on any https host.

So the policy on its own doesn't stop a script on the page from sending your file to another site, and no policy can stop a page from leaving with data in the address it goes to. What keeps your file on your device is the app's own code: it's open, and the check above fails if any request leaves the site while you convert. A copy you host yourself, without hand-offs, can allow fetches from its own site only; see [Run the web app](run-the-web-app.md#a-strict-content-security-policy).

## Read the code

Network access is rare enough to list. Search for `fetch`:

```sh
grep -rn "fetch" apps/web/src packages/core/src --include='*.ts' --include='*.svelte' | grep -v test
```

It prints a few dozen lines, because the same few requests are named in many places (`fetchProfiles`, `fetchProfileCatalog`, comments). Every real request is one of these:

- **The profile source** (`fetchProfileSource` and `doFetch` in `packages/core/src/profiles.ts`), the only place the library itself can make a request, and only when you choose that source and give it a URL.
- **The manifest fetch** in `apps/web/src/lib/handoff.ts`, which runs only after the visitor confirms, and uses `credentials: "omit"`.
- **The CLI's two requests**, the update check (`cli/updateCheck.ts`) and the opt-in stats (`cli/stats.ts`), covered in [the CLI reference](cli.md).
- **The web app's own profile catalog requests** (`apps/web/src/lib/api.ts` and the components that load the catalog): same-site requests for `profiles/index.json` and one profile file, the data a conversion runs on.
- **The Integrate panel's demo file** in `apps/web`, a request for a bundled sample on the same site.

## Self-hosting

The web app is a static site. Build it (`npm run build -w @any2orca/web`) and serve `apps/web/dist` from your own domain, with your own profile copy, and nothing in the path involves anyone else's server.

## What a converted file contains

Besides your project, every converted file gets one small entry, `Metadata/any2orca.json`: the any2orca version, the profile catalog version, the profile used, and the options chosen. It is there so a file can be recognized later (which version made it, so you know whether a later fix affects it) and so bug reports are exact. It holds no file names, paths, times or identifiers, and it never leaves the file. You can leave it out: untick the option in the web app, use `--no-stamp` on the command line, or pass `stamp: false` in the library. The full explanation is in [the output stamp page](output-stamp.md).

## The problem report

The web app's **Copy report** (on the result and on an error), `any2orca convert --report` and the library's `problemReport()` make a text summary for a bug report. It is built on your machine and goes nowhere by itself: the web app puts it on your clipboard when you click, the command line prints it, and you decide whether to paste it anywhere.

It says: the any2orca and profile data versions; the app, and the browser and system (name and major version only) or the Node version; the source project's slicer version, printer and process preset; how many plates, objects and filaments it has, its unpacked size, nozzle size and layer height; each filament's material, color and preset name; which filaments each plate uses; the options; the profile it was converted with, or the error's code and the step it stopped at; and the conversion's notes.

It never holds the file's name, the names of objects or plates, a path, or an error's message. Preset names are cut at the "(name.3mf)" that Bambu Studio adds to an edited preset, and left out when a file name or a path is still in them. A note's text is included only when it is one of a fixed list of wordings made of numbers, plate and filament numbers, Snapmaker Orca's own setting names and the conversion's preset names; any other note is listed by its topic alone. A test puts marker text in the names and values a project carries (objects, plates, presets, the printer, filament materials and colors, a setting's name and value), converts it, and checks that no marker reaches the report.

Read it before you paste it; it is short.

## What this does not cover

- A copy of the site that someone else modified can behave differently. Use the official site, or build from source and compare.
- Your own browser extensions can see what you do on any page.
- Files you hand to another site's "Convert to Snapmaker U1" button are that site's responsibility until the hand-off happens. See [the integration guide](integration-guide.md).
