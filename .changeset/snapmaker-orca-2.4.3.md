---
"any2orca": minor
---

Output-affecting: **Files are now made for Snapmaker Orca 2.4.3 by default.** Each one says `Snapmaker_Orca-2.4.3`. Only that version changes: Snapmaker's U1 settings, print profiles and filament presets are the same as in 2.4.2. Snapmaker Orca 2.4.3 still has the filament 17 problem, so the note about it applies to it too. Every file converts differently; to keep converting for 2.4.2, pass `--snapmaker-orca-version 2.4.2` (or `snapmakerOrcaVersion: "2.4.2"`), or pick it in the web app.
