import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailySeed,
  computeLivePreviewArcs,
  evaluateOmakase,
  getPeakHarmonyTenths,
  MAX_TOTAL_SCORE,
  validateSubmission,
} from './engine.ts';
import { buildHouseSenseiMenus } from './houseSensei.ts';
import type { OmakaseSubmission } from './types.ts';

const VALID_SUB: OmakaseSubmission = {
  glazeId: 2,
  placements: [
    { slot: 0, dishId: 11, course: 1 }, // Dashi
    { slot: 1, dishId: 1, course: 1 }, // Unagi
    { slot: 3, dishId: 3, course: 1 }, // Wasabi
    { slot: 4, dishId: 0, course: 2 }, // Otoro
    { slot: 2, dishId: 7, course: 2 }, // Tempura
    { slot: 6, dishId: 5, course: 2 }, // Shiso
    { slot: 5, dishId: 4, course: 3 }, // Yuzu
    { slot: 7, dishId: 9, course: 3 }, // Matcha
    { slot: 8, dishId: 10, course: 3 }, // Sake
  ],
};

describe('OMAKASE deterministic engine', () => {
  it('validates clean submissions and rejects malformed/duplicate inputs', () => {
    assert.equal(validateSubmission(VALID_SUB), null);
    assert.notEqual(validateSubmission({ ...VALID_SUB, glazeId: 9 }), null);
    assert.notEqual(
      validateSubmission({
        glazeId: 0,
        placements: VALID_SUB.placements.slice(0, 8),
      }),
      null
    );
    // Duplicate dish ID
    const dupDish = VALID_SUB.placements.map((p, i) => (i === 1 ? { ...p, dishId: 11 } : p));
    assert.notEqual(validateSubmission({ glazeId: 0, placements: dupDish }), null);
    // Wrong course count (4 in course 1, 2 in course 2)
    const badCourse = VALID_SUB.placements.map((p, i) =>
      i === 3 ? { ...p, course: 1 as const } : p
    );
    assert.notEqual(validateSubmission({ glazeId: 0, placements: badCourse }), null);
  });

  it('produces bit-for-bit deterministic scores and never overflows', () => {
    const seed = buildDailySeed('2026-12-08');
    const a = evaluateOmakase(VALID_SUB, seed);
    const b = evaluateOmakase(VALID_SUB, seed);
    assert.equal(a.valid, true);
    assert.equal(a.totalScore, b.totalScore);
    assert.ok(a.totalScore > 20_000 && a.totalScore <= MAX_TOTAL_SCORE);
    assert.equal(a.sealGridText.split('\n').length, 3);
  });

  it('guarantees Encore non-chaining invariant when Matcha and Dashi sit adjacent', () => {
    const seed = buildDailySeed('2026-12-08');
    const adjEncoreSub: OmakaseSubmission = {
      glazeId: 0,
      placements: [
        { slot: 0, dishId: 11, course: 1 }, // Dashi -> right(1) & down(3)
        { slot: 1, dishId: 9, course: 1 }, // Matcha -> left(0) & up(none)
        { slot: 2, dishId: 0, course: 1 },
        { slot: 3, dishId: 1, course: 2 },
        { slot: 4, dishId: 2, course: 2 },
        { slot: 5, dishId: 3, course: 2 },
        { slot: 6, dishId: 4, course: 3 },
        { slot: 7, dishId: 5, course: 3 },
        { slot: 8, dishId: 6, course: 3 },
      ],
    };
    const t0 = performance.now();
    const ev = evaluateOmakase(adjEncoreSub, seed);
    const elapsed = performance.now() - t0;
    assert.equal(ev.valid, true);
    assert.ok(elapsed < 10, `Expected <10ms, got ${elapsed}ms`);
    // Ensure neither Matcha (9) nor Dashi (11) ever triggered as an Encore target
    for (const c of ev.courses) {
      for (const s of c.steps) {
        if (s.isEncore) {
          assert.notEqual(s.dishId, 9);
          assert.notEqual(s.dishId, 11);
        }
      }
    }
  });

  it('doubles Unagi base flavor across locked courses (C1 -> C2 -> C3)', () => {
    const seed = buildDailySeed('2026-12-08', 6); // rule 6 doesn't modify Unagi base
    const ev = evaluateOmakase(VALID_SUB, seed);
    const unagiBaseByCourse = ev.courses.map((c) => {
      const step = c.steps.find((s) => s.dishId === 1 && s.kind === 'base');
      return step?.flavorDelta ?? 0;
    });
    assert.ok(unagiBaseByCourse[1]! > unagiBaseByCourse[0]!);
    assert.ok(unagiBaseByCourse[2]! > unagiBaseByCourse[1]!);
  });

  it('computes live preview synergy arcs and honest House Sensei benchmarks', () => {
    const arcs = computeLivePreviewArcs(VALID_SUB.placements);
    assert.ok(arcs.length >= 4);
    const seed = buildDailySeed('2026-12-08');
    const senseis = buildHouseSenseiMenus(seed);
    assert.equal(senseis.length, 3);
    assert.ok(senseis.every((s) => s.isHouseSensei && s.score > 10_000));
    for (const s of senseis) {
      assert.equal(validateSubmission(s.submission), null);
      const reeval = evaluateOmakase(s.submission, seed);
      assert.equal(reeval.totalScore, s.score);
      assert.equal(reeval.lanterns, s.lanterns);
    }
  });

  it('evaluates all 10 Critic Cravings and all 3 Glazes cleanly without NaN or overflow', () => {
    for (let criticId = 0; criticId < 10; criticId++) {
      const seed = buildDailySeed('2026-12-08', criticId);
      assert.equal(seed.criticRuleId, criticId);
      for (let glazeId = 0; glazeId < 3; glazeId++) {
        const ev = evaluateOmakase({ ...VALID_SUB, glazeId }, seed);
        assert.equal(ev.valid, true);
        assert.ok(Number.isInteger(ev.totalScore));
        assert.ok(ev.totalScore > 0 && ev.totalScore <= MAX_TOTAL_SCORE);
        assert.ok(ev.lanterns >= 0 && ev.lanterns <= 3);
      }
    }
  });

  it('applies Fresh Catch (+25) and Gold-Leaf Bonus Cell (x1.5) deterministically', () => {
    const seed = buildDailySeed('2026-12-08', 6);
    // Find a slot NOT equal to bonusSlot and a dish NOT in freshDishIds
    const bonusSlot = seed.bonusSlot;
    const otherSlot = bonusSlot === 0 ? 1 : 0;
    const thirdSlot = bonusSlot === 2 ? 3 : 2;
    const baseSubA: OmakaseSubmission = {
      glazeId: 0,
      placements: [
        { slot: bonusSlot, dishId: 0, course: 1 }, // Otoro on bonus slot
        { slot: otherSlot, dishId: 8, course: 1 }, // Nigiri off bonus slot
        { slot: thirdSlot, dishId: 6, course: 1 },
        ...[0, 1, 2, 3, 4, 5, 6, 7, 8]
          .filter((s) => s !== bonusSlot && s !== otherSlot && s !== thirdSlot)
          .map((slot, idx) => ({
            slot,
            dishId: [1, 2, 3, 4, 5, 7][idx]!,
            course: (idx < 3 ? 2 : 3) as 2 | 3,
          })),
      ],
    };
    const ev = evaluateOmakase(baseSubA, seed);
    assert.equal(ev.valid, true);
    const bonusStep = ev.courses[0].steps.find((s) => s.slot === bonusSlot && s.kind === 'base');
    assert.ok(bonusStep && bonusStep.flavorDelta > 50);
  });

  it('rejects duplicate slots and out-of-range dish/slot indices', () => {
    const dupSlot = VALID_SUB.placements.map((p, i) => (i === 1 ? { ...p, slot: 0 } : p));
    assert.notEqual(validateSubmission({ glazeId: 0, placements: dupSlot }), null);
    const badSlot = VALID_SUB.placements.map((p, i) => (i === 0 ? { ...p, slot: 9 } : p));
    assert.notEqual(validateSubmission({ glazeId: 0, placements: badSlot }), null);
    const badDish = VALID_SUB.placements.map((p, i) => (i === 0 ? { ...p, dishId: 99 } : p));
    assert.notEqual(validateSubmission({ glazeId: 0, placements: badDish }), null);
  });

  it('caps Yuzu/Sake multiplicative Harmony surges to once per course while Encore adds flat Harmony', () => {
    const seed = buildDailySeed('2026-12-08', 0);
    // Box where Dashi(4) and Matcha(8) BOTH re-trigger Yuzu(5) and Sake(7)
    const boxSub: OmakaseSubmission = {
      glazeId: 0,
      placements: [
        { slot: 2, dishId: 0, course: 1 }, // Otoro (RICH beside Yuzu at 5)
        { slot: 4, dishId: 11, course: 1 }, // Dashi -> right(5:Yuzu) & down(7:Sake)
        { slot: 5, dishId: 4, course: 1 }, // Yuzu
        { slot: 7, dishId: 10, course: 2 }, // Sake
        { slot: 8, dishId: 9, course: 2 }, // Matcha -> left(7:Sake) & up(5:Yuzu)
        { slot: 0, dishId: 1, course: 2 },
        { slot: 1, dishId: 3, course: 3 },
        { slot: 3, dishId: 6, course: 3 },
        { slot: 6, dishId: 7, course: 3 },
      ],
    };
    const ev = evaluateOmakase(boxSub, seed);
    assert.equal(ev.valid, true);
    const c3Steps = ev.courses[2].steps;
    const yuzuMults = c3Steps.filter((s) => s.dishId === 4 && s.kind === 'multiply');
    const sakeMults = c3Steps.filter((s) => s.dishId === 10 && s.kind === 'multiply');
    assert.equal(yuzuMults.length, 1, 'Yuzu should multiply at most once per course');
    assert.equal(sakeMults.length, 1, 'Sake should multiply at most once per course');
  });

  it('emits explicit CascadeSteps for course-level multipliers (Kinpaku Gold, Opening Spark, Grand Finale)', () => {
    const seedOpening = buildDailySeed('2026-12-08', 6);
    const evOpening = evaluateOmakase({ ...VALID_SUB, glazeId: 2 }, seedOpening);
    assert.ok(evOpening.courses[0].steps.some((s) => s.label.includes('OPENING')));
    assert.ok(evOpening.courses[2].steps.some((s) => s.label.includes('KINPAKU')));
    const lastC3 = evOpening.courses[2].steps[evOpening.courses[2].steps.length - 1]!;
    assert.equal(
      Math.round((lastC3.runningFlavor * lastC3.runningHarmonyTenths) / 10),
      evOpening.courses[2].courseScore
    );
  });

  it('calibrates official House Senseis to 1 / 2 / 3 Lanterns across all 10 Critic Cravings', () => {
    for (let rule = 0; rule < 10; rule++) {
      const seed = buildDailySeed('2026-12-08', rule);
      const senseis = buildHouseSenseiMenus(seed);
      const haru = senseis.find((s) => s.id === 'sensei-apprentice')!;
      const ren = senseis.find((s) => s.id === 'sensei-sous')!;
      const kenji = senseis.find((s) => s.id === 'sensei-itamae')!;
      assert.equal(haru.lanterns, 1, `Haru failed 1L on rule ${rule}: ${haru.score}`);
      assert.equal(ren.lanterns, 2, `Ren failed 2L on rule ${rule}: ${ren.score}`);
      assert.equal(kenji.lanterns, 3, `Kenji failed 3L on rule ${rule}: ${kenji.score}`);
    }
  });

  it('rejects null or non-object placement entries cleanly without throwing TypeError', () => {
    const withNull = {
      glazeId: 0,
      placements: [null, ...VALID_SUB.placements.slice(1)],
    } as unknown as OmakaseSubmission;
    assert.equal(validateSubmission(withNull), 'Invalid placement entry.');

    const withPrimitive = {
      glazeId: 0,
      placements: ['bad', ...VALID_SUB.placements.slice(1)],
    } as unknown as OmakaseSubmission;
    assert.equal(validateSubmission(withPrimitive), 'Invalid placement entry.');
  });

  it('computes true Peak Harmony across all 3 courses (handles Opening Spark where C1 can exceed C3)', () => {
    const seedOpening = buildDailySeed('2026-12-08', 6); // Opening Spark: C1 Harmony x2.8
    const earlySparkSub: OmakaseSubmission = {
      glazeId: 0,
      placements: [
        { slot: 0, dishId: 11, course: 1 }, // Dashi
        { slot: 1, dishId: 4, course: 1 }, // Yuzu (x1.5)
        { slot: 2, dishId: 0, course: 1 }, // Otoro (RICH beside Yuzu)
        { slot: 3, dishId: 6, course: 2 }, // Tamago (flavor only)
        { slot: 4, dishId: 1, course: 2 }, // Unagi (flavor only)
        { slot: 5, dishId: 2, course: 2 }, // Uni (flavor only)
        { slot: 6, dishId: 8, course: 3 }, // Ikura (flavor only)
        { slot: 7, dishId: 5, course: 3 }, // Shiso
        { slot: 8, dishId: 7, course: 3 }, // Tempura
      ],
    };
    const ev = evaluateOmakase(earlySparkSub, seedOpening);
    assert.equal(ev.valid, true);
    assert.ok(
      ev.courses[0].harmonyTenths > ev.courses[2].harmonyTenths,
      'Expected C1 Opening Spark harmony to exceed C3'
    );
    assert.equal(getPeakHarmonyTenths(ev), ev.courses[0].harmonyTenths);
  });
});
