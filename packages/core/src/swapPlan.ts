// SPDX-License-Identifier: MIT
/**
 * How a plate with more filaments than the printer has toolheads can print on them: which filaments share a
 * toolhead, one after the other, and where the pause for each change belongs.
 *
 * A plate fits when no more than `toolheads` filaments are needed at the same height. Taking the filaments by the
 * layer they start on, each takes a toolhead no filament has used yet, or else the one whose filament finished
 * first (the widest gap for the pause); taken in that order, one is always free when the plate fits. A toolhead that
 * prints two filaments needs the print to stop between them: the user unloads the first and loads the next. On the
 * U1 the pause is written as `M600` and the U1 purges and primes the new filament on the prime tower by itself.
 *
 * The plan says which of the plate's pauses fall where a change belongs, and lists the others; it doesn't judge them.
 * Where one is missing it suggests a layer: one that is free, since Snapmaker Orca's layer slider holds one mark per
 * layer and can't add a pause to a color change's own, and the same one for several changes where they allow it, so
 * the print stops as few times as it can.
 * A filament that comes back higher up counts as loaded in between; where that leaves no layer for a pause, a second
 * search unloads it and loads it again.
 * It never changes the file: every filament keeps its number, color and order.
 */
import type { PlateFilaments, PlatePause } from "./archive/plateFilaments.js";

/** One change on a shared toolhead: the filament that is done, the one that comes next, and where the pause goes. */
export interface FilamentSwap {
  /** The filament the toolhead prints first; unload it at the pause. */
  outgoing: number;
  /** The filament it prints next; load it at the pause. */
  incoming: number;
  /** The outgoing filament's highest point, in mm above the plate. */
  after: number;
  /** The incoming filament's lowest point, in mm above the plate. */
  before: number;
  /**
   * The layers a pause can be set on for this change, counting from 1 as Snapmaker Orca's layer slider does: from the
   * one after the outgoing filament's last layer to the incoming filament's first (a pause on a layer stops the print
   * before it). Absent when the plate's layers can't be worked out from the file; `after` and `before` then say where.
   */
  pauseLayers?: { first: number; last: number };
  /** The plate's pauses that fall between the two, lowest first: the change can happen at any of them. */
  pauses: PlatePause[];
  /**
   * The layer to add a pause on, for a change that has none yet: one of `pauseLayers` with nothing on it, shared with
   * other changes when one stop can serve them. Null when there is none, and then no other plan was found
   * either: with a pause on every free layer the plate still doesn't print, so don't ask for the plan's other pauses.
   * Absent when the change has a pause, and when the plate's layers can't be worked out from the file.
   */
  suggestedLayer?: number | null;
}

/** A toolhead that prints more than one filament. */
export interface SharedToolhead {
  /** Its filaments, in the order it prints them; one that is unloaded and comes back is listed twice. */
  filaments: number[];
  /** Each change, in order: one fewer than `filaments`. */
  swaps: FilamentSwap[];
}

/** How a plate prints with more filaments than toolheads. */
export interface SwapPlan {
  /** The plate's number, from 1. */
  plate: number;
  /** The filaments to load before printing, one per toolhead used, in filament order. */
  load: number[];
  /** Each toolhead that prints more than one filament, in the order of the first filament each loads. */
  shared: SharedToolhead[];
  /** The plate's pauses that fall between no shared toolhead's two filaments, lowest first. */
  otherPauses: PlatePause[];
  /**
   * Set when the plan is read off the pauses the file already has, for a plate where the filaments' first and last
   * layers alone would ask for another pause: a filament is unloaded and comes back later.
   */
  savedPauses?: true;
}

/** A filament's span on the plate, in layers when the plate's layers are known, in steps of the layer height otherwise. */
interface Span {
  slot: number;
  start: number;
  end: number;
  from: number;
  to: number;
  /** Whether it comes in with a color change at a layer. */
  byChange: boolean;
}

/**
 * Suggests a layer for each change that has no pause: taking the changes by the latest free layer they allow, each
 * uses the stop already chosen when it falls in its range, or else its own latest free layer. That gives the fewest
 * stops.
 */
function suggestLayers(swaps: readonly FilamentSwap[], markedLayers: readonly number[]): void {
  const marked = new Set(markedLayers);
  const open: Array<{ swap: FilamentSwap; first: number; latest: number }> = [];
  for (const swap of swaps) {
    if (swap.pauses.length > 0 || !swap.pauseLayers) continue;
    const { first, last } = swap.pauseLayers;
    let latest = last;
    while (latest >= first && marked.has(latest)) latest--;
    if (latest < first) swap.suggestedLayer = null;
    else open.push({ swap, first, latest });
  }
  let stop = 0;
  for (const { swap, first, latest } of open.sort((a, b) => a.latest - b.latest)) {
    if (stop < first) stop = latest;
    swap.suggestedLayer = stop;
  }
}

/**
 * The plan for one plate, or null when it needs none (no more filaments than toolheads), can't have one (more than
 * `toolheads` needed at the same height), or none can be told from the file. A plan with a `suggestedLayer` of null is
 * no plan to follow: it says that there is no way to print the plate with the layers it has free.
 *
 * @param plate one entry of `inspection.plateFilaments` or `report.plateFilaments`; one that prints object by object
 *   has no plan, since the slicer applies no pauses then
 * @param toolheads how many filaments the printer prints with at a time
 * @param layerHeight the layer height, used to compare heights when the plate's layers aren't known (they are known
 *   whenever the filaments have `firstLayer`)
 */
export function planFilamentSwaps(plate: PlateFilaments, toolheads: number, layerHeight = 0.2): SwapPlan | null {
  if (plate.byObject || !Number.isInteger(toolheads) || toolheads < 1 || plate.filaments.length <= toolheads || plate.mostAtOnce > toolheads) return null;
  const plan = planWith(plate, toolheads, layerHeight);
  if (plan && complete(plan)) return plan;
  const saved = planFromPauses(plate, toolheads);
  if (saved) return saved;
  const lost = lostPauseLayers(plate);
  const kept = lost.size === 0 ? plate : { ...plate, pauses: plate.pauses?.filter((p) => p.layer === undefined || !lost.has(p.layer)) };
  const adding = lost.size === 0 ? plan : planWith(kept, toolheads, layerHeight);
  if (adding && !adding.shared.some((h) => h.swaps.some((s) => s.suggestedLayer === null))) return adding;
  const found = planAddingPauses(kept, toolheads);
  // Undefined is "can't tell": nothing is claimed then.
  if (found === undefined) return null;
  return found ?? adding ?? planWith(kept, toolheads, layerHeight, true);
}

/**
 * The layers whose pause is gone once a pause is added. Adding one deletes the pauses the slider hides, so a plan that
 * adds one can't count on them. Nor on a pause that hides a color change: putting the change back means deleting the
 * pause, since a layer holds one mark.
 */
export function lostPauseLayers(plate: PlateFilaments): Set<number> {
  return new Set((plate.hiddenMarks ?? []).filter(({ shown, hidden }) => hidden.kind === "pause" || (hidden.kind === "color-change" && shown.kind !== "color-change")).map((h) => h.layer));
}

/** A stop at which filaments are changed: the project's pause, or the layer to add one on. */
export interface SwapStop {
  pause?: PlatePause;
  layer?: number;
  /** The changes made there; `back` when the filament that goes in was on that toolhead before. */
  swaps: Array<{ outgoing: number; incoming: number; back: boolean }>;
}

/**
 * The stops a plan changes filaments at, in print order: where a change has several pauses to choose from, one another
 * change uses too. Only for a plan whose every change has a pause or a layer to add one on.
 */
export function swapStops(plan: SwapPlan): SwapStop[] {
  const changes = plan.shared.flatMap((h) =>
    h.swaps.map((swap, i) => {
      const options = swap.pauses.length > 0 ? swap.pauses.map((pause) => ({ pause, at: pause.layer ?? pause.height })) : [{ pause: undefined, at: swap.suggestedLayer! }];
      return { options, last: options[options.length - 1]!, swap: { outgoing: swap.outgoing, incoming: swap.incoming, back: h.filaments.indexOf(swap.incoming) <= i } };
    }),
  );
  // By the last stop each can use, reusing the one chosen before: that gives the fewest.
  const stops: Array<SwapStop & { at: number }> = [];
  for (const { options, last, swap } of changes.sort((a, b) => a.last.at - b.last.at)) {
    const stop = stops[stops.length - 1];
    if (stop && options.some((o) => o.at === stop.at)) stop.swaps.push(swap);
    else stops.push({ at: last.at, ...(last.pause ? { pause: last.pause, ...(last.pause.layer !== undefined ? { layer: last.pause.layer } : {}) } : { layer: last.at }), swaps: [swap] });
  }
  return stops.map(({ at: _, ...stop }) => stop);
}

/** Whether every change has a pause already. */
function complete(plan: SwapPlan): boolean {
  return plan.shared.every((h) => h.swaps.every((s) => s.pauses.length > 0));
}

/** Search steps the slot assignment may take: a plate has few stretches, a hostile file can have many. */
const MAX_STEPS = 100_000;
/** The most places for a pause the search tries; a plate with more gets no plan rather than a wrong answer. */
const MAX_CUTS = 400;

/** What one filament prints between two pauses: its lowest and highest there. */
interface Part {
  from: number;
  to: number;
  firstLayer: number;
  lastLayer: number;
}

/**
 * Gives every filament one toolhead so that no two on one toolhead print between the same two pauses; null when that
 * can't be done, undefined when `budget` ran out first.
 */
function assignToolheads(stretches: ReadonlyArray<ReadonlyMap<number, unknown>>, toolheads: number, budget: { steps: number }): Map<number, number> | null | undefined {
  const near = new Map<number, Set<number>>();
  for (const stretch of stretches) {
    if (stretch.size > toolheads) return null;
    for (const slot of stretch.keys()) {
      const others = near.get(slot) ?? new Set<number>();
      for (const other of stretch.keys()) if (other !== slot) others.add(other);
      near.set(slot, others);
    }
  }
  const order = [...near.keys()].sort((a, b) => near.get(b)!.size - near.get(a)!.size || a - b);
  const at = new Map<number, number>();
  const place = (i: number, used: number): boolean => {
    if (i === order.length) return true;
    if (--budget.steps < 0) return false;
    const slot = order[i]!;
    for (let head = 0; head < Math.min(toolheads, used + 1); head++) {
      if ([...near.get(slot)!].some((other) => at.get(other) === head)) continue;
      at.set(slot, head);
      if (place(i + 1, Math.max(used, head + 1))) return true;
      at.delete(slot);
    }
    return false;
  };
  if (place(0, 0)) return at;
  return budget.steps < 0 ? undefined : null;
}

/** Each separate run of each filament, lowest first; null when the plate's layers aren't known. */
function runsOf(plate: PlateFilaments): Array<Part & { slot: number }> | null {
  if (plate.filaments.some((f) => f.firstLayer === undefined || f.lastLayer === undefined)) return null;
  return plate.filaments
    .flatMap((f) => (f.spans ?? [{ from: f.from, to: f.to, firstLayer: f.firstLayer!, lastLayer: f.lastLayer! }]).map((s) => ({ ...s, slot: f.slot })))
    .sort((a, b) => a.firstLayer - b.firstLayer || a.slot - b.slot);
}

/** What prints between one pause and the next, for pauses that stop the print before these layers. */
function stretchesBetween(runs: ReadonlyArray<Part & { slot: number }>, stops: Iterable<number>): Array<Map<number, Part>> {
  const cuts = [...new Set([1, ...stops])].sort((a, b) => a - b);
  const stretches = cuts.map(() => new Map<number, Part>());
  let start = 0;
  for (const run of runs) {
    // Runs come lowest first, so the stretch one starts in never goes back down.
    while (start + 1 < cuts.length && cuts[start + 1]! <= run.firstLayer) start++;
    for (let i = start; i < cuts.length && cuts[i]! <= run.lastLayer; i++) {
      const part = { from: run.from, to: run.to, firstLayer: Math.max(cuts[i]!, run.firstLayer), lastLayer: Math.min((cuts[i + 1] ?? Infinity) - 1, run.lastLayer) };
      const known = stretches[i]!.get(run.slot);
      stretches[i]!.set(run.slot, known ? { from: Math.min(known.from, part.from), to: Math.max(known.to, part.to), firstLayer: Math.min(known.firstLayer, part.firstLayer), lastLayer: Math.max(known.lastLayer, part.lastLayer) } : part);
    }
  }
  return stretches;
}

/** The plan an assignment gives, with the plate's own pauses that fall at each change. */
function planOf(plate: PlateFilaments, stretches: ReadonlyArray<ReadonlyMap<number, Part>>, at: ReadonlyMap<number, number>): SwapPlan {
  const pauses = [...(plate.pauses ?? [])].sort((a, b) => (a.stopsBefore ?? 0) - (b.stopsBefore ?? 0));
  const heads = new Map<number, { filaments: number[]; swaps: FilamentSwap[]; last: Part }>();
  const used = new Set<PlatePause>();
  for (const stretch of stretches) {
    for (const [slot, part] of [...stretch].sort((a, b) => a[0] - b[0])) {
      const head = heads.get(at.get(slot)!);
      if (!head) {
        heads.set(at.get(slot)!, { filaments: [slot], swaps: [], last: part });
        continue;
      }
      const outgoing = head.filaments[head.filaments.length - 1]!;
      if (outgoing !== slot) {
        const between = pauses.filter((p) => p.stopsBefore !== undefined && p.stopsBefore > head.last.lastLayer && p.stopsBefore <= part.firstLayer);
        for (const p of between) used.add(p);
        head.filaments.push(slot);
        head.swaps.push({ outgoing, incoming: slot, after: head.last.to, before: part.from, pauseLayers: { first: head.last.lastLayer + 1, last: part.firstLayer }, pauses: between });
      }
      head.last = part;
    }
  }
  const all = [...heads.values()];
  return {
    plate: plate.plate,
    load: all.map((h) => h.filaments[0]!).sort((a, b) => a - b),
    shared: all.filter((h) => h.swaps.length > 0).map((h) => ({ filaments: h.filaments, swaps: h.swaps })),
    otherPauses: pauses.filter((p) => !used.has(p)),
  };
}

/**
 * The plan the file's own pauses allow: the print is cut at each pause, and every filament keeps one toolhead for the
 * whole print (the U1 matches filaments to toolheads once, when the print is sent). Null when the pauses don't allow
 * it, or the plate's layers aren't known.
 */
function planFromPauses(plate: PlateFilaments, toolheads: number): SwapPlan | null {
  const stops = (plate.pauses ?? []).flatMap((p) => p.stopsBefore ?? []);
  const runs = stops.length > 0 ? runsOf(plate) : null;
  if (!runs) return null;
  const stretches = stretchesBetween(runs, stops);
  const at = assignToolheads(stretches, toolheads, { steps: MAX_STEPS });
  return at ? { ...planOf(plate, stretches, at), savedPauses: true } : null;
}

/**
 * The plan that works with the plate's pauses and new ones on free layers, for a plate where some filament has to be
 * unloaded and come back. Null when none does, even with a pause on every free layer; undefined when that can't be
 * told: the plate's layers aren't known, or it is too large to search.
 */
function planAddingPauses(plate: PlateFilaments, toolheads: number): SwapPlan | null | undefined {
  const runs = runsOf(plate);
  if (!runs) return undefined;
  const marked = new Set(plate.markedLayers ?? []);
  const own = new Set((plate.pauses ?? []).flatMap((p) => p.stopsBefore ?? []));
  // Where the same filaments print on every layer, one pause does as much as several: a stretch between two of them
  // holds nothing new. So each run of such layers gives its first layer, a change's own, and one more.
  const edges = [...new Set(runs.flatMap((r) => [r.firstLayer, r.lastLayer + 1]))].sort((a, b) => a - b);
  if (edges.length + own.size > MAX_CUTS) return undefined;
  const free: number[] = [];
  edges.slice(0, -1).forEach((first, i) => {
    if (first > 1 && !marked.has(first)) free.push(first);
    let layer = edges[i + 1]! - 1;
    while (layer > first && marked.has(layer)) layer--;
    if (layer > first) free.push(layer);
  });
  const budget = { steps: MAX_STEPS };
  const assign = (added: ReadonlySet<number>) => {
    const stretches = stretchesBetween(runs, [...own, ...added]);
    const at = assignToolheads(stretches, toolheads, budget);
    return at && { stretches, at };
  };
  const every = assign(new Set(free));
  if (!every) return every;
  // Leave out what isn't needed, from the top down and from the bottom up, and take the plan with fewer stops.
  let best: { plan: SwapPlan; stops: number } | undefined;
  for (const order of [free, [...free].reverse()]) {
    const added = new Set(free);
    let works = every;
    for (const layer of order) {
      added.delete(layer);
      const without = assign(added);
      if (without) works = without;
      else added.add(layer);
    }
    const plan = planOf(plate, works.stretches, works.at);
    const swaps = plan.shared.flatMap((h) => h.swaps);
    suggestLayers(swaps, plate.markedLayers ?? []);
    const stops = new Set(swaps.flatMap((s) => s.suggestedLayer ?? [])).size;
    if (!best || stops < best.stops) best = { plan, stops };
  }
  return best!.plan;
}

/**
 * The plan that keeps each filament loaded from its lowest point to its highest. Null when more than `toolheads` are
 * then loaded at once; with `force`, the change there is no room for is in the plan, with a `suggestedLayer` of null.
 */
function planWith(plate: PlateFilaments, toolheads: number, layerHeight: number, force = false): SwapPlan | null {
  const { filaments } = plate;
  const layers = filaments.every((f) => f.firstLayer !== undefined && f.lastLayer !== undefined);
  const step = layerHeight > 0 ? layerHeight : 0.2;
  // The same spans the plate's "most at once" counts: a filament reaches every layer its range reaches into.
  const spans: Span[] = filaments.map((f) => {
    const span = { slot: f.slot, from: f.from, to: f.to, byChange: f.uses.includes("layer-change") };
    if (layers) return { ...span, start: f.firstLayer!, end: f.lastLayer! };
    const start = Math.floor(f.from / step + 1e-6);
    return { ...span, start, end: Math.max(start, Math.ceil(f.to / step - 1e-6) - 1) };
  });
  spans.sort((a, b) => a.start - b.start || a.slot - b.slot);

  const heads: Span[][] = [];
  for (const span of spans) {
    let best: Span[] | undefined;
    if (heads.length < toolheads) {
      best = [];
      heads.push(best);
    } else {
      for (const head of heads) {
        const last = head[head.length - 1]!;
        if (last.end < span.start && (!best || last.end < best[best.length - 1]!.end)) best = head;
      }
    }
    if (!best && force) best = heads.reduce((a, b) => (b[b.length - 1]!.end < a[a.length - 1]!.end ? b : a));
    if (!best) return null;
    best.push(span);
  }

  const pauses = plate.pauses ?? [];
  const used = new Set<PlatePause>();
  const shared: SharedToolhead[] = heads
    .filter((head) => head.length > 1)
    .map((head) => ({
      filaments: head.map((s) => s.slot),
      swaps: head.slice(1).map((next, i): FilamentSwap => {
        const prev = head[i]!;
        const between = pauses.filter((p) =>
          layers && p.stopsBefore !== undefined
            ? p.stopsBefore > prev.end && p.stopsBefore <= next.start
            : // Without layers: a pause stops before the layer it is at, so it must sit a layer above the outgoing filament's top.
              p.height >= prev.to + step - 1e-6 && p.height <= next.from + step + 1e-6,
        );
        for (const p of between) used.add(p);
        return {
          outgoing: prev.slot,
          incoming: next.slot,
          after: prev.to,
          before: next.from,
          ...(layers && prev.end < next.start ? { pauseLayers: { first: prev.end + 1, last: next.start } } : {}),
          pauses: between,
          ...(layers && prev.end >= next.start ? { suggestedLayer: null } : {}),
          // Without layers: when the next filament starts right on the last one, only its own change's layer is left.
          ...(!layers && between.length === 0 && next.byChange && next.from - prev.to < step - 1e-6 ? { suggestedLayer: null } : {}),
        };
      }),
    }));
  suggestLayers(shared.flatMap((head) => head.swaps), plate.markedLayers ?? []);
  return {
    plate: plate.plate,
    load: heads.map((head) => head[0]!.slot).sort((a, b) => a - b),
    shared,
    otherPauses: pauses.filter((p) => !used.has(p)),
  };
}
