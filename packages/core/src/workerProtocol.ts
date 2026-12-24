// SPDX-License-Identifier: MIT
/** Messages between `any2orca/worker` and the worker script. Internal; may change in any release. */
import type { DiffOptions } from "./diff/diffSettings.js";
import type { Any2orcaErrorCode } from "./errors.js";
import type { ConvertStage } from "./project.js";
import type { Preset } from "./presets/preset.js";

/** The Snapmaker Orca release a request is for (default: the newest the catalog holds). */
export type WorkerReleaseOption = { snapmakerOrcaVersion?: string };

/**
 * The options of a conversion in the worker. They mean the same as in `ConvertOptions`, and the profiles come from the
 * worker's `profilesUrl`.
 */
export type WorkerConvertOptions = {
  /** The Snapmaker Orca release to convert for (default: the newest the catalog holds). */
  snapmakerOrcaVersion?: string;
  /** The nozzle size the user's U1 has ("0.2" to "0.8"), or "match" for the creator's; default "0.4". */
  nozzle?: string;
  profileId?: string;
  highFlowHotends?: boolean | readonly boolean[];
  hardenedNozzles?: boolean;
  filamentComplianceMode?: "generic" | "snapmaker" | "polymaker";
  /** "file": also take the creator's print settings the file doesn't mark as changed; default "changed" (see `ConvertOptions.printSettings`). */
  printSettings?: "changed" | "file";
  /**
   * One layer height for the whole project, in mm: one of the heights the U1's profiles for the nozzle have
   * (`listProfiles({ nozzleDiameter })`, each profile's `layerHeight`). It replaces the creator's variable layer
   * heights and the layer heights set for ranges of an object's height or on objects. Not with `profileId` or `preset`.
   */
  layerHeight?: number;
  stamp?: boolean;
  /** Also put every settings difference in `report.whatChanged.diff`. */
  explain?: boolean;
  /** For values above stock: settings to keep at the creator's value, and to set to stock (checked in the worker). */
  aboveStock?: { keep?: readonly string[]; stock?: readonly string[] };
  /** Convert onto the preset's base profile with its print settings (checked in the worker). Not with `profileId`. */
  preset?: Preset;
};

/** One side of a settings diff in the worker: an open project, a stock profile by id, or a preset. */
export type WorkerDiffSide = { handle: number; label: string } | { stock: string } | { preset: Preset };

export type WorkerRequest =
  | { id: number; op: "configure"; profilesUrl: string }
  | { id: number; op: "listProfiles"; filter?: { nozzleDiameter?: string } & WorkerReleaseOption }
  | { id: number; op: "open"; bytes: ArrayBuffer | Uint8Array }
  | { id: number; op: "matchProfile"; handle: number; release?: WorkerReleaseOption; nozzle?: string }
  | { id: number; op: "convert"; handle: number; options: WorkerConvertOptions }
  | { id: number; op: "close"; handle: number }
  | { id: number; op: "unwrapBundle"; bytes: ArrayBuffer | Uint8Array }
  | { id: number; op: "diff"; a: WorkerDiffSide; b: WorkerDiffSide; options: DiffOptions; release?: WorkerReleaseOption }
  | { id: number; op: "extractPreset"; handle: number; release?: WorkerReleaseOption }
  | { id: number; op: "resolvePreset"; preset: Preset; release?: WorkerReleaseOption };

export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { code: Any2orcaErrorCode; message: string } }
  | { id: number; progress: ConvertStage };
