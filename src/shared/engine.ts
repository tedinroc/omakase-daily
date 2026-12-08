import {
  CORNERS,
  CRITIC_BY_ID,
  DISH_BY_ID,
  EDGES,
  GLAZES,
  MAIN_DIAGONAL,
} from './catalog.ts';
import type {
  CascadeStep,
  CourseEvaluation,
  CourseNumber,
  DailySeedConfig,
  FlavorSeal,
  LivePreviewArc,
  OmakaseEvaluation,
  OmakaseSubmission,
  PlacementEntry,
} from './types.ts';

export const MAX_FLAVOR = 50_000;
export const MAX_HARMONY_TENTHS = 2_000; // x200.0 hard ceiling
export const MAX_TOTAL_SCORE = 9_999_999;

/** Pure deterministic string hash (FNV-1a 32-bit) for seeds & topology deduplication. */
export function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Generate a deterministic UTC DailySeedConfig for any YYYY-MM-DD date (optionally overriding criticRuleId from yesterday's vote). */
export function buildDailySeed(date: string, overrideCriticRuleId?: number): DailySeedConfig {
  const epochMs = Date.UTC(2026, 10, 11); // Nov 11, 2026 = Day 1
  const parts = date.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 12;
  const day = parts[2] ?? 8;
  const dayMs = Date.UTC(year, month - 1, day);
  const dayNumber = Math.max(1, Math.floor((dayMs - epochMs) / 86_400_000) + 1);

  const seed = fnv1a(`omakase-v1:${date}`);
  const criticRuleId =
    overrideCriticRuleId !== undefined && CRITIC_BY_ID.has(overrideCriticRuleId)
      ? overrideCriticRuleId
      : seed % 10;

  const bonusSlot = (seed >>> 5) % 9;

  // Deterministic 3 distinct fresh dish highlights (one from 3 different seals for fairness)
  const d0 = (seed >>> 9) % 3; // rich (0..2)
  const d1 = 3 + ((seed >>> 12) % 3); // bright (3..5)
  const d2 = 6 + ((seed >>> 15) % 3); // base (6..8)
  const d3 = 9 + ((seed >>> 18) % 3); // pour (9..11)
  const pool = [d0, d1, d2, d3];
  const dropIdx = (seed >>> 21) % 4;
  const fresh = pool.filter((_, idx) => idx !== dropIdx);

  // 3 distinct tomorrow vote options excluding today's criticRuleId
  const voteOpts: number[] = [];
  let cursor = (criticRuleId + 1 + ((seed >>> 23) % 3)) % 10;
  while (voteOpts.length < 3) {
    if (cursor !== criticRuleId && !voteOpts.includes(cursor)) {
      voteOpts.push(cursor);
    }
    cursor = (cursor + 3) % 10;
  }

  const highScoringRule = [1, 3, 4, 7, 9].includes(criticRuleId);
  const targets = highScoringRule
    ? { apprentice: 21_500, sousChef: 36_000, itamae: 52_500 }
    : { apprentice: 20_000, sousChef: 32_000, itamae: 49_000 };

  return {
    dayNumber,
    date,
    criticRuleId,
    bonusSlot,
    freshDishIds: [fresh[0] ?? 0, fresh[1] ?? 3, fresh[2] ?? 6],
    targets,
    voteOptionIds: [voteOpts[0] ?? 1, voteOpts[1] ?? 4, voteOpts[2] ?? 7],
  };
}

function getNeighborSlot(slot: number, dir: 'left' | 'up' | 'right' | 'down'): number | null {
  const r = Math.floor(slot / 3);
  const c = slot % 3;
  if (dir === 'left') return c > 0 ? slot - 1 : null;
  if (dir === 'right') return c < 2 ? slot + 1 : null;
  if (dir === 'up') return r > 0 ? slot - 3 : null;
  return r < 2 ? slot + 3 : null;
}

function getOrthogonalNeighbors(slot: number): number[] {
  const res: number[] = [];
  const r = Math.floor(slot / 3);
  const c = slot % 3;
  if (c > 0) res.push(slot - 1);
  if (c < 2) res.push(slot + 1);
  if (r > 0) res.push(slot - 3);
  if (r < 2) res.push(slot + 3);
  return res;
}

function clampFlavor(v: number): number {
  return Math.max(0, Math.min(MAX_FLAVOR, Math.round(v)));
}

function clampHarmony(v: number): number {
  return Math.max(10, Math.min(MAX_HARMONY_TENTHS, Math.round(v)));
}

/**
 * Validate submission structure strictly (no duplicate slots, no duplicate dishIds,
 * exactly 3 placements per course 1/2/3, valid glazeId).
 */
export function validateSubmission(sub: OmakaseSubmission): string | null {
  if (!sub || !Array.isArray(sub.placements) || sub.placements.length !== 9) {
    return 'Submission must contain exactly 9 dish placements.';
  }
  if (!Number.isInteger(sub.glazeId) || sub.glazeId < 0 || sub.glazeId >= GLAZES.length) {
    return 'Invalid glaze selection.';
  }

  const seenSlots = new Set<number>();
  const seenDishes = new Set<number>();
  const courseCounts: Record<CourseNumber, number> = { 1: 0, 2: 0, 3: 0 };

  for (const p of sub.placements as readonly PlacementEntry[]) {
    if (!p || typeof p !== 'object') {
      return 'Invalid placement entry.';
    }
    if (!Number.isInteger(p.slot) || p.slot < 0 || p.slot > 8) {
      return 'Slot index out of range (0..8).';
    }
    if (!Number.isInteger(p.dishId) || !DISH_BY_ID.has(p.dishId)) {
      return 'Invalid dish ID.';
    }
    if (p.course !== 1 && p.course !== 2 && p.course !== 3) {
      return 'Invalid course number (1..3).';
    }
    if (seenSlots.has(p.slot)) return 'Duplicate slot placement detected.';
    if (seenDishes.has(p.dishId)) return 'Duplicate dish ID detected.';
    seenSlots.add(p.slot);
    seenDishes.add(p.dishId);
    courseCounts[p.course] += 1;
  }

  if (courseCounts[1] !== 3 || courseCounts[2] !== 3 || courseCounts[3] !== 3) {
    return 'Each of the 3 courses must lock exactly 3 dishes.';
  }
  return null;
}

/**
 * Evaluate a single course (1, 2, or 3) deterministically using fixed-point integer arithmetic.
 * Provably terminates: slots 0..8 evaluated once, Encore depth strictly <= 1 (never chains Encore).
 */
export function evaluateCourse(
  activeEntries: readonly PlacementEntry[],
  course: CourseNumber,
  glazeId: number,
  seed: DailySeedConfig
): CourseEvaluation {
  const board = new Map<number, PlacementEntry>();
  for (const e of activeEntries) {
    if (e.course <= course) board.set(e.slot, e);
  }

  const freshSet = new Set<number>(seed.freshDishIds);
  const distinctSeals = new Set<FlavorSeal>();
  for (const e of board.values()) {
    const def = DISH_BY_ID.get(e.dishId);
    if (def) distinctSeals.add(def.seal);
  }

  let flavor = 0;
  let harmonyTenths = 10; // x1.0
  const steps: CascadeStep[] = [];
  /** Cap multiplicative Harmony surges (Yuzu x1.5, Sake x1.6) to once per course so Encore re-triggers add flat Harmony instead of x13.8 exponential exploits */
  const multUsed = new Set<number>();

  const fireDish = (entry: PlacementEntry, isEncore: boolean, sourceSlot?: number): void => {
    const def = DISH_BY_ID.get(entry.dishId);
    if (!def) return;

    const slot = entry.slot;
    const neighbors = getOrthogonalNeighbors(slot)
      .map((ns) => board.get(ns))
      .filter((x): x is PlacementEntry => Boolean(x));

    // 1. Base flavor (with Unagi course-lock scaling, Fresh Catch +25, Bonus Slot x1.5, Center Stage)
    let baseAdd = def.baseFlavor;
    if (def.id === 1) {
      // Unagi: doubles each course it remains locked on the tray!
      const lockAge = course - entry.course; // 0, 1, or 2
      baseAdd = def.baseFlavor * (1 << lockAge); // 70 -> 140 -> 280
    }
    if (freshSet.has(def.id)) {
      baseAdd += 25;
    }
    if (seed.criticRuleId === 4 && slot === 4) {
      baseAdd *= 2;
    }
    if (slot === seed.bonusSlot) {
      baseAdd = Math.round((baseAdd * 3) / 2);
    }

    flavor = clampFlavor(flavor + baseAdd);
    steps.push({
      course,
      slot,
      ...(sourceSlot !== undefined ? { sourceSlot } : {}),
      dishId: def.id,
      kind: isEncore ? 'encore' : 'base',
      label: isEncore ? `↻ ${def.name} +${baseAdd}` : `+${baseAdd}`,
      flavorDelta: baseAdd,
      harmonyDeltaTenths: 0,
      runningFlavor: flavor,
      runningHarmonyTenths: harmonyTenths,
      isEncore,
    });

    // 2. Dish-specific synergy
    if (def.id === 2) {
      // Uni: +55 Flavor per unique seal in row + col
      const r = Math.floor(slot / 3);
      const c = slot % 3;
      const crossSeals = new Set<FlavorSeal>();
      for (const other of board.values()) {
        if (Math.floor(other.slot / 3) === r || other.slot % 3 === c) {
          const od = DISH_BY_ID.get(other.dishId);
          if (od) crossSeals.add(od.seal);
        }
      }
      const add = crossSeals.size * 55;
      if (add > 0) {
        flavor = clampFlavor(flavor + add);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: `+${add} (${crossSeals.size} seals)`,
          flavorDelta: add,
          harmonyDeltaTenths: 0,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 3) {
      // Wasabi: +x0.8 Harmony per adjacent RICH dish
      const richAdj = neighbors.filter((n) => DISH_BY_ID.get(n.dishId)?.seal === 'rich').length;
      if (richAdj > 0) {
        const addH = richAdj * 8;
        harmonyTenths = clampHarmony(harmonyTenths + addH);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: `+×${(addH / 10).toFixed(1)}`,
          flavorDelta: 0,
          harmonyDeltaTenths: addH,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 4) {
      // Yuzu: x1.5 total Harmony once per course if beside >=1 RICH dish; Encore re-triggers add +x1.0 Harmony
      const hasRichAdj = neighbors.some((n) => DISH_BY_ID.get(n.dishId)?.seal === 'rich');
      if (hasRichAdj) {
        if (!multUsed.has(4)) {
          multUsed.add(4);
          const nextH = clampHarmony(Math.round((harmonyTenths * 3) / 2));
          const deltaH = nextH - harmonyTenths;
          harmonyTenths = nextH;
          steps.push({
            course,
            slot,
            dishId: def.id,
            kind: 'multiply',
            label: '×1.5 YUZU!',
            flavorDelta: 0,
            harmonyDeltaTenths: deltaH,
            harmonyMultLabel: '×1.5',
            runningFlavor: flavor,
            runningHarmonyTenths: harmonyTenths,
            isEncore,
          });
        } else {
          harmonyTenths = clampHarmony(harmonyTenths + 10);
          steps.push({
            course,
            slot,
            dishId: def.id,
            kind: 'synergy',
            label: '+×1.0 Encore',
            flavorDelta: 0,
            harmonyDeltaTenths: 10,
            runningFlavor: flavor,
            runningHarmonyTenths: harmonyTenths,
            isEncore,
          });
        }
      }
    } else if (def.id === 5) {
      // Shiso: +x0.6 Harmony per other dish in its row
      const r = Math.floor(slot / 3);
      let others = 0;
      for (const other of board.values()) {
        if (other.slot !== slot && Math.floor(other.slot / 3) === r) others++;
      }
      if (others > 0) {
        const addH = others * 6;
        harmonyTenths = clampHarmony(harmonyTenths + addH);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: `+×${(addH / 10).toFixed(1)}`,
          flavorDelta: 0,
          harmonyDeltaTenths: addH,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 6) {
      // Tamago: +45 Flavor per adjacent dish
      if (neighbors.length > 0) {
        const add = neighbors.length * 45;
        flavor = clampFlavor(flavor + add);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: `+${add} (${neighbors.length} adj)`,
          flavorDelta: add,
          harmonyDeltaTenths: 0,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 7) {
      // Tempura: +x1.2 in corner, +x0.7 on edge
      const addH = CORNERS.has(slot) ? 12 : EDGES.has(slot) ? 7 : 0;
      if (addH > 0) {
        harmonyTenths = clampHarmony(harmonyTenths + addH);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: CORNERS.has(slot) ? '+×1.2 Corner' : '+×0.7 Edge',
          flavorDelta: 0,
          harmonyDeltaTenths: addH,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 8) {
      // Ikura: +35 Flavor per BASE or RICH dish on tray
      let count = 0;
      for (const other of board.values()) {
        const s = DISH_BY_ID.get(other.dishId)?.seal;
        if (s === 'base' || s === 'rich') count++;
      }
      const add = count * 35;
      if (add > 0) {
        flavor = clampFlavor(flavor + add);
        steps.push({
          course,
          slot,
          dishId: def.id,
          kind: 'synergy',
          label: `+${add}`,
          flavorDelta: add,
          harmonyDeltaTenths: 0,
          runningFlavor: flavor,
          runningHarmonyTenths: harmonyTenths,
          isEncore,
        });
      }
    } else if (def.id === 10) {
      // Sake: x1.6 total Harmony once per course if 3+ distinct seals on tray; Encore re-triggers add +x1.1 Harmony
      if (distinctSeals.size >= 3) {
        if (!multUsed.has(10)) {
          multUsed.add(10);
          const nextH = clampHarmony(Math.round((harmonyTenths * 8) / 5));
          const deltaH = nextH - harmonyTenths;
          harmonyTenths = nextH;
          steps.push({
            course,
            slot,
            dishId: def.id,
            kind: 'multiply',
            label: '×1.6 SAKE!',
            flavorDelta: 0,
            harmonyDeltaTenths: deltaH,
            harmonyMultLabel: '×1.6',
            runningFlavor: flavor,
            runningHarmonyTenths: harmonyTenths,
            isEncore,
          });
        } else {
          harmonyTenths = clampHarmony(harmonyTenths + 11);
          steps.push({
            course,
            slot,
            dishId: def.id,
            kind: 'synergy',
            label: '+×1.1 Encore',
            flavorDelta: 0,
            harmonyDeltaTenths: 11,
            runningFlavor: flavor,
            runningHarmonyTenths: harmonyTenths,
            isEncore,
          });
        }
      }
    }

    // 3. Per-dish Daily Critic Craving & Glaze bonuses
    if (seed.criticRuleId === 0 && def.seal === 'rich') {
      flavor = clampFlavor(flavor + 55);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Critic +55',
        flavorDelta: 55,
        harmonyDeltaTenths: 0,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (seed.criticRuleId === 1 && CORNERS.has(slot)) {
      harmonyTenths = clampHarmony(harmonyTenths + 5);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Critic +×0.5',
        flavorDelta: 0,
        harmonyDeltaTenths: 5,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (seed.criticRuleId === 2 && MAIN_DIAGONAL.has(slot)) {
      flavor = clampFlavor(flavor + 50);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Zen +50',
        flavorDelta: 50,
        harmonyDeltaTenths: 0,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (seed.criticRuleId === 3 && def.seal === 'pour') {
      harmonyTenths = clampHarmony(harmonyTenths + 7);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Tea +×0.7',
        flavorDelta: 0,
        harmonyDeltaTenths: 7,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (seed.criticRuleId === 7 && def.seal === 'bright') {
      harmonyTenths = clampHarmony(harmonyTenths + 5);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Palate +×0.5',
        flavorDelta: 0,
        harmonyDeltaTenths: 5,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (seed.criticRuleId === 8 && def.seal === 'base') {
      flavor = clampFlavor(flavor + 55);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'critic',
        label: 'Artisan +55',
        flavorDelta: 55,
        harmonyDeltaTenths: 0,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    }

    // Glaze per-dish triggers
    if (glazeId === 0 && CORNERS.has(slot)) {
      harmonyTenths = clampHarmony(harmonyTenths + 5);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'glaze',
        label: 'Tare +×0.5',
        flavorDelta: 0,
        harmonyDeltaTenths: 5,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    } else if (glazeId === 1 && def.seal === 'bright') {
      flavor = clampFlavor(flavor + 60);
      harmonyTenths = clampHarmony(harmonyTenths + 4);
      steps.push({
        course,
        slot,
        dishId: def.id,
        kind: 'glaze',
        label: 'Ponzu +60 +×0.4',
        flavorDelta: 60,
        harmonyDeltaTenths: 4,
        runningFlavor: flavor,
        runningHarmonyTenths: harmonyTenths,
        isEncore,
      });
    }

    // 4. Encore retrigger (STRICTLY depth <= 1, NEVER chains into another Encore dish)
    if (!isEncore && def.encoreDirs) {
      for (const dir of def.encoreDirs) {
        const targetSlot = getNeighborSlot(slot, dir);
        if (targetSlot === null) continue;
        const targetEntry = board.get(targetSlot);
        if (!targetEntry) continue;
        const targetDef = DISH_BY_ID.get(targetEntry.dishId);
        if (!targetDef || targetDef.encoreDirs) continue; // Hard non-chaining invariant!
        fireDish(targetEntry, true, slot);
      }
    }
  };

  // Single-pass reading order: slots 0 -> 8
  for (let slot = 0; slot < 9; slot++) {
    const entry = board.get(slot);
    if (entry) fireDish(entry, false);
  }

  // Row-level critic rule (#5 Seasonal Rows: full row with 3 unique seals adds +x1.0 Harmony)
  if (seed.criticRuleId === 5) {
    for (let r = 0; r < 3; r++) {
      const a = board.get(r * 3);
      const b = board.get(r * 3 + 1);
      const c = board.get(r * 3 + 2);
      if (a && b && c) {
        const rowSeals = new Set([
          DISH_BY_ID.get(a.dishId)?.seal,
          DISH_BY_ID.get(b.dishId)?.seal,
          DISH_BY_ID.get(c.dishId)?.seal,
        ]);
        if (rowSeals.size === 3) {
          harmonyTenths = clampHarmony(harmonyTenths + 10);
          steps.push({
            course,
            slot: r * 3 + 1,
            dishId: b.dishId,
            kind: 'critic',
            label: `Row ${r + 1} +×1.0!`,
            flavorDelta: 0,
            harmonyDeltaTenths: 10,
            runningFlavor: flavor,
            runningHarmonyTenths: harmonyTenths,
            isEncore: false,
          });
        }
      }
    }
  }

  // Course-level critic & glaze Harmony multipliers — emitted as explicit CascadeSteps (zero silent jumps!)
  const anchorSlot = board.has(4) ? 4 : (steps[steps.length - 1]?.slot ?? 4);
  const anchorDishId = board.get(anchorSlot)?.dishId ?? 0;

  if (seed.criticRuleId === 6 && course === 1) {
    const nextH = clampHarmony(Math.round((harmonyTenths * 14) / 5)); // x2.8
    const deltaH = nextH - harmonyTenths;
    harmonyTenths = nextH;
    steps.push({
      course,
      slot: anchorSlot,
      dishId: anchorDishId,
      kind: 'multiply',
      label: 'OPENING ×2.8!',
      flavorDelta: 0,
      harmonyDeltaTenths: deltaH,
      harmonyMultLabel: '×2.8',
      runningFlavor: flavor,
      runningHarmonyTenths: harmonyTenths,
      isEncore: false,
    });
  } else if (seed.criticRuleId === 9 && course === 3) {
    const nextH = clampHarmony(Math.round((harmonyTenths * 5) / 4)); // x1.25
    const deltaH = nextH - harmonyTenths;
    harmonyTenths = nextH;
    steps.push({
      course,
      slot: anchorSlot,
      dishId: anchorDishId,
      kind: 'multiply',
      label: 'FINALE ×1.25!',
      flavorDelta: 0,
      harmonyDeltaTenths: deltaH,
      harmonyMultLabel: '×1.25',
      runningFlavor: flavor,
      runningHarmonyTenths: harmonyTenths,
      isEncore: false,
    });
  }
  if (glazeId === 2 && course === 3) {
    const nextH = clampHarmony(Math.round((harmonyTenths * 7) / 5)); // x1.4
    const deltaH = nextH - harmonyTenths;
    harmonyTenths = nextH;
    steps.push({
      course,
      slot: anchorSlot,
      dishId: anchorDishId,
      kind: 'multiply',
      label: 'KINPAKU ×1.4!',
      flavorDelta: 0,
      harmonyDeltaTenths: deltaH,
      harmonyMultLabel: '×1.4',
      runningFlavor: flavor,
      runningHarmonyTenths: harmonyTenths,
      isEncore: false,
    });
  }

  let courseScore = Math.round((flavor * harmonyTenths) / 10);
  courseScore = Math.min(MAX_TOTAL_SCORE, Math.max(0, courseScore));
  return { course, flavor, harmonyTenths, courseScore, steps };
}

/** Auto-generate a poetic Omakase archetype name from the final build for social sharing & gallery. */
export function nameArchetype(sub: OmakaseSubmission): string {
  const bySlot = new Map(sub.placements.map((p) => [p.slot, p]));
  const hasUnagiC1 = sub.placements.some((p) => p.dishId === 1 && p.course === 1);
  const hasOtoro = sub.placements.some((p) => p.dishId === 0);
  const hasYuzu = sub.placements.some((p) => p.dishId === 4);
  const hasSake = sub.placements.some((p) => p.dishId === 10);
  const encoreCount = sub.placements.filter((p) => p.dishId === 9 || p.dishId === 11).length;
  const centerDish = bySlot.get(4)?.dishId;

  if (sub.glazeId === 0 && encoreCount >= 1) return 'Four-Corner Aged Tare';
  if (sub.glazeId === 1 && hasYuzu && encoreCount >= 1) return 'Kyoto Citrus Surge';
  if (sub.glazeId === 2 && hasYuzu && hasSake && hasUnagiC1) return 'Gilded Unagi Finale';
  if (encoreCount === 2 && hasUnagiC1) return 'Twin-Encore Aged Unagi';
  if (encoreCount === 2 && hasOtoro) return 'Imperial Otoro Encore';
  if (encoreCount === 2) return 'Double-Pour Resonance';
  if (centerDish === 2) return 'Rainbow Uni Cross';
  if (centerDish === 6) return 'Heart-of-Tamago Feast';
  if (hasUnagiC1 && hasSake) return 'Slow-Charred Junmai';
  if (sub.glazeId === 0) return 'Charred Corner Counter';
  if (sub.glazeId === 1) return 'Bright Ponzu Tasting';
  return 'Grand Counter Omakase';
}

/** Full 3-course authoritative evaluation used identically on client and Hono server. */
export function evaluateOmakase(
  sub: OmakaseSubmission,
  seed: DailySeedConfig
): OmakaseEvaluation {
  const err = validateSubmission(sub);
  if (err) {
    const empty: CourseEvaluation = { course: 1, flavor: 0, harmonyTenths: 10, courseScore: 0, steps: [] };
    return {
      valid: false,
      error: err,
      courses: [empty, { ...empty, course: 2 }, { ...empty, course: 3 }],
      totalScore: 0,
      lanterns: 0,
      rankTitle: 'Apprentice',
      archetypeName: 'Incomplete',
      layoutHash: '',
      sealGridText: '',
    };
  }

  const c1 = evaluateCourse(sub.placements, 1, sub.glazeId, seed);
  const c2 = evaluateCourse(sub.placements, 2, sub.glazeId, seed);
  const c3 = evaluateCourse(sub.placements, 3, sub.glazeId, seed);
  const totalScore = Math.min(MAX_TOTAL_SCORE, c1.courseScore + c2.courseScore + c3.courseScore);

  const lanterns: 0 | 1 | 2 | 3 =
    totalScore >= seed.targets.itamae
      ? 3
      : totalScore >= seed.targets.sousChef
        ? 2
        : totalScore >= seed.targets.apprentice
          ? 1
          : 0;

  const rankTitle: OmakaseEvaluation['rankTitle'] =
    lanterns === 3
      ? 'Grand Itamae'
      : lanterns === 2
        ? 'Master'
        : lanterns === 1
          ? 'Sous-Chef'
          : 'Apprentice';

  // Build spoiler-free 3x3 flavor seal emoji grid + topology hash
  const sortedBySlot = [...sub.placements].sort((a, b) => a.slot - b.slot);
  const hashKey = `${sub.glazeId}:${sortedBySlot.map((p) => `${p.dishId}@${p.course}`).join(',')}`;
  const layoutHash = fnv1a(hashKey).toString(36);

  const sealEmoji: Record<FlavorSeal, string> = {
    rich: '🔴',
    bright: '🟢',
    base: '🟡',
    pour: '🔵',
  };
  const rows: string[] = [];
  for (let r = 0; r < 3; r++) {
    let line = '';
    for (let c = 0; c < 3; c++) {
      const p = sortedBySlot[r * 3 + c];
      const s = p ? DISH_BY_ID.get(p.dishId)?.seal ?? 'base' : 'base';
      line += sealEmoji[s];
    }
    rows.push(line);
  }

  return {
    valid: true,
    courses: [c1, c2, c3],
    totalScore,
    lanterns,
    rankTitle,
    archetypeName: nameArchetype(sub),
    layoutHash,
    sealGridText: rows.join('\n'),
  };
}

/** True peak Harmony across all 3 courses (handles Opening Spark where C1 can exceed C3). */
export function getPeakHarmonyTenths(ev: Pick<OmakaseEvaluation, 'courses'>): number {
  return Math.max(
    ev.courses[0].harmonyTenths,
    ev.courses[1].harmonyTenths,
    ev.courses[2].harmonyTenths
  );
}

/**
 * Compute live glowing visual synergy arcs BEFORE serving so the player understands
 * every interaction in 2.5 seconds with ZERO tutorial text (without spoiling exact final total!).
 */
export function computeLivePreviewArcs(
  activeEntries: readonly PlacementEntry[]
): LivePreviewArc[] {
  const board = new Map(activeEntries.map((e) => [e.slot, e]));
  const arcs: LivePreviewArc[] = [];

  for (const entry of board.values()) {
    const def = DISH_BY_ID.get(entry.dishId);
    if (!def) continue;
    const neighbors = getOrthogonalNeighbors(entry.slot);

    if (def.id === 3) {
      // Wasabi -> adj RICH
      for (const ns of neighbors) {
        const n = board.get(ns);
        if (n && DISH_BY_ID.get(n.dishId)?.seal === 'rich') {
          arcs.push({ fromSlot: entry.slot, toSlot: ns, label: '+×0.8', tone: 'jade' });
        }
      }
    } else if (def.id === 4) {
      // Yuzu -> adj RICH
      for (const ns of neighbors) {
        const n = board.get(ns);
        if (n && DISH_BY_ID.get(n.dishId)?.seal === 'rich') {
          arcs.push({ fromSlot: entry.slot, toSlot: ns, label: '×1.5H', tone: 'gold' });
          break;
        }
      }
    } else if (def.id === 6) {
      // Tamago -> adj any
      for (const ns of neighbors) {
        if (board.has(ns)) {
          arcs.push({ fromSlot: entry.slot, toSlot: ns, label: '+45', tone: 'gold' });
        }
      }
    } else if (def.encoreDirs) {
      for (const dir of def.encoreDirs) {
        const ts = getNeighborSlot(entry.slot, dir);
        if (ts === null) continue;
        const target = board.get(ts);
        if (!target) continue;
        const td = DISH_BY_ID.get(target.dishId);
        if (td && !td.encoreDirs) {
          arcs.push({ fromSlot: entry.slot, toSlot: ts, label: '↻', tone: 'vermilion' });
        }
      }
    }
  }
  return arcs;
}
