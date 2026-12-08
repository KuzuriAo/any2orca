---
"any2orca": minor
---

Output-affecting: **Objects that touch or overlap on the plate keep their places against each other.** Linked print-in-place parts (a chain, a coil, a hinge) and assemblies printed in one go used to be spread apart with the rest of the plate, which pushed them into each other, and Snapmaker Orca refused to slice the file ("Conflicts of G-code paths have been found"). Now each such set of objects moves as one piece; only the gaps between separate parts change, as before. The same holds when a plate from a larger bed is pulled together to fit the U1.
