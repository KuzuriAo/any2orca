---
"any2orca": minor
---

Output-affecting: Print speeds a creator changed are kept from every current Bambu printer. Bambu Studio stores a speed once per nozzle type, and any2orca only read the X1C's two (standard and high flow). A project from an H3C, P3C, H2C, X2D, H2D, H2S or P2S can have three to seven, so a changed wall, infill, bridge, support, first layer or overhang speed went back to Snapmaker's stock value, with a note. Each value is now found by its nozzle type's name. Four related fixes: a speed set for a height range no longer makes Snapmaker Orca 2.4.0 refuse the file, a speed set for one object only on a printer's second nozzle is kept, accelerations and travel speed are read from the right nozzle type when the first filament has fewer values than the others, and so are an X2D project's filament settings when its filaments have different numbers of values.
