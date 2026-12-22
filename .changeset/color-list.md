---
"any2orca": minor
---

Features: **The colors a print uses by layer, to share with the model.** `any2orca inspect model.3mf --color-list` lists each color with the layer it starts on and the height that layer ends at, and the project's pauses, ready to paste into a post or a description. It reads the file's own layers, so the numbers are right above a base of thicker layers, where a list made earlier is off. With `--json` the same list comes as data (`colorLists`). For your own code, `colorList()` gives the steps and `colorListText()` the text. No converted file changes.
