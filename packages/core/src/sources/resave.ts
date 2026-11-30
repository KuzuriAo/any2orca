// SPDX-License-Identifier: MIT
/**
 * A project saved again in a second slicer that left the creator's print settings unmarked.
 *
 * OrcaSlicer opening a Bambu Studio project can make presets of the project's own settings, named after the file it
 * loaded ("0.20mm Standard @BBL X1C(model.3mf)"), and then marks only what changes after that: the file's
 * `different_settings_to_system` no longer says which print settings the creator changed (seen in OrcaSlicer 2.5.3 on
 * an everyday setup; 2.5.3 and 2.3.2 with fresh settings kept the marks). Its saves carry its version tag in
 * `3D/3dmodel.model`. Both traces are needed: Bambu Studio also names an edited preset after the file and keeps its
 * marks, and the slicers built on OrcaSlicer write the tag in their own projects, with their presets' plain names.
 */

/** OrcaSlicer's version tag, e.g. `<metadata name="OrcaSlicer">2.5.3</metadata>`. */
const ORCASLICER_TAG = /<metadata name="OrcaSlicer">\s*[0-9A-Za-z.+-]{1,32}\s*<\/metadata>/;
/** A preset named after the project file it was made from: "...(model.3mf)". */
const NAMED_AFTER_FILE = /\([^()]{1,255}\.3mf\)$/i;
/** The metadata comes first in the model file; a model's meshes can follow for megabytes. */
const HEADER_BYTES = 64 * 1024;

/** Whether the project shows both traces of a second slicer's save that left its print settings unmarked. */
export function printSettingsUnmarked(projectSettings: Readonly<Record<string, unknown>>, topModelText: string): boolean {
  const print = projectSettings.print_settings_id;
  return typeof print === "string" && NAMED_AFTER_FILE.test(print.trim()) && ORCASLICER_TAG.test(topModelText.slice(0, HEADER_BYTES));
}
