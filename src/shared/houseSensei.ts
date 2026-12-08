import { evaluateOmakase } from './engine.ts';
import type { DailySeedConfig, OmakaseSubmission, ShowcaseMenu } from './types.ts';

/**
 * Three transparently labeled Official House Sensei Benchmark Menus
 * for honest Day-0 cold-start play (ZERO fake player accounts — strictly labeled as House Sensei).
 * Each represents a distinct valid strategic archetype across all 3 Glazes,
 * with verified orthogonal adjacency calibrated to hit 1 / 2 / 3 Lanterns across all 10 Critic Cravings!
 */

function buildHaruAgedTare(): OmakaseSubmission {
  // 1-Lantern Sous-Chef Par (~24k-30k): Aged Tare Four-Corners + Center Tamago
  return {
    glazeId: 0,
    placements: [
      { slot: 0, dishId: 7, course: 1 }, // Tempura corner (+x1.2 + Tare +x0.5)
      { slot: 4, dishId: 6, course: 1 }, // Tamago center (+45 per adj)
      { slot: 1, dishId: 0, course: 1 }, // Otoro (+175)
      { slot: 3, dishId: 3, course: 2 }, // Wasabi beside Uni(6)
      { slot: 6, dishId: 2, course: 2 }, // Uni corner (RICH -> triggers Wasabi at 3!)
      { slot: 2, dishId: 5, course: 2 }, // Shiso corner
      { slot: 5, dishId: 8, course: 3 }, // Ikura
      { slot: 7, dishId: 4, course: 3 }, // Yuzu beside Uni(6) -> x1.5!
      { slot: 8, dishId: 10, course: 3 }, // Sake corner -> x1.6!
    ],
  };
}

function buildRenCitrusPonzu(seed: DailySeedConfig): OmakaseSubmission {
  // 2-Lantern Master Par (~36k-48k): Citrus Ponzu Bright Cascade + Dashi Encore
  const standard: OmakaseSubmission = {
    glazeId: 1,
    placements: [
      { slot: 0, dishId: 11, course: 1 }, // Dashi top-left encore -> right(1: Unagi) & down(3: Otoro)
      { slot: 1, dishId: 1, course: 1 }, // Unagi locked C1 (70->140->280) + Re-fired by Dashi!
      { slot: 3, dishId: 0, course: 1 }, // Otoro (+175) + Re-fired by Dashi!
      { slot: 4, dishId: 3, course: 2 }, // Wasabi center: adj to Unagi(1) + Otoro(3) + Uni(5) (+x2.4!)
      { slot: 2, dishId: 7, course: 2 }, // Tempura top-right corner (+x1.2)
      { slot: 6, dishId: 5, course: 2 }, // Shiso bottom-left (+x1.2 row + Ponzu!)
      { slot: 5, dishId: 2, course: 3 }, // Uni mid-right (RICH -> feeds Wasabi(4) AND Yuzu(8)!)
      { slot: 7, dishId: 10, course: 3 }, // Sake bottom-mid (x1.6)
      { slot: 8, dishId: 4, course: 3 }, // Yuzu bottom-right beside Uni(5) -> x1.5 + Ponzu!
    ],
  };
  if (seed.criticRuleId === 4) {
    // Center Stage adaptation: move Unagi to center (slot 4) for x2 base Flavor!
    return {
      glazeId: 1,
      placements: [
        { slot: 0, dishId: 11, course: 1 }, // Dashi -> Otoro(1) & Wasabi(3)
        { slot: 1, dishId: 0, course: 1 }, // Otoro
        { slot: 4, dishId: 1, course: 1 }, // Unagi center (x2 Center Stage!)
        { slot: 3, dishId: 3, course: 2 }, // Wasabi beside Unagi(4) + Uni(6)
        { slot: 2, dishId: 7, course: 2 }, // Tempura corner
        { slot: 6, dishId: 2, course: 2 }, // Uni corner
        { slot: 5, dishId: 5, course: 3 }, // Shiso mid-right
        { slot: 7, dishId: 4, course: 3 }, // Yuzu beside Unagi(4) + Uni(6) -> x1.5 + Ponzu
        { slot: 8, dishId: 10, course: 3 }, // Sake bottom-right -> x1.6
      ],
    };
  }
  return standard;
}

function buildKenjiGrandItamae(seed: DailySeedConfig): OmakaseSubmission {
  // 3-Lantern Grand Itamae Par (~55k-75k): Kinpaku Gold Twin-Encore Aged Unagi + Late Yuzu/Sake Finishers!
  // Tests 3 handcrafted Kinpaku Gold twin-encore topologies so Kenji adapts to today's Gold Cell & Craving.
  const candidates: OmakaseSubmission[] = [
    {
      // Topology A: Center Unagi C1 + Dashi(1)->(2,4) + Matcha(5)->(4,2) triple-firing Center Unagi + Tempura!
      glazeId: 2,
      placements: [
        { slot: 1, dishId: 11, course: 1 }, // Dashi -> re-fires Tempura(2) & Unagi(4)
        { slot: 4, dishId: 1, course: 1 }, // Unagi C1 center lock (hits Center Stage x2 + fired 3x in C3!)
        { slot: 2, dishId: 7, course: 1 }, // Tempura corner (+x1.2, fired 3x in C3!)
        { slot: 0, dishId: 0, course: 2 }, // Otoro corner (+175, RICH neighbor for Wasabi(3)!)
        { slot: 3, dishId: 3, course: 2 }, // Wasabi mid-left (adj to Otoro(0) + Unagi(4) + Uni(6) -> +x2.4!)
        { slot: 6, dishId: 2, course: 2 }, // Uni bottom-left corner (RICH -> 3rd RICH for Wasabi(3) & feeds Yuzu(7)!)
        { slot: 5, dishId: 9, course: 3 }, // Matcha mid-right -> re-fires Unagi(4) & Tempura(2)!
        { slot: 7, dishId: 4, course: 3 }, // Yuzu bottom-mid (adj to Unagi(4) + Uni(6) -> x1.5!)
        { slot: 8, dishId: 10, course: 3 }, // Sake bottom-right (x1.6! + Kinpaku x1.4!)
      ],
    },
    {
      // Topology B: Dashi(0)->(1:Unagi, 3:Wasabi) + Matcha(4)->(3:Wasabi, 1:Unagi) triple-firing Unagi + Wasabi!
      glazeId: 2,
      placements: [
        { slot: 0, dishId: 11, course: 1 }, // Dashi -> re-fires Unagi(1) & Wasabi(3)
        { slot: 1, dishId: 1, course: 1 }, // Unagi C1 lock (fired 3x!)
        { slot: 3, dishId: 3, course: 1 }, // Wasabi (adj to Otoro(6) + fired 3x!)
        { slot: 2, dishId: 7, course: 2 }, // Tempura top-right corner (+x1.2)
        { slot: 6, dishId: 0, course: 2 }, // Otoro bottom-left (RICH -> feeds Wasabi(3) & Yuzu(7)!)
        { slot: 5, dishId: 2, course: 2 }, // Uni mid-right (RICH)
        { slot: 4, dishId: 9, course: 3 }, // Matcha center -> re-fires Wasabi(3) & Unagi(1)!
        { slot: 7, dishId: 4, course: 3 }, // Yuzu bottom-mid (adj to Otoro(6) -> x1.5!)
        { slot: 8, dishId: 10, course: 3 }, // Sake bottom-right (x1.6! + Kinpaku x1.4!)
      ],
    },
    {
      // Topology C: Dashi(3)->(4:Unagi, 6:Tempura) + Matcha(5)->(4:Unagi, 2:Tempura) + Wasabi(1) beside Unagi(4)+Otoro(0)
      glazeId: 2,
      placements: [
        { slot: 0, dishId: 0, course: 1 }, // Otoro corner (+175)
        { slot: 4, dishId: 1, course: 1 }, // Unagi center C1 lock (fired 3x by Dashi(3) + natural + Matcha(5)!)
        { slot: 3, dishId: 11, course: 1 }, // Dashi -> re-fires Unagi(4) & Tempura(6)
        { slot: 1, dishId: 3, course: 2 }, // Wasabi top-mid (adj to Otoro(0) + Uni(2) + Unagi(4) -> +x2.4!)
        { slot: 2, dishId: 2, course: 2 }, // Uni top-right (RICH, re-fired by Matcha(5)!)
        { slot: 6, dishId: 7, course: 2 }, // Tempura bottom-left corner (+x1.2, re-fired by Dashi(3)!)
        { slot: 5, dishId: 9, course: 3 }, // Matcha mid-right -> re-fires Unagi(4) & Uni(2)!
        { slot: 7, dishId: 4, course: 3 }, // Yuzu bottom-mid (adj to Unagi(4) -> x1.5!)
        { slot: 8, dishId: 10, course: 3 }, // Sake bottom-right (x1.6! + Kinpaku x1.4!)
      ],
    },
  ];

  let best = candidates[0]!;
  let bestScore = -1;
  for (const cand of candidates) {
    const score = evaluateOmakase(cand, seed).totalScore;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

export function buildHouseSenseiMenus(seed: DailySeedConfig): ShowcaseMenu[] {
  const specs: Array<{ id: string; authorLabel: string; submission: OmakaseSubmission }> = [
    { id: 'sensei-apprentice', authorLabel: 'House Sensei · Haru', submission: buildHaruAgedTare() },
    { id: 'sensei-sous', authorLabel: 'House Sensei · Ren', submission: buildRenCitrusPonzu(seed) },
    { id: 'sensei-itamae', authorLabel: 'House Sensei · Kenji', submission: buildKenjiGrandItamae(seed) },
  ];

  return specs
    .map((bp) => {
      const ev = evaluateOmakase(bp.submission, seed);
      return {
        id: bp.id,
        authorLabel: bp.authorLabel,
        isHouseSensei: true,
        archetypeName: ev.archetypeName,
        score: ev.totalScore,
        lanterns: ev.lanterns,
        nods: 0,
        submission: bp.submission,
      };
    })
    .sort((a, b) => b.score - a.score);
}
