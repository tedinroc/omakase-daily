import { buildDailySeed, evaluateOmakase } from '../src/shared/engine.ts';
import { buildHouseSenseiMenus } from '../src/shared/houseSensei.ts';
import type { CourseNumber, OmakaseSubmission, PlacementEntry } from '../src/shared/types.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSubmission(rng: () => number, forcedGlaze?: number): OmakaseSubmission {
  const dishes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = dishes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [dishes[i], dishes[j]] = [dishes[j]!, dishes[i]!];
  }
  const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
  }
  const placements: PlacementEntry[] = [];
  for (let i = 0; i < 9; i++) {
    const course: CourseNumber = i < 3 ? 1 : i < 6 ? 2 : 3;
    placements.push({ slot: slots[i]!, dishId: dishes[i]!, course });
  }
  return { placements, glazeId: forcedGlaze ?? Math.floor(rng() * 3) };
}

function mutate(sub: OmakaseSubmission, rng: () => number, keepGlaze = false): OmakaseSubmission {
  const placements = sub.placements.map((p) => ({ ...p }));
  let glazeId = sub.glazeId;
  const r = rng();
  if (!keepGlaze && r < 0.15) {
    glazeId = Math.floor(rng() * 3);
  } else if (r < 0.55) {
    const a = Math.floor(rng() * 9);
    let b = Math.floor(rng() * 9);
    while (b === a) b = Math.floor(rng() * 9);
    if (rng() < 0.5) {
      const tmp = placements[a]!.slot;
      placements[a]!.slot = placements[b]!.slot;
      placements[b]!.slot = tmp;
    } else {
      const tmp = placements[a]!.course;
      placements[a]!.course = placements[b]!.course;
      placements[b]!.course = tmp;
    }
  } else {
    const used = new Set(placements.map((p) => p.dishId));
    const unused = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((d) => !used.has(d));
    const idx = Math.floor(rng() * 9);
    const pick = unused[Math.floor(rng() * unused.length)]!;
    placements[idx]!.dishId = pick;
  }
  return { placements, glazeId };
}

function formatUtcDate(baseMs: number, offsetDays: number): string {
  const d = new Date(baseMs + offsetDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const startMs = Date.UTC(2026, 11, 1); // 2026-12-01
let allPassed = true;
let multiGlazeDays = 0;
let multiArchDays = 0;
const winningGlazes = new Set<number>();
const summaryRows: string[] = [];

for (let d = 0; d < 35; d++) {
  const date = formatUtcDate(startMs, d);
  const seed = buildDailySeed(date);
  const rng = mulberry32(1337 + d * 97);

  // 1. 1,500 random valid layouts
  const randScores: number[] = [];
  for (let i = 0; i < 1500; i++) {
    const ev = evaluateOmakase(randomSubmission(rng), seed);
    if (!ev.valid || !Number.isFinite(ev.totalScore) || Number.isNaN(ev.totalScore)) {
      throw new Error(`Invalid/NaN evaluation on ${date}`);
    }
    randScores.push(ev.totalScore);
  }
  randScores.sort((a, b) => a - b);
  const medianRand = randScores[Math.floor(randScores.length / 2)]!;
  const p90Rand = randScores[Math.floor(randScores.length * 0.9)]!;

  // 2. Optimize EACH of the 3 Glazes independently (4 restarts x 900 steps per Glaze = 12 total)
  // This proves whether ALL 3 Glazes remain genuinely viable (within 80% of daily best)!
  let bestScore = 0;
  let bestGlaze = 0;
  const glazeBest: [number, number, number] = [0, 0, 0];
  const glazeArch: [string, string, string] = ['', '', ''];

  for (let g = 0; g < 3; g++) {
    let gBest = 0;
    let gArch = '';
    for (let restart = 0; restart < 4; restart++) {
      let cur = randomSubmission(rng, g);
      let curScore = evaluateOmakase(cur, seed).totalScore;
      for (let step = 0; step < 900; step++) {
        const cand = mutate(cur, rng, true);
        const ev = evaluateOmakase(cand, seed);
        const temp = Math.max(20, 900 * (1 - step / 900));
        if (ev.totalScore >= curScore || rng() < Math.exp((ev.totalScore - curScore) / temp)) {
          cur = cand;
          curScore = ev.totalScore;
          if (curScore > gBest) {
            gBest = curScore;
            gArch = ev.archetypeName;
          }
        }
      }
    }
    glazeBest[g] = gBest;
    glazeArch[g] = gArch;
    if (gBest > bestScore) {
      bestScore = gBest;
      bestGlaze = g;
    }
  }

  winningGlazes.add(bestGlaze);
  const viableGlazes = glazeBest.filter((s) => s >= bestScore * 0.82).length;
  const viableArchs = new Set(glazeArch.filter((_, i) => glazeBest[i]! >= bestScore * 0.82)).size;
  if (viableGlazes >= 2) multiGlazeDays++;
  if (viableArchs >= 2) multiArchDays++;

  // 3. Verify House Senseis hit strict 1 / 2 / 3 Lantern ladder!
  const senseis = buildHouseSenseiMenus(seed);
  const haru = senseis.find((s) => s.id === 'sensei-apprentice')!;
  const ren = senseis.find((s) => s.id === 'sensei-sous')!;
  const kenji = senseis.find((s) => s.id === 'sensei-itamae')!;
  const senseiOk = haru.lanterns === 1 && ren.lanterns === 2 && kenji.lanterns === 3;

  const ratio = bestScore / Math.max(1, medianRand);
  const ok = ratio >= 3.5 && bestScore < 9_999_999 && viableGlazes >= 2 && senseiOk;
  if (!ok) allPassed = false;
  summaryRows.push(
    `${date} (rule=${seed.criticRuleId}, b=${seed.bonusSlot}): med=${medianRand} best=${bestScore} (${ratio.toFixed(1)}x) G=[${glazeBest.join('/')}] topG=${viableGlazes} topA=${viableArchs} senseis=${haru.lanterns}/${ren.lanterns}/${kenji.lanterns}L (${haru.score}/${ren.score}/${kenji.score}) ${ok ? 'OK' : 'FAIL'}`
  );
}

console.log(summaryRows.join('\n'));
console.log(
  `\nSUMMARY: multiGlazeDays=${multiGlazeDays}/35, multiArchDays=${multiArchDays}/35, distinctWinningGlazes=${winningGlazes.size}/3`
);
const globalOk = allPassed && multiGlazeDays === 35 && multiArchDays === 35 && winningGlazes.size === 3;
console.log('OVERALL 35-DAY STRICT BALANCE VERIFICATION:', globalOk ? 'PASS' : 'FAIL');
if (!globalOk) process.exit(1);
