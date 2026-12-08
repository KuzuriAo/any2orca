// SPDX-License-Identifier: MIT
import type { ConvertObject } from "../schema.js";
import { parseBedCorners } from "./bedCenter.js";

export interface ComputeShiftsResult {
  shifts: Record<string, [number, number]>;
  /** Each plate's position on the U1's grid, from plate 1's, keyed by plate number, empty plates included. */
  plateOrigins: Record<string, [number, number]>;
  warnings: string[];
}

type Bbox = [minX: number, maxX: number, minY: number, maxY: number];

// Below this, two AABBs count as "touching" for the shrink-to-fit pass's
// warning -- deliberately not zero: a small margin catches genuinely-tight
// arrangements without crying wolf over boxes that technically clear each
// other by a fraction of a mm (this checks *bounding boxes*, not the actual
// mesh, so some slack is honest about that imprecision).
const TOUCHING_TOLERANCE_MM = 2;

// Kept clear of the true bed edge on every side when fitting/shrinking a
// plate -- confirmed necessary directly: without this, an object could
// land exactly on the boundary (a mathematically valid fit), which still
// got flagged by Orca's own slicing check as sitting right on the edge.
// Orca's own check turned out to require >=3.5mm; padded up from there
// rather than shaving it exactly, so a small amount of slop (rounding,
// slightly different geometry) doesn't reopen the same complaint.
const EDGE_MARGIN_MM = 5;

/** True Euclidean gap between two axis-aligned boxes; 0 or negative means they touch or overlap. */
function aabbGap(a: Bbox, b: Bbox): number {
  const [aMinX, aMaxX, aMinY, aMaxY] = a;
  const [bMinX, bMaxX, bMinY, bMaxY] = b;
  const xGap = Math.max(bMinX - aMaxX, aMinX - bMaxX);
  const yGap = Math.max(bMinY - aMaxY, aMinY - bMaxY);
  if (xGap <= 0 && yGap <= 0) return Math.max(xGap, yGap); // overlapping on both axes
  if (xGap <= 0) return yGap; // overlap in X, separated in Y -- pure Y gap
  if (yGap <= 0) return xGap; // overlap in Y, separated in X -- pure X gap
  return Math.sqrt(xGap * xGap + yGap * yGap); // diagonal case
}

/** The plate's objects in sets whose boxes touch or overlap, directly or through others, each with the box around it. */
function touchingSets(oids: readonly string[], objectBbox: ReadonlyMap<string, Bbox>): { oids: string[]; box: Bbox }[] {
  const parent = oids.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < oids.length; i++) {
    for (let j = i + 1; j < oids.length; j++) {
      if (aabbGap(objectBbox.get(oids[i])!, objectBbox.get(oids[j])!) <= 0) parent[root(i)] = root(j);
    }
  }
  const sets = new Map<number, { oids: string[]; box: Bbox }>();
  oids.forEach((oid, i) => {
    const [minX, maxX, minY, maxY] = objectBbox.get(oid)!;
    const set = sets.get(root(i));
    if (!set) {
      sets.set(root(i), { oids: [oid], box: [minX, maxX, minY, maxY] });
      return;
    }
    set.oids.push(oid);
    set.box = [Math.min(set.box[0], minX), Math.max(set.box[1], maxX), Math.min(set.box[2], minY), Math.max(set.box[3], maxY)];
  });
  return [...sets.values()];
}

/**
 * The grid-layout, pitch and clearance-scaling step. Takes each object's
 * *already computed* world-space bounding box (from the request's
 * `objects[]`) instead of deriving it from mesh geometry, so the mesh is
 * read only once, when the file is opened.
 */
export function computeShifts(
  objects: readonly ConvertObject[],
  orcaPrintableArea: readonly string[],
  bambuClearanceRadius: number | null,
  orcaClearanceRadius: number | null,
  /** The project's plates, empty ones included (the request's plateCount); absent, the highest plate an object is on. */
  plateCount?: number,
  /** Plates that print one object at a time: their objects are spread apart one by one, never kept together. */
  byObjectPlates: ReadonlySet<number> = new Set(),
): ComputeShiftsResult {
  const warnings: string[] = [];
  const objectById = new Map(objects.map((o) => [o.id, o]));

  // Group object ids by plate; objects with no plate metadata each become
  // their own singleton "unassigned" group.
  const plateGroups = new Map<number, string[]>();
  const unassignedIds: string[] = [];
  for (const obj of objects) {
    if (obj.plate !== undefined) {
      const arr = plateGroups.get(obj.plate) ?? [];
      arr.push(obj.id);
      plateGroups.set(obj.plate, arr);
    } else {
      unassignedIds.push(obj.id);
    }
  }
  const plateKeys = [...plateGroups.keys()].sort((a, b) => a - b);

  // Each plate's TRUE combined geometric bbox center, plus each individual
  // object's own bbox (needed by the clearance-scaling pass below).
  const objectBbox = new Map<string, Bbox>();
  const groupCenter = new Map<number | string, [number, number]>();

  const computeGroupCenter = (oids: readonly string[]): [number, number] => {
    let xsMin = Infinity;
    let xsMax = -Infinity;
    let ysMin = Infinity;
    let ysMax = -Infinity;
    let found = false;
    for (const oid of oids) {
      const bbox = objectById.get(oid)?.bbox;
      if (!bbox) continue;
      const [minX, maxX, minY, maxY] = bbox;
      objectBbox.set(oid, bbox);
      xsMin = Math.min(xsMin, minX);
      xsMax = Math.max(xsMax, maxX);
      ysMin = Math.min(ysMin, minY);
      ysMax = Math.max(ysMax, maxY);
      found = true;
    }
    if (found) {
      return [(xsMin + xsMax) / 2, (ysMin + ysMax) / 2];
    }
    const fallback = objectById.get(oids[0])?.fallbackXy;
    if (!fallback) {
      warnings.push(`  WARN: object ${oids[0]} has no bbox and no fallback_xy; treating its position as (0, 0).`);
      return [0, 0];
    }
    return fallback;
  };

  for (const key of plateKeys) {
    groupCenter.set(key, computeGroupCenter(plateGroups.get(key)!));
  }
  for (const oid of unassignedIds) {
    groupCenter.set(`__unassigned_${oid}`, computeGroupCenter([oid]));
  }

  // Bambu and Orca each arrange multiple plates in a roughly square grid
  // (columns = ceil(sqrt(plate count)), row-major), and each computes its
  // own pitch from its OWN bed size, not the source file's spacing (Orca's
  // own "Center" operation on the U1's 270mm bed uses 270*1.2 = 324mm
  // spacing, confirmed against real before/after coordinates).
  //
  // The grid is over every plate the file has, empty ones included, and a plate
  // sits at the cell of its own number: Snapmaker Orca puts an object on the
  // plate whose area it's in, so packing only the used plates would move every
  // plate after an empty one onto the one before it (a real project: plates 1,
  // 3 and 4 used, plate 2 empty, opened as 1, 2 and 3).
  const plateSlots = Math.max(1, plateCount ?? 0, ...plateKeys);
  const cols = Math.max(1, Math.ceil(Math.sqrt(plateSlots)));

  const orcaBed = parseBedCorners(orcaPrintableArea);
  const orcaBedW = orcaBed.maxX - orcaBed.minX;
  const orcaBedH = orcaBed.maxY - orcaBed.minY;
  const pitchX = orcaBedW * 1.2;
  const pitchY = -orcaBedH * 1.2;
  const [orcaCx, orcaCy] = [orcaBed.centerX, orcaBed.centerY];

  // The fit/shrink math below targets this slightly-smaller "usable" area
  // (inset by EDGE_MARGIN_MM on every side), not the raw bed -- pitch/grid
  // layout above is unaffected, this only matters for how close a single
  // plate's own objects are allowed to sit to the true edge.
  const usableBedW = Math.max(0, orcaBedW - 2 * EDGE_MARGIN_MM);
  const usableBedH = Math.max(0, orcaBedH - 2 * EDGE_MARGIN_MM);

  const shifts: Record<string, [number, number]> = {};
  const groupTarget = new Map<number | string, [number, number]>();

  const groupOids = new Map<number | string, readonly string[]>();

  const applyGroupShift = (key: number | string, oids: readonly string[], target: [number, number]) => {
    groupTarget.set(key, target);
    groupOids.set(key, oids);
    const [bboxCx, bboxCy] = groupCenter.get(key)!;
    const dx = target[0] - bboxCx;
    const dy = target[1] - bboxCy;
    const label = typeof key === "number" ? `plate ${key}` : `object ${oids[0]} (no plate metadata)`;
    warnings.push(
      `  ${label}: true geometric center (${bboxCx.toFixed(2)}, ${bboxCy.toFixed(2)}) -> ` +
        `target (${target[0].toFixed(2)}, ${target[1].toFixed(2)}), shift (${dx >= 0 ? "+" : ""}${dx.toFixed(2)}, ${dy >= 0 ? "+" : ""}${dy.toFixed(2)}) mm`,
    );
    for (const oid of oids) {
      shifts[oid] = [dx, dy];
    }
  };

  const cellOf = (plate: number): [number, number] => {
    const index = plate - 1;
    return [(index % cols) * pitchX || 0, Math.floor(index / cols) * pitchY || 0];
  };
  const plateOrigins: Record<string, [number, number]> = {};
  for (let plate = 1; plate <= plateSlots; plate++) plateOrigins[String(plate)] = cellOf(plate);
  for (const key of plateKeys) {
    const [dx, dy] = cellOf(key);
    applyGroupShift(key, plateGroups.get(key)!, [orcaCx + dx, orcaCy + dy]);
  }
  if (plateSlots > 1) {
    for (let plate = 1; plate <= plateSlots; plate++) {
      // An object with no plate is placed on plate 1 (below), so plate 1 isn't empty when there is one.
      if (plate === 1 && unassignedIds.length > 0) continue;
      if (!plateGroups.has(plate)) warnings.push(`  WARN: plate ${plate} has no objects in the project; it stays empty, so the other plates keep their numbers.`);
    }
  }
  for (const oid of unassignedIds) {
    applyGroupShift(`__unassigned_${oid}`, [oid], [orcaCx, orcaCy]);
  }

  // ---- Spacing-scale pass ----
  // Scales each multi-object plate's arrangement around its own true-
  // geometry centroid -- outward (grow) restores the same proportional
  // safety margin the layout had under Bambu's smaller clearance radius
  // (proportional scaling, rather than reimplementing Orca's exact collision
  // geometry); inward (shrink)
  // is the opposite move, used when the plate doesn't even fit the target
  // bed at its original spacing -- translation alone can't fix that
  // without silently rescaling the creator's own geometry, but pulling
  // objects closer together (never resizing them) can. Growing is capped
  // at whatever fits the bed; shrinking is only ever as tight as the bed
  // actually requires, and flagged if that leaves objects touching.
  const desiredRatio =
    bambuClearanceRadius && orcaClearanceRadius && orcaClearanceRadius > bambuClearanceRadius
      ? orcaClearanceRadius / bambuClearanceRadius
      : 1.0;

  const shrunkPlates = new Set<number>();
  const setOfObject = new Map<string, number>();
  for (const key of plateKeys) {
    const oids = (plateGroups.get(key) ?? []).filter((oid) => objectBbox.has(oid));
    if (oids.length < 2) continue; // nothing to space apart or compact on a single-object plate

    // Objects whose boxes touch or overlap were placed against each other (linked print-in-place parts, an
    // assembly printed in one go), and spreading their centers apart while their shapes stay pushes their meshes
    // into each other. So each such set moves as one piece, and only the gaps between sets are scaled. Not on a plate
    // printed one object at a time: there each object is finished before the next starts, so none can be linked,
    // and Snapmaker Orca wants the nozzle's clearance between them, which spreading them gives.
    const sets = byObjectPlates.has(key) ? oids.map((oid) => ({ oids: [oid], box: objectBbox.get(oid)! })) : touchingSets(oids, objectBbox);
    sets.forEach((set, index) => set.oids.forEach((oid) => setOfObject.set(oid, index)));
    if (sets.length < 2) {
      if (desiredRatio > 1) warnings.push(`  plate ${key}: spacing kept; its objects touch or overlap, so they move as one piece`);
      continue;
    }

    const centroid = groupCenter.get(key)!;
    // Each object moves with its set's center: by (ratio - 1) times this offset.
    const setOffset = new Map<string, [number, number]>();
    for (const { oids: members, box } of sets) {
      for (const oid of members) setOffset.set(oid, [(box[0] + box[1]) / 2 - centroid[0], (box[2] + box[3]) / 2 - centroid[1]]);
    }
    // Windows each plate around its own grid target rather than the bed's
    // absolute bounds -- mathematically equivalent to using the absolute
    // bounds directly (both reduce to the same distance-to-half-bed-width
    // check, since the bed is always symmetric around its own center), but
    // explicit rather than relying on that coincidence, and reads
    // correctly at a glance for plates beyond the first. Sized to the
    // usable (margin-inset) area, not the raw bed -- see EDGE_MARGIN_MM.
    const [targetX, targetY] = groupTarget.get(key)!;
    const winMinX = targetX - usableBedW / 2;
    const winMaxX = targetX + usableBedW / 2;
    const winMinY = targetY - usableBedH / 2;
    const winMaxY = targetY + usableBedH / 2;
    let effectiveRatio = desiredRatio;

    for (const { box } of sets) {
      const [minX, maxX, minY, maxY] = box;
      const halfW = (maxX - minX) / 2;
      const halfH = (maxY - minY) / 2;
      const vx = (minX + maxX) / 2 - centroid[0];
      const vy = (minY + maxY) / 2 - centroid[1];
      for (const [v, half, base, lo, hi] of [
        [vx, halfW, targetX, winMinX, winMaxX],
        [vy, halfH, targetY, winMinY, winMaxY],
      ] as const) {
        if (v > 1e-9) {
          effectiveRatio = Math.min(effectiveRatio, (hi - half - base) / v);
        } else if (v < -1e-9) {
          effectiveRatio = Math.min(effectiveRatio, (lo + half - base) / v);
        }
      }
    }
    // No lower floor at 1.0 here (unlike the grow-only version this
    // replaced) -- that's precisely what lets this shrink below 1 when the
    // plate doesn't fit the bed even at its original spacing. Floored at 0
    // instead: a negative ratio would flip objects to the opposite side of
    // the centroid, which is never useful -- 0 is "collapse onto the
    // centroid point," the tightest this pass can ever get.
    effectiveRatio = Math.max(0, effectiveRatio);

    // Moving the sets never makes two objects overlap that didn't before: Snapmaker Orca refuses to slice such a
    // plate. When the ratio would bring two objects that start apart together (pulling a plate in, or a set whose
    // box wraps around another's), the ratio closest to it that keeps every such pair apart is found by bisection
    // from 1, where nothing moves. A plate still too big then gets the footprint warning below.
    const scaledBox = (oid: string, r: number): Bbox => {
      const [minX, maxX, minY, maxY] = objectBbox.get(oid)!;
      const [vx, vy] = setOffset.get(oid)!;
      const dx = (r - 1) * vx;
      const dy = (r - 1) * vy;
      return [minX + dx, maxX + dx, minY + dy, maxY + dy];
    };
    const apartAtStart: [string, string][] = [];
    for (let i = 0; i < oids.length; i++) {
      for (let j = i + 1; j < oids.length; j++) {
        if (aabbGap(objectBbox.get(oids[i])!, objectBbox.get(oids[j])!) > 0) apartAtStart.push([oids[i], oids[j]]);
      }
    }
    const keepsApart = (r: number) => apartAtStart.every(([a, b]) => aabbGap(scaledBox(a, r), scaledBox(b, r)) > 0);
    let heldApart = false;
    if (Math.abs(effectiveRatio - 1) > 1e-4 && !keepsApart(effectiveRatio)) {
      heldApart = true;
      let apart = 1;
      let together = effectiveRatio;
      for (let step = 0; step < 40; step++) {
        const mid = (apart + together) / 2;
        if (keepsApart(mid)) apart = mid;
        else together = mid;
      }
      effectiveRatio = apart;
    }

    if (Math.abs(effectiveRatio - 1) > 1e-4) {
      for (const oid of oids) {
        const [vx, vy] = setOffset.get(oid)!;
        const [oldDx, oldDy] = shifts[oid];
        shifts[oid] = [oldDx + (effectiveRatio - 1) * vx, oldDy + (effectiveRatio - 1) * vy];
      }
      const grouped = oids.length - sets.length;
      if (grouped > 0) {
        warnings.push(`  plate ${key}: ${oids.length} objects move as ${sets.length} pieces; objects that touch or overlap keep their spacing`);
      }

      if (effectiveRatio > 1) {
        const wasClamped = effectiveRatio < desiredRatio - 1e-6;
        warnings.push(
          `  plate ${key}: spacing scaled ${effectiveRatio.toFixed(4)}x around its centroid ` +
            `(clearance radius ${bambuClearanceRadius}mm -> ${orcaClearanceRadius}mm)${wasClamped ? "; clamped, see below" : ""}`,
        );
        // Routine (unclamped) scaling is informational only -- not worth
        // surfacing to the end user. Being clamped means the ideal scale
        // didn't fit and objects may now sit closer together than the
        // U1's own clearance radius calls for; that genuinely needs a
        // human's attention, so it gets its own "WARN:"-prefixed entry
        // (the marker callers filter user-facing warnings on, matching
        // every other actionable warning in this pipeline).
        if (wasClamped) {
          warnings.push(
            `  WARN: plate ${key}'s spacing was clamped to ${effectiveRatio.toFixed(4)}x (ideally ${desiredRatio.toFixed(4)}x) ` +
              `${heldApart ? "to keep objects from running into each other" : "to keep every object on the bed"}, so objects on this plate may be closer together than the Snapmaker U1's ` +
              `clearance radius calls for. Review spacing on this plate manually before printing.`,
          );
        }
      } else {
        shrunkPlates.add(key);
        warnings.push(
          `  plate ${key}: spacing tightened to ${effectiveRatio.toFixed(4)}x around its centroid to fit the ` +
            `target bed (${orcaBedW.toFixed(1)} x ${orcaBedH.toFixed(1)} mm, keeping a ${EDGE_MARGIN_MM}mm margin from the edge); ` +
            `see below for whether that leaves objects touching.`,
        );
        // Shrinking never fails to fit the bed by construction (it's
        // solved for exactly that), but pulling objects closer together
        // can leave them touching or overlapping -- that's the thing
        // worth a human's attention here, checked below using final
        // (post-shift) positions across every group, not just this one.
      }
    }
  }

  // ---- Final bed-fit check ----
  // Runs after any grow/shrink above, using each object's FINAL (fully
  // shifted) position -- not the pre-scale footprint -- since shrinking
  // can resolve an overflow that would otherwise still be there. Confirmed
  // real-world trigger: converting from a printer with a larger bed than
  // the target (e.g. Bambu H2C's 330x320mm vs the U1's 270x270mm) with a
  // plate whose spacing can't be tightened enough to fit (rare -- most
  // real layouts have some slack -- but possible if objects are already
  // packed edge-to-edge).
  for (const [key, oids] of groupOids) {
    let xsMin = Infinity;
    let xsMax = -Infinity;
    let ysMin = Infinity;
    let ysMax = -Infinity;
    let found = false;
    for (const oid of oids) {
      const bbox = objectBbox.get(oid);
      if (!bbox) continue;
      const [dx, dy] = shifts[oid];
      xsMin = Math.min(xsMin, bbox[0] + dx);
      xsMax = Math.max(xsMax, bbox[1] + dx);
      ysMin = Math.min(ysMin, bbox[2] + dy);
      ysMax = Math.max(ysMax, bbox[3] + dy);
      found = true;
    }
    if (!found) continue; // fallback_xy-only group -- a point, nothing to check

    const footprintW = xsMax - xsMin;
    const footprintH = ysMax - ysMin;
    const overW = footprintW - usableBedW;
    const overH = footprintH - usableBedH;
    if (overW > 1e-6 || overH > 1e-6) {
      const label = typeof key === "number" ? `plate ${key}` : `object ${oids[0]} (no plate metadata)`;
      warnings.push(
        `  WARN: ${label}'s combined footprint (${footprintW.toFixed(1)} x ${footprintH.toFixed(1)} mm) is larger ` +
          `than the usable printable area (${usableBedW.toFixed(1)} x ${usableBedH.toFixed(1)} mm, keeping a ${EDGE_MARGIN_MM}mm ` +
          `margin from the ${orcaBedW.toFixed(1)} x ${orcaBedH.toFixed(1)} mm bed's edge)${overW > 1e-6 ? ` by ${overW.toFixed(1)}mm in X` : ""}${overW > 1e-6 && overH > 1e-6 ? " and" : ""}${overH > 1e-6 ? ` by ${overH.toFixed(1)}mm in Y` : ""} -- ` +
          `some objects will be positioned outside the printable area even when centered. Split this plate or rearrange/scale down the objects before converting.`,
      );
    }
  }

  // ---- Touching check (only for plates that were actively shrunk) ----
  for (const key of plateKeys) {
    if (!shrunkPlates.has(key)) continue;
    const oids = (plateGroups.get(key) ?? []).filter((oid) => objectBbox.has(oid));
    if (oids.length < 2) continue;

    let closestGap = Infinity;
    let closestPair: [string, string] | null = null;
    for (let i = 0; i < oids.length; i++) {
      for (let j = i + 1; j < oids.length; j++) {
        const [oidA, oidB] = [oids[i], oids[j]];
        if (setOfObject.get(oidA) === setOfObject.get(oidB)) continue; // touching in the source, not from the pull
        const [dxA, dyA] = shifts[oidA];
        const [dxB, dyB] = shifts[oidB];
        const bboxA = objectBbox.get(oidA)!;
        const bboxB = objectBbox.get(oidB)!;
        const finalA: Bbox = [bboxA[0] + dxA, bboxA[1] + dxA, bboxA[2] + dyA, bboxA[3] + dyA];
        const finalB: Bbox = [bboxB[0] + dxB, bboxB[1] + dxB, bboxB[2] + dyB, bboxB[3] + dyB];
        const gap = aabbGap(finalA, finalB);
        if (gap < closestGap) {
          closestGap = gap;
          closestPair = [oidA, oidB];
        }
      }
    }
    if (closestPair && closestGap < TOUCHING_TOLERANCE_MM) {
      const gapDescription = closestGap <= 0 ? "are touching or overlapping" : `are only ${closestGap.toFixed(1)}mm apart`;
      warnings.push(
        `  WARN: plate ${key}'s objects were pulled together to fit the target bed, and object ${closestPair[0]} and ` +
          `object ${closestPair[1]} ${gapDescription} as a result (tolerance ${TOUCHING_TOLERANCE_MM}mm). ` +
          `Review spacing on this plate before printing.`,
      );
    }
  }

  return { shifts, plateOrigins, warnings };
}
