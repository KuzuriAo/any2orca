---
"any2orca": patch
---

Fixes: **Color changes at a layer are read on the layers Snapmaker Orca prints them on.** On a plate that changes filament at set layers, a filament now ends on the layer before the next one starts. It used to count one layer more, so a plate could look like it needs one more filament at the same height than it does, and its note could say that it can't print when it can. A color that comes back later on the plate, a first color replaced on layer 1, several changes on one layer (the last one counts) and a change saved at a height between two layers (it takes effect on the upper one) are now read the way Snapmaker Orca prints them too. Where the plate's layers can be worked out from the file, how many filaments it needs at the same height is counted in those layers, also when they aren't all the same height. This changes the notes, `any2orca inspect` and `plateFilaments`. No converted file changes.
