---
"any2orca": minor
---

Fixes: **A note says when adding a pause would delete another one.** Snapmaker Orca's layer slider shows one mark per layer. When a pause and a color change share a layer, it hides the later one in the file, and any edit on the slider deletes it, without a message. When a plate needs a pause added, any2orca no longer relies on a hidden one, and the note says to add every pause it lists. For a hidden color change, it says how to put the change back. When there aren't enough free layers, it says not to add pauses to the plate. `any2orca inspect` lists every hidden mark, and `plateFilaments` has them as `hiddenMarks`. No converted file changes.
