// SPDX-License-Identifier: MIT
/**
 * What a result says about the filaments each plate uses: a plate that needs more filaments at the same height than
 * the printer has toolheads, a plate that uses more than that but never at once, and, for a project with more
 * filaments than toolheads, which ones each plate uses (what to load for it).
 */
import type { HiddenMark, PlateFilaments, PlatePause } from "../archive/plateFilaments.js";
import type { FilamentSwap, SwapPlan } from "../swapPlan.js";

/** "filament 4", "filaments 1 and 3", "filaments 1, 3, 5 and 6". */
export function filamentList(slots: readonly number[]): string {
  if (slots.length === 1) return `filament ${slots[0]}`;
  return `filaments ${slots.slice(0, -1).join(", ")} and ${slots[slots.length - 1]}`;
}

export interface PlateNote {
  /** The plate's filament slots. */
  slots: number[];
  text: string;
  /** Worth a warning (the plate can't print as it is, or needs filament changes); false for a plain "what it uses" line. */
  warning: boolean;
}

/**
 * The notes for a project's plates, the ones that can't print as they are first, then the ones that need filament
 * changes, then the plain lines, each group in plate order.
 *
 * @param filamentCount how many filaments the source project has
 * @param toolheads how many the printer prints with at a time
 * @param plans each plate's {@link SwapPlan}, by plate: a plate with one says which filaments share a toolhead
 */
export function plateFilamentNotes(plates: readonly PlateFilaments[], filamentCount: number, toolheads: number, plans: ReadonlyMap<number, SwapPlan> = new Map()): PlateNote[] {
  const tooMany: PlateNote[] = [];
  const withChanges: PlateNote[] = [];
  const plain: PlateNote[] = [];
  for (const { plate, filaments, mostAtOnce, mostAtOnceInOneObject, byObject, hiddenMarks } of plates) {
    if (filaments.length === 0) continue;
    const slots = filaments.map((f) => f.slot);
    if (mostAtOnce > toolheads) {
      // Moving objects only helps when each one fits by itself: not one object, or copies of one.
      const move = mostAtOnceInOneObject !== undefined && mostAtOnceInOneObject <= toolheads;
      tooMany.push({
        slots,
        warning: true,
        text: `Plate ${plate} needs ${mostAtOnce} filaments at the same height (it uses ${filamentList(slots)}), and the U1 prints with ${toolheads} at a time, so it can't print as it is. In Snapmaker Orca, ${move ? "move some of its objects to another plate or use" : "use"} fewer filaments on it.`,
      });
    } else if (slots.length > toolheads && plans.has(plate)) {
      withChanges.push({ slots, warning: true, text: swapPlanText(plans.get(plate)!, slots.length, mostAtOnce, filaments.some((f) => f.uses.includes("layer-change")), hiddenMarks) });
    } else if (slots.length > toolheads && byObject) {
      // The slicer applies no pauses to a plate printed object by object, so the pauses it needs can't be set up there.
      withChanges.push({
        slots,
        warning: true,
        text: `Plate ${plate} uses ${slots.length} filaments (${filamentList(slots)}), no more than ${mostAtOnce} at the same height. The U1 prints with ${toolheads} at a time, so this plate needs filament changes at pauses. It prints object by object, and Snapmaker Orca sets no pauses then: to use them, set the print sequence to by layer in Snapmaker Orca.`,
      });
    } else if (slots.length > toolheads) {
      withChanges.push({
        slots,
        warning: true,
        text: `Plate ${plate} uses ${slots.length} filaments (${filamentList(slots)}), no more than ${mostAtOnce} at the same height. The U1 prints with ${toolheads} at a time, so this plate needs filament changes at pauses, which you set up in Snapmaker Orca.`,
      });
    } else if (lostText(hiddenMarks ?? [])) {
      withChanges.push({ slots, warning: true, text: `Plate ${plate} uses ${filamentList(slots)}. ${unseenText(hiddenMarks!).join("")}` });
    } else if (filamentCount > toolheads) {
      plain.push({ slots, warning: false, text: `Plate ${plate} uses ${filamentList(slots)}.` });
    }
  }
  return [...tooMany, ...withChanges, ...plain];
}

/** "plate 3", "plates 3 and 4", "plates 1, 3 and 4". */
function plateList(plates: readonly number[]): string {
  if (plates.length === 1) return `plate ${plates[0]}`;
  return `plates ${plates.slice(0, -1).join(", ")} and ${plates[plates.length - 1]}`;
}


/**
 * The note for a release that can leave a high-numbered filament out of some layers
 * (`ProfileCatalog.sharedLayerFilamentLimit`): null unless some plate uses a filament above the limit together
 * with the filament that many numbers below it (17 with 1, 18 with 2, for a limit of 16). That pair is what test
 * slices lost layers on; a filament above the limit with other filaments on its plate, or alone, printed whole.
 *
 * @param slicer the release, as shown to the user: "Snapmaker Orca 2.4.1"
 */
export function sharedLayerFilamentNote(plates: readonly PlateFilaments[], limit: number | null, slicer: string): PlateNote | null {
  if (limit === null) return null;
  const affectedPlates: number[] = [];
  const affectedSlots = new Set<number>();
  const partnerSlots = new Set<number>();
  for (const { plate, filaments } of plates) {
    // Each filament above the limit whose partner, the filament `limit` numbers below it, is on the plate too.
    const onPlate = new Set(filaments.map((f) => f.slot));
    const above = [...onPlate].filter((slot) => slot > limit && onPlate.has(slot - limit));
    if (above.length === 0) continue;
    affectedPlates.push(plate);
    for (const slot of above) {
      affectedSlots.add(slot);
      partnerSlots.add(slot - limit);
    }
  }
  if (affectedPlates.length === 0) return null;
  const slots = [...affectedSlots].sort((a, b) => a - b);
  const partners = [...partnerSlots].sort((a, b) => a - b);
  const one = slots.length === 1;
  // What to do first, then what can happen, then how to see it and how to avoid it. A filament from 1 to the limit
  // is never the one left out, so moving the higher-numbered filament there is safe whatever else the plate uses.
  return {
    // Every filament the sentence names: the ones that can go missing and the ones they must not share a plate with.
    slots: [...new Set([...partners, ...slots])].sort((a, b) => a - b),
    warning: true,
    text:
      `Check ${plateList(affectedPlates)} before printing. ${slicer} can skip ${filamentList(slots)} on some layers when ` +
      `${filamentList(partners)} ${partners.length === 1 ? "is" : "are"} on the same plate, and it gives no warning. ` +
      `Look through the sliced preview for missing color. To avoid the problem, print ${one ? "the two" : "each pair"} on separate plates, ` +
      `or give ${filamentList(slots)} ${one ? "a number" : "numbers"} from 1 to ${limit} in Snapmaker Orca.`,
  };
}

/** "1, 2, 4 and 5". */
function numberList(numbers: readonly number[]): string {
  if (numbers.length === 1) return `${numbers[0]}`;
  return `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

/** Height as the layer slider shows it, two decimals, trailing zeros dropped: "12.66 mm", "13 mm". */
function mm(height: number): string {
  return `${Number(height.toFixed(2))} mm`;
}

/** Where a pause is: "layer 138", or its height where the plate's layers aren't known. */
function pauseAt(p: PlatePause): string {
  return p.layer !== undefined ? `layer ${p.layer}` : mm(p.height);
}

/** "a pause at layer 138", "pauses at layers 40 and 138", "pauses at 5 mm and 13 mm". */
function pausesAt(pauses: readonly PlatePause[]): string {
  const shown = pauses.slice(0, 8);
  const more = pauses.length > shown.length ? ` and ${pauses.length - shown.length} more` : "";
  if (shown.length === 1) return `a pause at ${pauseAt(shown[0]!)}`;
  if (shown.every((p) => p.layer !== undefined)) return `pauses at layers ${numberList(shown.map((p) => p.layer!))}${more}`;
  return `pauses at ${shown.map(pauseAt).join(", ").replace(/, ([^,]*)$/, " and $1")}${more}`;
}

/** Where to add a change's pause: "on layer 155", or "on a layer between 12.66 mm and 14.65 mm". */
function changePlace(swap: FilamentSwap, byChange: boolean): string {
  if (swap.suggestedLayer) return `on layer ${swap.suggestedLayer}`;
  return `on a layer between ${mm(swap.after)} and ${mm(swap.before)}${byChange ? " that has no color change" : ""}`;
}

/** What to do at a pause: "replace filament 3 with 5", "replace filament 3 with 5 and filament 4 with 6". */
function replace(swaps: readonly FilamentSwap[]): string {
  const pairs = swaps.map((s) => `filament ${s.outgoing} with ${s.incoming}`);
  return `replace ${pairs.length === 1 ? pairs[0]! : `${pairs.slice(0, -1).join(", ")} and ${pairs[pairs.length - 1]}`}`;
}

/** What adding a pause deletes: "the pauses at layers 6 and 18 and the change to filament 5 at layer 12". */
function lostText(marks: readonly HiddenMark[]): string {
  const pauses = hiddenPauses(marks);
  const lost = marks.flatMap(({ layer, hidden }) => (hidden.kind === "color-change" ? [`the change to filament ${hidden.filament} at layer ${layer}`] : []));
  if (pauses.length > 0) lost.unshift(`the ${pauses.length === 1 ? "pause at layer" : "pauses at layers"} ${numberList(pauses)}`);
  return lost.length < 2 ? lost.join("") : `${lost.slice(0, -1).join(", ")} and ${lost[lost.length - 1]}`;
}

/** For a plate that needs no new pause: any edit on the slider deletes what it doesn't show. Nothing when it shows all. */
function unseenText(marks: readonly HiddenMark[]): string[] {
  const lost = lostText(marks);
  if (!lost) return [];
  // "the pause at layer 7" is one mark; a list of layers or of marks is several.
  const [are, them] = marks.filter((m) => m.hidden.kind !== "custom").length === 1 ? ["is", "it"] : ["are", "them"];
  return [`Don't add, change or delete anything on Snapmaker Orca's layer slider: it doesn't show ${lost}, which ${are} still in the project, and any change there deletes ${them}.`];
}

/** The layers with a pause the slider doesn't show. */
function hiddenPauses(marks: readonly HiddenMark[]): number[] {
  return marks.filter((m) => m.hidden.kind === "pause").map((m) => m.layer);
}

/** After the pauses to add: what adding them deletes, because the slider doesn't show it, and what to do about it. */
function hiddenText(marks: readonly HiddenMark[], several: boolean): string[] {
  const out: string[] = [];
  const pauses = hiddenPauses(marks);
  const [which, those, them] = pauses.length === 1 ? ["a pause at layer", "that one", "it"] : ["pauses at layers", "those", "them"];
  if (pauses.length > 0) out.push(`Add ${several ? "all of these" : "it"} even though the project already has ${which} ${numberList(pauses)}: the layer slider doesn't show ${those}, and adding a pause deletes ${them}.`);
  for (const { layer, shown, hidden } of marks) {
    if (hidden.kind !== "color-change") continue;
    // A layer holds one mark, so a pause or custom G-code there has to go first; a color change can be switched.
    const steps =
      shown.kind === "color-change"
        ? `on layer ${layer}, choose Change Filament, to filament ${hidden.filament}`
        : `delete the ${shown.kind === "pause" ? "pause" : "custom G-code"} on layer ${layer} and choose Change Filament there, to filament ${hidden.filament}`;
    out.push(`Then ${steps}: the project has that color change, but the layer slider doesn't show it, and adding a pause deletes it.`);
  }
  return out;
}

/** What to set by hand when sending: the filaments that aren't loaded at the start, each with the toolhead it goes on. */
function sendText(plan: SwapPlan): string {
  const heads = plan.shared.map((h) => ({ first: h.filaments[0]!, later: [...new Set(h.filaments.slice(1))].filter((slot) => slot !== h.filaments[0]) }));
  const later = heads.flatMap((h) => h.later).sort((a, b) => a - b);
  if (later.length === 1) return `When you send the print, filament ${later[0]} isn't loaded yet, so it can't be matched by its color: put it on the same toolhead as filament ${heads.find((h) => h.later.length > 0)!.first} yourself.`;
  return `When you send the print, ${filamentList(later)} aren't loaded yet, so they can't be matched by their color: put ${heads.map((h) => `${numberList(h.later)} on the same toolhead as filament ${h.first}`).join(", and ")}, yourself.`;
}

/** Whether a plan takes a filament out and puts it back later. */
function returns(plan: SwapPlan): boolean {
  return plan.shared.some((h) => new Set(h.filaments).size < h.filaments.length);
}

/**
 * The note for a plate where a filament is taken out and comes back, or whose saved pauses already work: what to do, in
 * the order it is done. Where each filament prints, as the other note has it, says little when one prints twice.
 */
function stepsText(plan: SwapPlan, filamentCount: number, mostAtOnce: number, hiddenMarks: readonly HiddenMark[]): string {
  const parts = [`Plate ${plan.plate} uses ${filamentCount} filaments but no more than ${mostAtOnce} at the same height, ${plan.savedPauses ? "and the project's pauses already work as saved" : "so some of them take turns on a toolhead"}.`];
  const changes = plan.shared.flatMap((h) =>
    h.swaps.map((swap, i) => {
      // The layers it can stop on: the project's pauses there, or the one to add.
      const layers = swap.pauses.length > 0 ? swap.pauses.map((p) => p.layer!) : [swap.suggestedLayer!];
      const back = h.filaments.indexOf(swap.incoming) <= i;
      return { layers, last: layers[layers.length - 1]!, does: `take out filament ${swap.outgoing} and ${back ? `put filament ${swap.incoming} back` : `load filament ${swap.incoming}`}` };
    }),
  );
  // Several changes at one pause where they allow it: by the last pause each can use, reusing the one chosen before.
  const stops: Array<{ layer: number; does: string[] }> = [];
  for (const change of changes.sort((a, b) => a.last - b.last)) {
    const stop = stops[stops.length - 1];
    if (stop && change.layers.includes(stop.layer)) stop.does.push(change.does);
    else stops.push({ layer: change.last, does: [change.does] });
  }
  const add = [...new Set(plan.shared.flatMap((h) => h.swaps.flatMap((s) => (s.pauses.length > 0 ? [] : [s.suggestedLayer!]))))].sort((a, b) => a - b);
  if (add.length > 0) parts.push(`In Snapmaker Orca, add ${add.length === 1 ? "a pause on layer" : "pauses on layers"} ${numberList(add)}.`, ...hiddenText(hiddenMarks, add.length > 1));
  parts.push(`Load ${filamentList(plan.load)} to start.`);
  for (const { layer, does } of stops) parts.push(`At the pause on layer ${layer}, ${does.join("; ")}.`);
  parts.push("Load each one on the toolhead you just emptied.");
  if (!plan.savedPauses && plan.otherPauses.length > 0) parts.push(`The project also has ${pausesAt(plan.otherPauses)}.`);
  if (add.length === 0) parts.push(...unseenText(hiddenMarks));
  parts.push("These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print: between one pause and the next, only the filaments loaded then should print.");
  parts.push(sendText(plan));
  return parts.join(" ");
}

/** The changes that one stop serves, together, in the order given. */
function byStop(swaps: readonly FilamentSwap[], stop: (swap: FilamentSwap) => string): FilamentSwap[][] {
  const groups = new Map<string, FilamentSwap[]>();
  for (const swap of swaps) groups.set(stop(swap), [...(groups.get(stop(swap)) ?? []), swap]);
  return [...groups.values()];
}

/**
 * The note for a plate that prints with a shared toolhead (a {@link SwapPlan}): which filaments share one, where each
 * prints, the pauses already in place, where the missing ones go, a check of the slice, what to load, and what to set by hand when sending
 * the print, since the printer matches filaments to toolheads by the loaded spool's color and a filament that comes
 * in at a pause isn't loaded yet.
 *
 * @param byChange whether the plate's filaments come in with color changes at a layer
 */
function swapPlanText(plan: SwapPlan, filamentCount: number, mostAtOnce: number, byChange: boolean, hiddenMarks: readonly HiddenMark[] = []): string {
  // Part of a plan is no use: with no layer for one pause, say only that, and not to add the others.
  if (plan.shared.some((h) => h.swaps.some((s) => s.suggestedLayer === null))) {
    const lost = lostText(hiddenMarks);
    const deletes = lost ? `: in Snapmaker Orca, adding one deletes ${lost}, which the layer slider doesn't show` : "";
    return `Plate ${plan.plate} uses ${filamentCount} filaments but no more than ${mostAtOnce} at the same height. any2orca found no way to print this plate on the U1: it needs more pauses than it has free layers for, since a layer can hold a color change or a pause, not both. Don't add pauses to it as it is${deletes}. To print it, use a version with fewer colors.`;
  }
  if (plan.savedPauses || returns(plan)) return stepsText(plan, filamentCount, mostAtOnce, hiddenMarks);
  const layers = plan.shared.every((h) => h.swaps.every((s) => s.pauseLayers !== undefined));
  const one = plan.shared.length === 1 && plan.shared[0]!.filaments.length === 2;
  const sharing = one ? "two of them share a toolhead, with a pause between" : "some of them share a toolhead: at a pause, you replace the one that is done with the next";
  const parts: string[] = [`Plate ${plan.plate} uses ${filamentCount} filaments but no more than ${mostAtOnce} at the same height, so ${sharing}.`];

  // Where each shared toolhead's filaments print.
  const spans = new Map<number, { first?: number; last?: number; from: number; to: number }>();
  for (const head of plan.shared) {
    for (const swap of head.swaps) {
      const out = spans.get(swap.outgoing) ?? { from: NaN, to: swap.after };
      out.to = swap.after;
      if (swap.pauseLayers) out.last = swap.pauseLayers.first - 1;
      spans.set(swap.outgoing, out);
      const next = spans.get(swap.incoming) ?? { from: swap.before, to: NaN };
      next.from = swap.before;
      if (swap.pauseLayers) next.first = swap.pauseLayers.last;
      spans.set(swap.incoming, next);
    }
  }
  const where = (slot: number, position: "first" | "middle" | "last"): string => {
    const span = spans.get(slot)!;
    const up = layers ? `layer ${span.last}` : mm(span.to);
    const from = layers ? `layer ${span.first}` : mm(span.from);
    if (position === "middle" && layers && span.first === span.last) return `filament ${slot} on ${up}`;
    return position === "first" ? `filament ${slot} prints up to ${up}` : position === "last" ? `filament ${slot} from ${from}` : `filament ${slot} from ${from} to ${up}`;
  };
  const headText = (filaments: readonly number[]) =>
    filaments.map((slot, i) => where(slot, i === 0 ? "first" : i === filaments.length - 1 ? "last" : "middle")).join(filaments.length > 2 ? ", " : " and ").replace(/, (filament \d+ from [^,]*)$/, " and $1");
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  if (one) {
    parts.push(`${capital(headText(plan.shared[0]!.filaments))}`);
  } else {
    plan.shared.forEach((head, i) => {
      parts.push(`${filamentList(head.filaments).replace(/^f/, "F")} share ${i === 0 ? "one" : "another"}: ${headText(head.filaments)}.`);
    });
  }

  // The pauses: in place, or where to add one.
  // In the order they happen, lowest first.
  const swaps = plan.shared.flatMap((h) => h.swaps).sort((a, b) => (a.pauseLayers?.first ?? a.after) - (b.pauseLayers?.first ?? b.after));
  const missing = swaps.filter((s) => s.pauses.length === 0);
  const inPlace = swaps.filter((s) => s.pauses.length > 0);
  if (one) {
    const swap = swaps[0]!;
    if (swap.pauses.length > 0) parts[parts.length - 1] += `, and the project already has ${pausesAt(swap.pauses)}, between the two.`;
    else {
      parts[parts.length - 1] += ".";
      parts.push(`In Snapmaker Orca, add a pause ${changePlace(swap, byChange)}.`, ...hiddenText(hiddenMarks, false));
    }
  } else {
    for (const same of byStop(inPlace, (s) => pausesAt(s.pauses))) parts.push(`The project already has ${pausesAt(same[0]!.pauses)}: use ${same[0]!.pauses.length === 1 ? "it" : "one of them"} to ${replace(same)}.`);
    if (missing.length > 0) {
      const stops = byStop(missing, (s) => changePlace(s, byChange)).sort((a, b) => (a[0]!.suggestedLayer ?? 0) - (b[0]!.suggestedLayer ?? 0));
      parts.push(`In Snapmaker Orca, add ${stops.map((same, i) => `${i > 0 ? "one" : same.length > 1 ? "one pause" : "a pause"} ${changePlace(same[0]!, byChange)} to ${replace(same)}`).join(", and ")}.`, ...hiddenText(hiddenMarks, stops.length > 1));
    }
  }
  if (plan.otherPauses.length > 0) parts.push(`The project also has ${pausesAt(plan.otherPauses)}.`);
  // With a pause to add, the lines above already say what that deletes and what to do.
  if (missing.length === 0) parts.push(...unseenText(hiddenMarks));

  // A look at the slice before printing, and why: the numbers come from the file, not a slice, and a new layer height
  // moves the layers (not the heights in mm).
  const look =
    swaps.length === 1
      ? `: filament ${swaps[0]!.outgoing} should end below the pause and filament ${swaps[0]!.incoming} start above it`
      : ": each filament you replace should end below its pause and its replacement start above it";
  parts.push(
    layers
      ? `These layer numbers are worked out from the file, not from a slice, so check the sliced preview before you print${look}.`
      : `These heights are worked out from the file, not from a slice, so check the sliced preview before you print${look}.`,
  );

  // What to load, and what to set by hand when sending.
  parts.push(`Load ${filamentList(plan.load)} to start.`);
  parts.push(sendText(plan));
  if (swaps.length === 1) parts.push(`At the pause, unload filament ${swaps[0]!.outgoing}, load filament ${swaps[0]!.incoming} and resume.`);
  else parts.push("At each pause, unload each filament you replace, load its replacement on the same toolhead and resume.");
  return parts.join(" ");
}
