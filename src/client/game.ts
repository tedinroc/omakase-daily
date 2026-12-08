import { context } from '@devvit/web/client';
import { CRITIC_BY_ID, DISHES, DISH_BY_ID, GLAZES, SEAL_META } from '../shared/catalog.ts';
import {
  buildDailySeed,
  computeLivePreviewArcs,
  evaluateCourse,
  evaluateOmakase,
  getPeakHarmonyTenths,
} from '../shared/engine.ts';
import { buildHouseSenseiMenus } from '../shared/houseSensei.ts';
import type {
  CascadeStep,
  CourseNumber,
  DailySeedConfig,
  LeaderboardEntry,
  OmakaseEvaluation,
  OmakaseSubmission,
  PlacementEntry,
  ShowcaseMenu,
} from '../shared/types.ts';
import { kyotoAudio } from './audio.ts';
import { getDishSvg, getSharedDishDefsSvg } from './dishArt.ts';
import { iconFlame, iconLantern, iconLanternRow, iconLock, iconSound } from './icons.ts';
import { journeys } from './journeys.ts';

interface StateApiResponse {
  seed: DailySeedConfig;
  createdAtMs: number;
  isTestDay?: boolean;
  votedByCommunity?: boolean;
  votePct?: number | null;
  isGuest: boolean;
  username?: string | null;
  chefsServed: number;
  streak: { current: number; best: number; lastDate: string };
  rank?: number | null;
  topPct?: number | null;
  savedBuild: {
    submission: OmakaseSubmission;
    score: number;
    lanterns: 0 | 1 | 2 | 3;
    archetypeName: string;
    layoutHash: string;
  } | null;
  alreadyShared: boolean;
  tomorrowDate: string;
  votingOpen?: boolean;
  votingClosedReason?: 'test' | 'archived' | 'next_open' | null;
  tomorrowVotes: { counts: Record<number, number>; userVote: number | null };
  showcase: ShowcaseMenu[];
  leaderboard?: LeaderboardEntry[];
}

interface ServeApiResponse {
  evaluation: OmakaseEvaluation;
  rankedSaved: boolean;
  isGuest: boolean;
  streak: { current: number; best: number; lastDate: string };
  chefsServed: number;
  rank: number | null;
  topPct?: number | null;
  showcase: ShowcaseMenu[];
  leaderboard?: LeaderboardEntry[];
}

const isDevvitHost =
  typeof (globalThis as { devvit?: unknown }).devvit !== 'undefined' ||
  (typeof window !== 'undefined' && window.parent !== window);

let pd: Record<string, unknown> | undefined;
try {
  pd = (context as { postData?: Record<string, unknown> } | undefined)?.postData;
} catch {
  pd = undefined;
}
const initDate =
  typeof pd?.date === 'string' ? pd.date : new Date().toISOString().slice(0, 10);
const initRule = typeof pd?.criticRuleId === 'number' ? pd.criticRuleId : undefined;

// Client state
let seed: DailySeedConfig = buildDailySeed(initDate, initRule);
let votedByCommunity = pd?.votedByCommunity === true;
let votePct: number | null = typeof pd?.votePct === 'number' ? pd.votePct : null;
let isGuest = true;
let username: string | null = null;
let isOfflinePreview = !isDevvitHost;
let chefsServed = 0;
let streak = { current: 0, best: 0, lastDate: '' };
let alreadyShared = false;
let hasRankedRun = false;
let rankedScore: number | null = null;
let tomorrowVotes: { counts: Record<number, number>; userVote: number | null } = {
  counts: {},
  userVote: null,
};
let votingOpen = true;
let votingClosedReason: 'test' | 'archived' | 'next_open' | null = null;
let showcase: ShowcaseMenu[] = buildHouseSenseiMenus(seed);
let leaderboard: LeaderboardEntry[] = buildFallbackLeaderboard(seed);

let currentCourse: CourseNumber = 1;
let glazeId = 0;
let glazeLocked = false;
let placements: PlacementEntry[] = [];
let selectedDishId: number | null = null;
let lastPlacedSlot: number | null = null;
let runningTotalScore = 0;
let lastEvaluation: OmakaseEvaluation | null = null;
let savedOfficialEval: OmakaseEvaluation | null = null;
let savedOfficialGlazeId = 0;
let activeResultsEval: OmakaseEvaluation | null = null;
let activeResultsGlazeId = 0;
let activeResultsIsOfficial = false;
let lastRankedSaved = false;
let isPracticeRun = false;
let lastRank: number | null = null;
let lastTopPct: number | null = null;
let isAnimating = false;
let isSubmitting = false;
let skipRequested = false;
let isReplayMode = false;
let replayCompleted = false;
let replayMenu: ShowcaseMenu | null = null;
let animationToken = 0;
let toastTimer: number | null = null;
const activeSlotPopCounts = new Map<number, number>();

function buildFallbackLeaderboard(s: DailySeedConfig): LeaderboardEntry[] {
  return [...buildHouseSenseiMenus(s)]
    .sort((a, b) => b.score - a.score)
    .map((m, idx) => ({
      rank: idx + 1,
      authorLabel: m.authorLabel,
      score: m.score,
      lanterns: m.lanterns,
      archetypeName: m.archetypeName,
      isSelf: false,
      isHouseSensei: true,
    }));
}

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function hideToast(): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  $('toast').classList.add('hidden');
}

function showToast(msg: string, ms = 2200): void {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    t.classList.add('hidden');
    toastTimer = null;
  }, ms);
}

function getLanternCountForScore(score: number): number {
  if (score >= seed.targets.itamae) return 3;
  if (score >= seed.targets.sousChef) return 2;
  if (score >= seed.targets.apprentice) return 1;
  return 0;
}

function formatCompactEstimate(total: number): string {
  if (total >= 1000) {
    return `~${(total / 1000).toFixed(1)}k`;
  }
  return `~${total.toLocaleString('en-US')}`;
}

function formatNextGoalLabel(score: number): string {
  const fmt = (n: number): string =>
    n % 1000 === 0 ? `${n / 1000}k` : `${(n / 1000).toFixed(1)}k`;
  if (score < seed.targets.apprentice) return `→${fmt(seed.targets.apprentice)}`;
  if (score < seed.targets.sousChef) return `→${fmt(seed.targets.sousChef)}`;
  if (score < seed.targets.itamae) return `→${fmt(seed.targets.itamae)}`;
  return '★3L';
}

function setOdometer(
  flavor: number,
  harmonyTenths: number,
  total: number,
  pulse = false,
  isPreview = false,
  courseLabel: CourseNumber = currentCourse
): void {
  $('odo-course-tag').textContent = `C${courseLabel}`;
  $('odo-flavor').textContent = flavor.toLocaleString('en-US');
  $('odo-harmony').textContent = (harmonyTenths / 10).toFixed(1);
  const totEl = $('odo-total');
  totEl.textContent = isPreview ? formatCompactEstimate(total) : total.toLocaleString('en-US');
  totEl.classList.toggle('preview', isPreview);
  $('odo-preview-tag').classList.toggle('hidden', !isPreview);
  $('odo-next-goal').textContent = formatNextGoalLabel(total);

  const lanterns = getLanternCountForScore(total);
  $('odo-lanterns').innerHTML = iconLanternRow(lanterns, 13);

  if (pulse) {
    totEl.classList.add('pulse');
    window.setTimeout(() => totEl.classList.remove('pulse'), 140);
  }
}

function updateLiveDraftOdometer(): void {
  if (isAnimating || isReplayMode) return;
  if (lastEvaluation !== null && placements.length === 9) {
    const c3 = lastEvaluation.courses[2];
    setOdometer(c3.flavor, c3.harmonyTenths, lastEvaluation.totalScore, false, false, 3);
    return;
  }
  const curCount = placements.filter((p) => p.course === currentCourse).length;
  if (curCount === 0) {
    setOdometer(0, 10, runningTotalScore, false, false, currentCourse);
    return;
  }
  const preview = evaluateCourse(placements, currentCourse, glazeId, seed);
  setOdometer(
    preview.flavor,
    preview.harmonyTenths,
    runningTotalScore + preview.courseScore,
    false,
    true,
    currentCourse
  );
}

function updateInspector(dishId: number | null, custom?: { badge: string; badgeCls: string; name: string; rule: string }): void {
  const sealEl = $('insp-seal');
  const nameEl = $('insp-name');
  const ruleEl = $('insp-rule');

  if (custom) {
    sealEl.textContent = custom.badge;
    sealEl.className = `insp-seal ${custom.badgeCls}`;
    nameEl.textContent = custom.name;
    ruleEl.textContent = custom.rule;
    return;
  }

  if (dishId === null) {
    if (placements.length === 0 && currentCourse === 1 && !lastEvaluation && !isReplayMode) {
      sealEl.textContent = '★ START';
      sealEl.className = 'insp-seal seal-gold';
      nameEl.textContent = 'Tap a dish below → well 1–9';
      ruleEl.textContent = 'Course 1 dishes lock & score all 3 courses! Pick Glaze above before serving.';
      return;
    }
    const critic = CRITIC_BY_ID.get(seed.criticRuleId);
    sealEl.textContent = '★ TODAY';
    sealEl.className = 'insp-seal seal-gold';
    nameEl.textContent = critic?.name ?? 'Daily Counter';
    ruleEl.textContent = critic?.ruleShort ?? 'Place 3 dishes per Course. Scores 1 → 9 left-to-right.';
    return;
  }

  const d = DISH_BY_ID.get(dishId);
  if (!d) return;
  const meta = SEAL_META[d.seal];
  const isFresh = seed.freshDishIds.includes(d.id);
  sealEl.textContent = `${meta.symbol} ${meta.label}`;
  sealEl.className = `insp-seal seal-${d.seal}`;
  nameEl.textContent = isFresh ? `${d.name} (+25)` : d.name;
  ruleEl.textContent = d.ruleShort;
}

function renderHeader(): void {
  const critic = CRITIC_BY_ID.get(seed.criticRuleId);
  $('hdr-day').textContent = `OMAKASE #${seed.dayNumber}`;
  $('hdr-critic').textContent = critic ? `${critic.name} · ${critic.shortTag}` : 'Daily Counter';

  const votedPill = $('hdr-voted-pill');
  if (votedByCommunity) {
    votedPill.textContent = typeof votePct === 'number' ? `★ PICK ${votePct}%` : '★ PICK';
    votedPill.classList.remove('hidden');
  } else {
    votedPill.classList.add('hidden');
  }

  const activeGlazeId = replayMenu ? replayMenu.submission.glazeId : glazeId;
  const g = GLAZES[activeGlazeId] ?? GLAZES[0]!;
  $('glaze-pill-label').textContent = `${g.name} · ${g.badge}`;
  const isLockedGlaze = glazeLocked && !isReplayMode;
  const glazePill = $('btn-glaze-pill');
  glazePill.classList.toggle('locked', isLockedGlaze);
  glazePill.classList.toggle(
    'choose-hint',
    !isLockedGlaze && !isReplayMode && currentCourse === 1 && placements.length === 0
  );
  $('glaze-pill-icon').innerHTML = isLockedGlaze ? iconLock(10) : '✦';
  $('glaze-pill-caret').classList.toggle('hidden', isLockedGlaze || isReplayMode);

  const finishedBoard = lastEvaluation !== null && !isReplayMode && placements.length === 9;
  const pills = $('course-pills').querySelectorAll<HTMLElement>('.cpill');
  pills.forEach((p) => {
    const c = Number(p.dataset.c);
    p.classList.toggle('done', c < currentCourse || finishedBoard);
    p.classList.toggle('active', c === currentCourse && !finishedBoard);
  });

  const resBtn = $('btn-results');
  resBtn.innerHTML = iconLantern(true, 16);
  resBtn.classList.toggle('hidden', !lastEvaluation && !savedOfficialEval);
  $('btn-mute').innerHTML = iconSound(kyotoAudio.isMuted(), 16);

  const targetsEl = $('help-targets');
  targetsEl.innerHTML = '';
  const lbl = document.createElement('strong');
  lbl.textContent = 'Lantern Targets:';
  targetsEl.appendChild(lbl);
  for (const [cnt, val] of [
    [1, seed.targets.apprentice],
    [2, seed.targets.sousChef],
    [3, seed.targets.itamae],
  ] as const) {
    const span = document.createElement('span');
    span.style.display = 'inline-flex';
    span.style.alignItems = 'center';
    span.style.gap = '2px';
    const icons = document.createElement('span');
    icons.innerHTML = Array.from({ length: cnt }, () => iconLantern(true, 12)).join('');
    const num = document.createElement('span');
    num.textContent = val.toLocaleString('en-US');
    span.append(icons, num);
    targetsEl.appendChild(span);
  }
}

function getSlotCenter(slot: number): { x: number; y: number } {
  const r = Math.floor(slot / 3);
  const c = slot % 3;
  return { x: 50 + c * 100, y: 50 + r * 100 };
}

function renderSynergyArcs(entries: readonly PlacementEntry[]): void {
  const svg = $('arc-overlay');
  const arcs = computeLivePreviewArcs(entries);
  if (arcs.length === 0) {
    svg.innerHTML = '';
    return;
  }

  const pairSet = new Set(arcs.map((a) => `${a.fromSlot}->${a.toSlot}`));

  svg.innerHTML = arcs
    .map((arc, i) => {
      const a = getSlotCenter(arc.fromSlot);
      const b = getSlotCenter(arc.toSlot);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const isVertical = Math.abs(dy) > Math.abs(dx);
      const hasReverse = pairSet.has(`${arc.toSlot}->${arc.fromSlot}`);
      const pillW = arc.label.length <= 2 ? 17 : arc.label.length >= 5 ? 34 : 28;
      const pillH = 13;

      let cx: number;
      let cy: number;
      let rawPx: number;
      let rawPy: number;

      if (isVertical) {
        const col = arc.fromSlot % 3;
        const lowerSlot = Math.max(arc.fromSlot, arc.toSlot);
        const lowerIsBonus = lowerSlot === seed.bonusSlot;

        if (hasReverse && dy < 0) {
          // Bidirectional upward arc curves right; pill sits cleanly below lower-cell top-right C1-C3 badge in empty lacquer corner
          cx = col * 100 + 80;
          cy = my;
          rawPx = col * 100 + 82;
          rawPy = my + 26;
        } else if (lowerIsBonus) {
          // Lower cell has top-left ★×1.5 and top-right course pin — center pill cleanly in the 34px gap between them
          cx = col * 100 + 44;
          cy = my;
          rawPx = col * 100 + 50;
          rawPy = my + 4;
        } else {
          // Standard vertical arc curves left; pill sits in empty lower-cell top-left pocket below upper cell chip
          cx = col * 100 + 22;
          cy = my;
          rawPx = col * 100 + 21;
          rawPy = my + 4;
        }
      } else {
        // Opposite horizontal directions naturally get +1/-1 via (dx / len), separating bidirectional pairs by 28px
        const bend = hasReverse ? 14 : i % 2 === 0 ? 13 : -13;
        const len = Math.hypot(dx, dy) || 1;
        cx = mx - (dy / len) * bend;
        cy = my + (dx / len) * bend;
        rawPx = mx;
        rawPy = cy - 3;
      }

      const px = Math.max(pillW / 2 + 4, Math.min(300 - pillW / 2 - 4, rawPx));
      const py = Math.max(pillH / 2 + 4, Math.min(300 - pillH / 2 - 4, rawPy));

      return `
        <path class="syn-arc ${arc.tone}" d="M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}" />
        <rect class="syn-pill-bg" x="${px - pillW / 2}" y="${py - pillH / 2}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" />
        <text class="syn-pill-txt" x="${px}" y="${py}">${arc.label}</text>
      `;
    })
    .join('');
}

function getSynergyGhostSlots(active: readonly PlacementEntry[], candidateDishId: number): Set<number> {
  const result = new Set<number>();
  if (active.length === 0) return result;
  const occupied = new Set(active.map((p) => p.slot));
  for (let slot = 0; slot < 9; slot++) {
    if (occupied.has(slot)) continue;
    const hypothetical = [...active, { slot, dishId: candidateDishId, course: currentCourse }];
    const arcs = computeLivePreviewArcs(hypothetical);
    if (arcs.some((a) => a.fromSlot === slot || a.toSlot === slot)) {
      result.add(slot);
    }
  }
  return result;
}

function renderBoard(overrideEntries?: readonly PlacementEntry[]): void {
  const grid = $('lacquer-grid');
  const active = overrideEntries ?? placements;
  const bySlot = new Map(active.map((p) => [p.slot, p]));
  const finishedBoard = lastEvaluation !== null && !isReplayMode && placements.length === 9;
  const currentCount = active.filter((p) => p.course === currentCourse).length;
  const canPlaceMore =
    !isAnimating && !isSubmitting && !isReplayMode && !finishedBoard && currentCount < 3 && selectedDishId !== null;
  const synergySlots =
    canPlaceMore && selectedDishId !== null ? getSynergyGhostSlots(active, selectedDishId) : new Set<number>();

  grid.innerHTML = '';
  for (let slot = 0; slot < 9; slot++) {
    const entry = bySlot.get(slot);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tray-cell';
    btn.dataset.slot = String(slot);
    btn.setAttribute('role', 'gridcell');

    if (slot === seed.bonusSlot) btn.classList.add('bonus');
    if (entry) {
      const locked = entry.course < currentCourse || isReplayMode || finishedBoard;
      if (locked) btn.classList.add('locked');
      if (slot === lastPlacedSlot) btn.classList.add('just-placed');
      const dish = DISH_BY_ID.get(entry.dishId);
      btn.setAttribute('aria-label', `${dish?.name ?? 'Dish'} in well ${slot + 1}`);
      btn.innerHTML = `
        ${slot === seed.bonusSlot ? '<span class="cell-bonus-tag">★×1.5</span>' : ''}
        <span class="cell-course-pin${locked ? ' is-locked' : ''}">${locked ? iconLock(8) : ''}C${entry.course}</span>
        ${getDishSvg(entry.dishId)}
        <span class="cell-chip">${dish?.chip ?? ''}</span>
      `;
    } else {
      const hasGhostSynergy = synergySlots.has(slot);
      btn.setAttribute(
        'aria-label',
        hasGhostSynergy ? `Empty lacquer well ${slot + 1} (synergy match)` : `Empty lacquer well ${slot + 1}`
      );
      if (canPlaceMore) btn.classList.add(hasGhostSynergy ? 'synergy-target' : 'targetable');
      btn.innerHTML = `
        ${slot === seed.bonusSlot ? '<span class="cell-bonus-tag">★×1.5 GOLD</span>' : ''}
        ${hasGhostSynergy ? '<span class="cell-syn-hint" aria-hidden="true">✦</span>' : ''}
        <span class="cell-order-num">${slot + 1}</span>
      `;
    }

    btn.addEventListener('click', () => handleCellTap(slot));
    grid.appendChild(btn);
  }

  lastPlacedSlot = null;
  renderSynergyArcs(active);
}

function renderPantry(overrideEntries?: readonly PlacementEntry[]): void {
  const grid = $('pantry-grid');
  const active = overrideEntries ?? placements;
  const placedIds = new Set(active.map((p) => p.dishId));
  const freshSet = new Set<number>(seed.freshDishIds);
  const finishedBoard = lastEvaluation !== null && !isReplayMode && placements.length === 9;
  grid.innerHTML = '';

  for (const dish of DISHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pantry-btn';
    btn.dataset.seal = dish.seal;
    if (placedIds.has(dish.id)) btn.classList.add('placed');
    if (!isReplayMode && !finishedBoard && selectedDishId === dish.id) btn.classList.add('selected');
    btn.setAttribute('aria-label', `${dish.name}: ${dish.ruleShort}`);

    btn.innerHTML = `
      ${freshSet.has(dish.id) ? '<span class="fresh-dot" title="Fresh Catch +25"></span>' : ''}
      ${getDishSvg(dish.id)}
      <span class="pantry-name">${dish.name}</span>
      <span class="pantry-chip">${dish.chip}</span>
    `;

    btn.addEventListener('click', () => {
      kyotoAudio.unlock();
      updateInspector(dish.id);
      if (isAnimating || isSubmitting || isReplayMode || finishedBoard) return;
      if (placedIds.has(dish.id)) {
        const idx = placements.findIndex((p) => p.dishId === dish.id && p.course === currentCourse);
        if (idx >= 0) {
          placements.splice(idx, 1);
          kyotoAudio.playRemove();
          selectedDishId = dish.id;
          renderAll();
        }
        return;
      }
      selectedDishId = selectedDishId === dish.id ? null : dish.id;
      kyotoAudio.playSelectTick();
      renderAll();
    });
    grid.appendChild(btn);
  }
}

function renderActionBar(): void {
  const currentCoursePlaced = placements.filter((p) => p.course === currentCourse).length;
  const finishedBoard = lastEvaluation !== null && !isReplayMode && placements.length === 9;
  const serveBtn = $<HTMLButtonElement>('btn-serve');
  const serveLabel = $('serve-label');
  const undoBtn = $<HTMLButtonElement>('btn-undo');
  const glazeBtn = $<HTMLButtonElement>('btn-glaze');

  if (isReplayMode) {
    undoBtn.disabled = true;
    glazeBtn.disabled = true;
    if (replayCompleted) {
      serveBtn.disabled = false;
      serveBtn.classList.add('ready');
      serveLabel.textContent = 'PRACTICE THIS COUNTER →';
    } else {
      serveBtn.disabled = true;
      serveBtn.classList.remove('ready');
      serveLabel.textContent = 'REPLAYING CASCADE…';
    }
    return;
  }

  if (isSubmitting) {
    undoBtn.disabled = true;
    glazeBtn.disabled = true;
    serveBtn.disabled = true;
    serveBtn.classList.remove('ready');
    serveLabel.textContent = 'SERVING GRAND TASTING…';
    return;
  }

  if (isAnimating) {
    undoBtn.disabled = true;
    glazeBtn.disabled = true;
    serveBtn.disabled = true;
    serveBtn.classList.remove('ready');
    serveLabel.textContent = `TASTING COURSE ${currentCourse}…`;
    return;
  }

  if (finishedBoard) {
    undoBtn.disabled = true;
    glazeBtn.disabled = true;
    serveBtn.disabled = false;
    serveBtn.classList.add('ready');
    serveLabel.textContent = 'VIEW RESULTS & REPLAYS →';
    return;
  }

  undoBtn.disabled = currentCoursePlaced === 0;
  glazeBtn.disabled = glazeLocked;

  if (currentCoursePlaced === 3) {
    serveBtn.disabled = false;
    serveBtn.classList.add('ready');
    serveLabel.textContent =
      currentCourse === 3 ? 'SERVE GRAND TASTING →' : `SERVE COURSE ${currentCourse} →`;
  } else {
    serveBtn.disabled = true;
    serveBtn.classList.remove('ready');
    const need = 3 - currentCoursePlaced;
    serveLabel.textContent = `PLACE ${need} MORE FOR COURSE ${currentCourse}`;
  }
}

function renderAll(): void {
  renderHeader();
  renderBoard();
  renderPantry();
  renderActionBar();
  updateLiveDraftOdometer();
}

function handleCellTap(slot: number): void {
  kyotoAudio.unlock();
  if (isAnimating) {
    skipRequested = true;
    return;
  }
  if (isSubmitting || isReplayMode) return;

  const finishedBoard = lastEvaluation !== null && placements.length === 9;
  const existingIdx = placements.findIndex((p) => p.slot === slot);
  if (existingIdx >= 0) {
    const existing = placements[existingIdx]!;
    updateInspector(existing.dishId);
    if (finishedBoard) {
      showToast('Counter complete — tap Practice to cook a fresh run!');
      return;
    }
    if (existing.course < currentCourse) {
      showToast(`Locked in Course ${existing.course}`);
      return;
    }
    // Tap current-course placed dish: swap if another dish selected, else return to pantry
    if (selectedDishId !== null && !placements.some((p) => p.dishId === selectedDishId)) {
      placements[existingIdx] = { slot, dishId: selectedDishId, course: currentCourse };
      lastPlacedSlot = slot;
      kyotoAudio.playPlace();
      selectedDishId = null;
    } else {
      const removed = placements.splice(existingIdx, 1)[0]!;
      kyotoAudio.playRemove();
      selectedDishId = removed.dishId;
    }
    renderAll();
    return;
  }

  if (finishedBoard) return;

  const curCount = placements.filter((p) => p.course === currentCourse).length;
  if (curCount >= 3) {
    showToast(`Course ${currentCourse} ready — tap SERVE!`);
    return;
  }

  // Never auto-place Otoro when nothing is selected! Inspect the tapped lacquer well instead.
  if (selectedDishId === null) {
    if (slot === seed.bonusSlot) {
      updateInspector(null, {
        badge: '×1.5 GOLD',
        badgeCls: 'seal-gold',
        name: `Gold Well #${slot + 1}`,
        rule: 'Multiplies base Flavor by ×1.5! Select a dish below first.',
      });
    } else {
      updateInspector(null, {
        badge: `WELL #${slot + 1}`,
        badgeCls: 'seal-gold',
        name: `Order ${slot + 1} of 9`,
        rule: 'Tap any dish in Daily Catch below, then tap here to place it.',
      });
    }
    return;
  }

  if (placements.some((p) => p.dishId === selectedDishId)) return;
  placements.push({ slot, dishId: selectedDishId, course: currentCourse });
  lastPlacedSlot = slot;
  kyotoAudio.playPlace();
  updateInspector(selectedDishId);
  selectedDishId = null;
  renderAll();
}

function spawnCascadeFx(step: CascadeStep): void {
  const fx = $('fx-layer');
  const pos = getSlotCenter(step.slot);
  const col = step.slot % 3;
  const leftPct = (pos.x / 300) * 100;
  const topPct = (pos.y / 300) * 100;

  const pop = document.createElement('div');
  const edgeCls = col === 0 ? ' edge-left' : col === 2 ? ' edge-right' : '';
  pop.className = `fx-pop${edgeCls}${step.kind === 'multiply' ? ' multiply' : step.isEncore ? ' encore' : ''}`;
  if (col === 0) {
    pop.style.left = '2%';
  } else if (col === 2) {
    pop.style.left = '98%';
  } else {
    pop.style.left = `${leftPct}%`;
  }
  // Vertically stagger concurrent bursts on the same slot so overlapping CascadeSteps never collide
  const stackIdx = activeSlotPopCounts.get(step.slot) ?? 0;
  activeSlotPopCounts.set(step.slot, stackIdx + 1);
  const yOffset = (step.kind === 'multiply' ? -10 : step.isEncore ? -6 : 0) - (stackIdx % 3) * 12;
  pop.style.top = `${Math.max(8, topPct + yOffset)}%`;
  pop.textContent = step.label;
  fx.appendChild(pop);
  window.setTimeout(() => {
    pop.remove();
    const cur = activeSlotPopCounts.get(step.slot) ?? 1;
    if (cur <= 1) activeSlotPopCounts.delete(step.slot);
    else activeSlotPopCounts.set(step.slot, cur - 1);
  }, 800);

  if (step.kind === 'multiply' || step.isEncore) {
    const count = step.kind === 'multiply' ? 8 : 5;
    for (let i = 0; i < count; i++) {
      const sp = document.createElement('div');
      sp.className = 'fx-spark';
      sp.style.left = `${leftPct}%`;
      sp.style.top = `${topPct}%`;
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = 24 + Math.random() * 22;
      sp.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      sp.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      fx.appendChild(sp);
      window.setTimeout(() => sp.remove(), 540);
    }
    if (step.kind === 'multiply') {
      const frame = $('tray-frame');
      frame.classList.remove('shake');
      void frame.offsetWidth;
      frame.classList.add('shake');
    }
  }
}

async function animateCascadeSteps(
  steps: readonly CascadeStep[],
  baseTotalBeforeCourse: number,
  finalCourseScore: number,
  token: number,
  courseNum: CourseNumber = currentCourse
): Promise<boolean> {
  isAnimating = true;
  skipRequested = false;
  $('skip-hint').classList.remove('hidden');
  renderActionBar();

  const cells = Array.from($('lacquer-grid').querySelectorAll<HTMLElement>('.tray-cell'));
  let soundIdx = 0;

  for (const step of steps) {
    if (token !== animationToken) return false;
    if (skipRequested) break;
    const cell = cells[step.slot];
    if (cell) {
      const cls = step.isEncore ? 'encore-firing' : 'firing';
      cell.classList.add(cls);
      window.setTimeout(() => cell.classList.remove(cls), 210);
    }

    spawnCascadeFx(step);
    kyotoAudio.playCascadeHit(soundIdx++, step.kind);
    const liveCourseVal = Math.round((step.runningFlavor * step.runningHarmonyTenths) / 10);
    setOdometer(
      step.runningFlavor,
      step.runningHarmonyTenths,
      baseTotalBeforeCourse + liveCourseVal,
      true,
      false,
      courseNum
    );

    const delayMs = step.kind === 'multiply' ? 245 : step.isEncore ? 175 : 130;
    await new Promise((r) => window.setTimeout(r, delayMs));
  }

  if (token !== animationToken) return false;

  const last = steps[steps.length - 1];
  setOdometer(
    last?.runningFlavor ?? 0,
    last?.runningHarmonyTenths ?? 10,
    baseTotalBeforeCourse + finalCourseScore,
    true,
    false,
    courseNum
  );
  $('skip-hint').classList.add('hidden');
  isAnimating = false;
  return true;
}

async function handleServeCourse(): Promise<void> {
  kyotoAudio.unlock();
  if (isReplayMode) {
    if (replayCompleted) {
      exitReplayMode(false);
      startFreshPractice();
    }
    return;
  }
  const finishedBoard = lastEvaluation !== null && placements.length === 9;
  if (finishedBoard) {
    openResultsModal();
    return;
  }
  if (isAnimating || isSubmitting) return;
  const curCount = placements.filter((p) => p.course === currentCourse).length;
  if (curCount !== 3) return;

  kyotoAudio.playServeClap();
  if (!isPracticeRun) {
    journeys.courseServed(currentCourse);
  }
  // Lock Finishing Glaze permanently once Course 1 serves (prevents retroactive C1/C2 score drift!)
  glazeLocked = true;

  if (currentCourse < 3) {
    const token = ++animationToken;
    const servedCourse = currentCourse;
    const courseEval = evaluateCourse(placements, servedCourse, glazeId, seed);
    const completed = await animateCascadeSteps(
      courseEval.steps,
      runningTotalScore,
      courseEval.courseScore,
      token,
      servedCourse
    );
    if (!completed) return;
    runningTotalScore += courseEval.courseScore;
    currentCourse = (currentCourse + 1) as CourseNumber;
    renderAll();
    showToast(`Course ${servedCourse} locked (+${courseEval.courseScore.toLocaleString('en-US')})!`);
    return;
  }

  // Final Course 3 -> Synchronous submission guard prevents mobile double-tap races!
  isSubmitting = true;
  renderActionBar();

  const submission: OmakaseSubmission = { placements: [...placements], glazeId };
  let evalResult = evaluateOmakase(submission, seed);
  let rankedSaved = false;

  try {
    if (!isOfflinePreview) {
      const res = await fetch('/api/serve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submission }),
      });
      if (!res.ok) {
        isSubmitting = false;
        renderActionBar();
        showToast('Could not submit service — tap Serve again to retry.');
        return;
      }
      const data = (await res.json()) as ServeApiResponse;
      evalResult = data.evaluation;
      rankedSaved = data.rankedSaved;
      isGuest = data.isGuest;
      streak = data.streak;
      chefsServed = data.chefsServed;
      lastRank = data.rank;
      lastTopPct = data.topPct ?? null;
      showcase = data.showcase;
      if (data.leaderboard) leaderboard = data.leaderboard;
      if (rankedSaved) {
        hasRankedRun = true;
        rankedScore = evalResult.totalScore;
        savedOfficialEval = evalResult;
        savedOfficialGlazeId = glazeId;
      }
    } else {
      rankedSaved = !hasRankedRun;
      if (rankedSaved) {
        hasRankedRun = true;
        rankedScore = evalResult.totalScore;
        savedOfficialEval = evalResult;
        savedOfficialGlazeId = glazeId;
      }
      chefsServed = Math.max(1, chefsServed);
      streak = {
        current: Math.max(1, streak.current),
        best: Math.max(1, streak.best),
        lastDate: seed.date,
      };
      if (rankedSaved) {
        leaderboard = [
          {
            rank: 1,
            authorLabel: username ? `u/${username}` : 'You (Preview)',
            score: evalResult.totalScore,
            lanterns: evalResult.lanterns,
            archetypeName: evalResult.archetypeName,
            isSelf: true,
            isHouseSensei: false,
          },
          ...buildFallbackLeaderboard(seed),
        ]
          .sort((a, b) => b.score - a.score)
          .map((e, idx) => ({ ...e, rank: idx + 1 }));
      }
    }
  } catch {
    if (!isOfflinePreview) {
      isSubmitting = false;
      renderActionBar();
      showToast('Network error submitting service — tap Serve to retry.');
      return;
    }
  }

  isSubmitting = false;
  const token = ++animationToken;
  const c3 = evalResult.courses[2];
  const priorCoursesScore = evalResult.courses[0].courseScore + evalResult.courses[1].courseScore;
  const completed = await animateCascadeSteps(c3.steps, priorCoursesScore, c3.courseScore, token, 3);
  if (!completed) return;

  runningTotalScore = evalResult.totalScore;
  lastEvaluation = evalResult;
  lastRankedSaved = rankedSaved;

  kyotoAudio.playFinale(evalResult.lanterns);
  if (!isPracticeRun) {
    journeys.finish(evalResult.lanterns >= 1, evalResult.totalScore);
  }
  renderAll();
  openResultsModal();
}

function syncShareButtonState(ev: OmakaseEvaluation, isOfficialView: boolean): void {
  const shareBtn = $<HTMLButtonElement>('btn-share-reddit');
  const disclosure = $('share-disclosure');
  const userLabel = username ? `u/${username}` : 'your account';

  if (isGuest) {
    shareBtn.textContent = 'Sign in to Share';
    shareBtn.disabled = true;
    disclosure.textContent = 'Sign in to Reddit to reply with your spoiler-free receipt and join the daily leaderboard.';
  } else if (alreadyShared) {
    shareBtn.textContent = 'Receipt Shared ✓';
    shareBtn.disabled = true;
    disclosure.textContent = 'Your official daily receipt has been posted under today’s pinned score thread.';
  } else if (!isOfficialView && rankedScore !== null && rankedScore !== ev.totalScore) {
    shareBtn.textContent = `Share Official (${rankedScore.toLocaleString('en-US')})`;
    shareBtn.disabled = false;
    disclosure.textContent = `Replies with your official ranked daily service (${rankedScore.toLocaleString('en-US')} pts) under today’s pinned comment as ${userLabel}.`;
  } else {
    shareBtn.textContent = username ? `Share as u/${username}` : 'Share to Thread';
    shareBtn.disabled = false;
    disclosure.textContent = `Replies with your spoiler-free 3×3 seal grid under today’s pinned score comment as ${userLabel}.`;
  }
}

function openResultsModal(useSavedOfficial = false): void {
  const ev = useSavedOfficial
    ? (savedOfficialEval ?? lastEvaluation)
    : (lastEvaluation ?? savedOfficialEval);
  if (!ev) return;

  const isOfficialView =
    (useSavedOfficial && savedOfficialEval !== null) ||
    (lastEvaluation === null && savedOfficialEval !== null) ||
    (!isGuest && lastRankedSaved);
  const resGlazeId =
    ev === savedOfficialEval && savedOfficialEval !== lastEvaluation ? savedOfficialGlazeId : glazeId;

  activeResultsEval = ev;
  activeResultsGlazeId = resGlazeId;
  activeResultsIsOfficial = isOfficialView;

  $('res-mode-badge').textContent =
    isPracticeRun && !useSavedOfficial
      ? 'PRACTICE TASTING'
      : isGuest
        ? 'GUEST TASTING (SIGN IN TO RANK)'
        : isOfficialView
          ? 'OFFICIAL DAILY SERVICE LOCKED'
          : 'PRACTICE TASTING';
  $('res-title').textContent = ev.rankTitle;
  $('res-lanterns').innerHTML = iconLanternRow(ev.lanterns, 28);
  $('res-score').textContent = `${ev.totalScore.toLocaleString('en-US')} pts`;
  $('res-archetype').textContent = `${ev.archetypeName} · ${(GLAZES[resGlazeId] ?? GLAZES[0]!).name}`;
  $('res-courses').textContent = `C1: ${ev.courses[0].courseScore.toLocaleString('en-US')} · C2: ${ev.courses[1].courseScore.toLocaleString('en-US')} · C3: ${ev.courses[2].courseScore.toLocaleString('en-US')}`;

  const rankPrefix = isOfficialView ? 'Rank' : 'Official Rank';
  const rankPart = lastRank
    ? `${rankPrefix} #${lastRank} of ${chefsServed}${lastTopPct ? ` (Top ${lastTopPct}%)` : ''}`
    : `${chefsServed} ${chefsServed === 1 ? 'chef' : 'chefs'} served today`;
  $('res-stats').textContent = isGuest
    ? `${rankPart} · Sign in on Reddit to save streak & rank`
    : `Streak ${streak.current}d · ${rankPart}`;

  syncShareButtonState(ev, isOfficialView);
  renderShowcaseList();
  renderLeaderboardList();
  renderVoteList();
  $('results-modal').classList.remove('hidden');
}

/** Strict XSS-safe DOM construction (ZERO innerHTML with server-sourced strings!). */
function renderShowcaseList(): void {
  const list = $('showcase-list');
  list.innerHTML = '';

  for (const item of showcase) {
    const row = document.createElement('div');
    row.className = 'show-row';

    const info = document.createElement('div');
    info.className = 'show-info';

    const author = document.createElement('span');
    author.className = 'show-author';
    const lanternSpan = document.createElement('span');
    lanternSpan.className = 'show-lanterns';
    lanternSpan.innerHTML = iconLanternRow(item.lanterns, 12);
    const authorText = document.createElement('span');
    authorText.textContent = item.authorLabel;
    author.append(lanternSpan, authorText);

    const arch = document.createElement('span');
    arch.className = 'show-arch';
    const archName = document.createTextNode(`${item.archetypeName} · `);
    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'show-score';
    scoreSpan.textContent = item.score.toLocaleString('en-US');
    arch.append(archName, scoreSpan);

    info.append(author, arch);

    const btns = document.createElement('div');
    btns.className = 'show-btns';

    const watchBtn = document.createElement('button');
    watchBtn.type = 'button';
    watchBtn.className = 'watch-btn';
    watchBtn.textContent = '▶ Watch';
    watchBtn.addEventListener('click', () => {
      void watchShowcaseReplay(item);
    });

    const nodBtn = document.createElement('button');
    nodBtn.type = 'button';
    nodBtn.className = 'nod-btn';
    const flameHolder = document.createElement('span');
    flameHolder.innerHTML = iconFlame(13);
    const nodCountSpan = document.createElement('span');
    nodCountSpan.textContent = String(item.nods);
    nodBtn.append(flameHolder, nodCountSpan);

    nodBtn.addEventListener('click', async () => {
      kyotoAudio.unlock();
      if (isGuest && !isOfflinePreview) {
        showToast('Sign in to give a Chef’s Nod');
        return;
      }
      if (isOfflinePreview) {
        item.nods += 1;
        nodCountSpan.textContent = String(item.nods);
        showToast('Chef’s Nod given!');
        return;
      }
      try {
        const r = await fetch('/api/nod', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ menuId: item.id }),
        });
        if (r.ok) {
          const d = (await r.json()) as { nods: number; alreadyNodded: boolean };
          item.nods = d.nods;
          nodCountSpan.textContent = String(d.nods);
          showToast(d.alreadyNodded ? 'Already nodded this menu' : 'Chef’s Nod sent!');
        } else {
          const err = (await r.json().catch(() => null)) as { error?: string } | null;
          showToast(err?.error ?? 'Could not send nod right now');
        }
      } catch {
        showToast('Could not send nod right now');
      }
    });

    btns.append(watchBtn, nodBtn);
    row.append(info, btns);
    list.appendChild(row);
  }
}

/** Strict XSS-safe Top-10 Daily Leaderboard renderer (ZERO innerHTML with server strings!). */
function renderLeaderboardList(): void {
  const list = $('leaderboard-list');
  const note = $('lb-note');
  list.innerHTML = '';

  const rows = leaderboard.length > 0 ? leaderboard : buildFallbackLeaderboard(seed);
  const onlySenseis = rows.every((r) => r.isHouseSensei);
  const hasMixedPreview = isOfflinePreview && rows.some((r) => r.isHouseSensei);
  note.textContent = onlySenseis
    ? 'Be the first chef on today’s official subreddit leaderboard! Showing official House Sensei benchmarks.'
    : hasMixedPreview
      ? 'Local preview: official House Sensei benchmarks alongside your locked first run (tap any ▶ row to watch!).'
      : rows.length === 1
        ? `Today’s #1 ranked subreddit chef (${chefsServed} served today · first official service locks rank).`
        : `Today’s Top ${rows.length} ranked subreddit chefs (${chefsServed} served today · first official service locks rank).`;

  for (const entry of rows) {
    const watchMatch = showcase.find(
      (s) =>
        s.authorLabel === entry.authorLabel &&
        s.score === entry.score &&
        s.archetypeName === entry.archetypeName &&
        s.isHouseSensei === entry.isHouseSensei
    );
    const row = document.createElement('div');
    row.className = `lb-row${entry.isSelf ? ' is-self' : ''}${watchMatch ? ' is-watchable' : ''}`;
    if (watchMatch) {
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.title = `Watch ${entry.authorLabel}'s live Course 3 cascade`;
      const triggerWatch = (): void => {
        void watchShowcaseReplay(watchMatch);
      };
      row.addEventListener('click', triggerWatch);
      row.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          triggerWatch();
        }
      });
    }

    const left = document.createElement('div');
    left.className = 'lb-left';

    const rankEl = document.createElement('span');
    rankEl.className = `lb-rank${entry.rank <= 3 ? ` top-${entry.rank}` : ''}`;
    rankEl.textContent = `#${entry.rank}`;

    const meta = document.createElement('div');
    meta.className = 'lb-meta';

    const authorRow = document.createElement('div');
    authorRow.className = 'lb-author-row';
    const authorEl = document.createElement('span');
    authorEl.className = 'lb-author';
    authorEl.textContent = entry.authorLabel;
    authorRow.appendChild(authorEl);

    if (entry.isSelf) {
      const youTag = document.createElement('span');
      youTag.className = 'lb-tag';
      youTag.textContent = 'YOU';
      authorRow.appendChild(youTag);
    } else if (entry.isHouseSensei) {
      const sTag = document.createElement('span');
      sTag.className = 'lb-tag';
      sTag.textContent = 'SENSEI';
      authorRow.appendChild(sTag);
    }

    const archEl = document.createElement('span');
    archEl.className = 'lb-arch';
    archEl.textContent = entry.archetypeName;
    meta.append(authorRow, archEl);
    left.append(rankEl, meta);

    const right = document.createElement('div');
    right.className = 'lb-right';
    const lanterns = document.createElement('span');
    lanterns.className = 'show-lanterns';
    lanterns.innerHTML = iconLanternRow(entry.lanterns, 11);
    const scoreEl = document.createElement('span');
    scoreEl.className = 'lb-score';
    scoreEl.textContent = entry.score.toLocaleString('en-US');
    right.append(lanterns, scoreEl);
    if (watchMatch) {
      const playChip = document.createElement('span');
      playChip.className = 'lb-play-chip';
      playChip.textContent = '▶';
      right.appendChild(playChip);
    }

    row.append(left, right);
    list.appendChild(row);
  }
}

async function watchShowcaseReplay(item: ShowcaseMenu): Promise<void> {
  kyotoAudio.unlock();
  hideToast();
  journeys.showcaseReplayed();
  $('results-modal').classList.add('hidden');

  const token = ++animationToken;
  isReplayMode = true;
  replayCompleted = false;
  replayMenu = item;

  const replayGlaze = GLAZES[item.submission.glazeId] ?? GLAZES[0]!;
  $('replay-label').textContent = `Replaying ${item.authorLabel} (${item.score.toLocaleString('en-US')} pts)`;
  $('replay-banner').classList.remove('hidden');
  updateInspector(null, {
    badge: 'REPLAY',
    badgeCls: 'seal-gold',
    name: item.archetypeName,
    rule: `Glaze: ${replayGlaze.name} (${replayGlaze.badge})`,
  });

  const ev = evaluateOmakase(item.submission, seed);
  const c3 = ev.courses[2];
  const prior = ev.courses[0].courseScore + ev.courses[1].courseScore;

  renderHeader();
  renderBoard(item.submission.placements);
  renderPantry(item.submission.placements);
  renderActionBar();
  kyotoAudio.playServeClap();

  const completed = await animateCascadeSteps(c3.steps, prior, c3.courseScore, token, 3);
  if (!completed || token !== animationToken || !isReplayMode) return;

  replayCompleted = true;
  renderActionBar();
  kyotoAudio.playFinale(ev.lanterns);
}

function exitReplayMode(reopenResults = true): void {
  animationToken++;
  isReplayMode = false;
  replayCompleted = false;
  replayMenu = null;
  isAnimating = false;
  skipRequested = true;
  $('fx-layer').innerHTML = '';
  activeSlotPopCounts.clear();
  $('skip-hint').classList.add('hidden');
  $('replay-banner').classList.add('hidden');
  updateInspector(null);
  renderAll();
  if (reopenResults && (lastEvaluation || savedOfficialEval)) openResultsModal();
}

function getVotingClosedCopy(): string {
  if (votingClosedReason === 'next_open') {
    return 'Tomorrow’s counter is already live — voting for tomorrow is closed.';
  }
  if (votingClosedReason === 'test') {
    return 'Voting is disabled on extra moderator test counters.';
  }
  return 'Voting is closed on archived counters — return to today’s live counter to vote for tomorrow’s Craving.';
}

function renderVoteList(): void {
  const list = $('vote-list');
  const note = $('vote-note');
  list.innerHTML = '';
  note.textContent = votingOpen
    ? 'Vote on tomorrow’s UTC Daily Critic Craving — the winning modifier shapes tomorrow’s scheduled post!'
    : getVotingClosedCopy();

  const totalVotes = seed.voteOptionIds.reduce(
    (acc, id) => acc + (tomorrowVotes.counts[id] ?? 0),
    0
  );

  for (const ruleId of seed.voteOptionIds) {
    const def = CRITIC_BY_ID.get(ruleId);
    if (!def) continue;
    const count = tomorrowVotes.counts[ruleId] ?? 0;
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vote-btn${tomorrowVotes.userVote === ruleId ? ' voted' : ''}`;
    btn.disabled = !votingOpen;

    const fill = document.createElement('div');
    fill.className = 'vote-fill';
    fill.style.width = `${pct}%`;

    const top = document.createElement('div');
    top.className = 'vote-top';
    const left = document.createElement('span');
    left.textContent = `${def.name} (${def.shortTag})`;
    const right = document.createElement('span');
    right.textContent = `${count} ${count === 1 ? 'vote' : 'votes'}${totalVotes > 0 ? ` · ${pct}%` : ''}`;
    top.append(left, right);

    const desc = document.createElement('div');
    desc.className = 'vote-desc';
    desc.textContent = def.ruleShort;

    btn.append(fill, top, desc);

    btn.addEventListener('click', async () => {
      kyotoAudio.unlock();
      if (!votingOpen) {
        showToast(getVotingClosedCopy());
        return;
      }
      if (isGuest && !isOfflinePreview) {
        showToast('Sign in to vote for tomorrow’s Craving');
        return;
      }
      if (isOfflinePreview) {
        if (tomorrowVotes.userVote !== null) {
          showToast('Vote already recorded for tomorrow');
          return;
        }
        tomorrowVotes.userVote = ruleId;
        tomorrowVotes.counts[ruleId] = (tomorrowVotes.counts[ruleId] ?? 0) + 1;
        renderVoteList();
        showToast(`Voted for ${def.name}!`);
        return;
      }
      try {
        const r = await fetch('/api/vote-tomorrow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ruleId }),
        });
        if (r.ok) {
          const d = (await r.json()) as {
            alreadyVoted: boolean;
            tomorrowVotes: { counts: Record<number, number>; userVote: number | null };
          };
          tomorrowVotes = d.tomorrowVotes;
          journeys.voteCast();
          renderVoteList();
          showToast(d.alreadyVoted ? 'Vote already cast for tomorrow' : `Voted for ${def.name}!`);
        } else {
          const err = (await r.json().catch(() => null)) as { error?: string } | null;
          showToast(err?.error ?? 'Could not submit vote right now');
        }
      } catch {
        showToast('Could not submit vote right now');
      }
    });

    list.appendChild(btn);
  }
}

function openGlazeModal(): void {
  if (isAnimating || isSubmitting || isReplayMode) return;
  if (glazeLocked) {
    showToast('Glaze locks once Course 1 is served — switch anytime on Practice!');
    return;
  }
  const list = $('glaze-options');
  list.innerHTML = '';
  for (const g of GLAZES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `glaze-opt-btn${g.id === glazeId ? ' selected' : ''}`;

    const top = document.createElement('div');
    top.className = 'vote-top';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `✦ ${g.name}`;
    const badgeSpan = document.createElement('span');
    badgeSpan.textContent = g.badge;
    top.append(nameSpan, badgeSpan);

    const desc = document.createElement('div');
    desc.className = 'vote-desc';
    desc.textContent = g.ruleShort;

    btn.append(top, desc);
    btn.addEventListener('click', () => {
      kyotoAudio.unlock();
      glazeId = g.id;
      kyotoAudio.playPlace();
      $('glaze-modal').classList.add('hidden');
      renderAll();
      showToast(`Glaze: ${g.name}`);
    });
    list.appendChild(btn);
  }
  $('glaze-modal').classList.remove('hidden');
}

function startFreshPractice(): void {
  animationToken++;
  isReplayMode = false;
  replayCompleted = false;
  replayMenu = null;
  isAnimating = false;
  isSubmitting = false;
  glazeLocked = false;
  isPracticeRun = true;
  currentCourse = 1;
  placements = [];
  selectedDishId = null;
  lastPlacedSlot = null;
  runningTotalScore = 0;
  lastEvaluation = null;
  lastRankedSaved = false;
  $('fx-layer').innerHTML = '';
  activeSlotPopCounts.clear();
  $('skip-hint').classList.add('hidden');
  $('replay-banner').classList.add('hidden');
  $('results-modal').classList.add('hidden');
  updateInspector(null);
  renderAll();
  showToast('Practice counter ready — choose any Glaze & experiment!');
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to sandboxed iframe execCommand fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function wireEvents(): void {
  $('btn-undo').addEventListener('click', () => {
    kyotoAudio.unlock();
    if (isAnimating || isSubmitting || isReplayMode) return;
    for (let i = placements.length - 1; i >= 0; i--) {
      if (placements[i]?.course === currentCourse) {
        const removed = placements.splice(i, 1)[0]!;
        selectedDishId = removed.dishId;
        kyotoAudio.playRemove();
        renderAll();
        return;
      }
    }
    showToast('Nothing placed in current Course yet');
  });

  $('btn-glaze').addEventListener('click', () => {
    kyotoAudio.unlock();
    openGlazeModal();
  });
  $('btn-glaze-pill').addEventListener('click', () => {
    kyotoAudio.unlock();
    openGlazeModal();
  });
  $('btn-close-glaze').addEventListener('click', () => $('glaze-modal').classList.add('hidden'));

  $('btn-serve').addEventListener('click', () => {
    void handleServeCourse();
  });

  $('btn-mute').addEventListener('click', () => {
    kyotoAudio.unlock();
    const muted = kyotoAudio.toggleMute();
    $('btn-mute').innerHTML = iconSound(muted, 16);
    showToast(muted ? 'Sound muted' : 'Kyoto audio enabled');
  });

  $('btn-help').addEventListener('click', () => {
    kyotoAudio.unlock();
    $('help-modal').classList.remove('hidden');
  });
  $('btn-close-help').addEventListener('click', () => $('help-modal').classList.add('hidden'));

  $('btn-results').addEventListener('click', () => {
    kyotoAudio.unlock();
    if (isReplayMode) {
      exitReplayMode(true);
      return;
    }
    if (lastEvaluation) {
      openResultsModal(false);
    } else if (savedOfficialEval) {
      openResultsModal(true);
    }
  });
  $('btn-close-results').addEventListener('click', () => $('results-modal').classList.add('hidden'));
  $('btn-exit-replay').addEventListener('click', () => exitReplayMode(true));
  $('btn-practice').addEventListener('click', () => startFreshPractice());

  const activateTab = (tab: 'showcase' | 'leaderboard' | 'vote'): void => {
    $('tab-showcase').classList.toggle('active', tab === 'showcase');
    $('tab-leaderboard').classList.toggle('active', tab === 'leaderboard');
    $('tab-vote').classList.toggle('active', tab === 'vote');
    $('panel-showcase').classList.toggle('hidden', tab !== 'showcase');
    $('panel-leaderboard').classList.toggle('hidden', tab !== 'leaderboard');
    $('panel-vote').classList.toggle('hidden', tab !== 'vote');
  };

  $('tab-showcase').addEventListener('click', () => activateTab('showcase'));
  $('tab-leaderboard').addEventListener('click', () => activateTab('leaderboard'));
  $('tab-vote').addEventListener('click', () => activateTab('vote'));

  $('btn-copy-grid').addEventListener('click', async () => {
    const ev = activeResultsEval ?? lastEvaluation ?? savedOfficialEval;
    if (!ev) return;
    const critic = CRITIC_BY_ID.get(seed.criticRuleId);
    const g = GLAZES[activeResultsGlazeId] ?? GLAZES[0]!;
    const peakH = (getPeakHarmonyTenths(ev) / 10).toFixed(1);
    const lanterns = '🏮'.repeat(ev.lanterns) + '🌑'.repeat(3 - ev.lanterns);
    const modeTag = isGuest ? ' [Guest]' : !activeResultsIsOfficial ? ' [Practice]' : '';
    const clip = `OMAKASE #${seed.dayNumber}${modeTag} · ${critic?.name ?? 'Daily Counter'} — ${ev.totalScore.toLocaleString('en-US')} pts ${lanterns}\n${ev.archetypeName} · ${g.name} · Peak ×${peakH}\n${ev.sealGridText}`;
    const copied = await copyTextWithFallback(clip);
    showToast(copied ? 'Spoiler-free receipt copied!' : 'Copy unavailable in this browser');
  });

  $('btn-share-reddit').addEventListener('click', async () => {
    kyotoAudio.unlock();
    const btn = $<HTMLButtonElement>('btn-share-reddit');
    if (btn.disabled) return;
    if (isGuest) {
      showToast('Sign in to Reddit to share your receipt');
      return;
    }
    if (isOfflinePreview) {
      alreadyShared = true;
      btn.textContent = 'Receipt Shared ✓';
      btn.disabled = true;
      showToast('Preview: would post reply under pinned thread');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Posting…';
    const restoreBtn = (): void => {
      if (activeResultsEval) {
        syncShareButtonState(activeResultsEval, activeResultsIsOfficial);
      } else {
        btn.disabled = false;
        btn.textContent = username ? `Share as u/${username}` : 'Share to Thread';
      }
    };
    try {
      const r = await fetch('/api/share-score', { method: 'POST' });
      if (r.ok) {
        alreadyShared = true;
        journeys.sharedReceipt();
        btn.textContent = 'Receipt Shared ✓';
        showToast('Receipt posted under today’s pinned thread!');
      } else {
        restoreBtn();
        showToast('Could not post right now — try again');
      }
    } catch {
      restoreBtn();
      showToast('Network error — please try again');
    }
  });
}

async function fetchStateWithRetry(): Promise<StateApiResponse | null> {
  for (let attempt = 0; attempt < (isDevvitHost ? 2 : 1); attempt++) {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        return (await res.json()) as StateApiResponse;
      }
    } catch {
      // retry once on transient Devvit error
    }
    if (attempt === 0 && isDevvitHost) {
      await new Promise((r) => window.setTimeout(r, 350));
    }
  }
  return null;
}

async function bootstrap(): Promise<void> {
  // Mount shared SVG <defs> ONCE per document (prevents iOS Safari duplicate-ID fill drops!)
  $('svg-defs-host').innerHTML = getSharedDishDefsSvg();

  wireEvents();
  updateInspector(null);
  renderAll();

  const data = await fetchStateWithRetry();
  if (data) {
    isOfflinePreview = false;
    seed = data.seed;
    votedByCommunity = Boolean(data.votedByCommunity);
    votePct = data.votePct ?? null;
    isGuest = data.isGuest;
    username = data.username ?? null;
    chefsServed = data.chefsServed;
    streak = data.streak;
    lastRank = data.rank ?? null;
    lastTopPct = data.topPct ?? null;
    alreadyShared = data.alreadyShared;
    votingOpen = data.votingOpen !== false;
    votingClosedReason = data.votingClosedReason ?? null;
    tomorrowVotes = data.tomorrowVotes;
    showcase = data.showcase;
    leaderboard = data.leaderboard ?? buildFallbackLeaderboard(seed);

    if (data.savedBuild) {
      hasRankedRun = true;
      rankedScore = data.savedBuild.score;
      placements = [...data.savedBuild.submission.placements];
      glazeId = data.savedBuild.submission.glazeId;
      glazeLocked = true;
      currentCourse = 3;
      lastEvaluation = evaluateOmakase(data.savedBuild.submission, seed);
      savedOfficialEval = lastEvaluation;
      savedOfficialGlazeId = glazeId;
      lastRankedSaved = true;
      runningTotalScore = lastEvaluation.totalScore;
    }

    updateInspector(null);
    renderAll();
    if (lastEvaluation) {
      openResultsModal();
    } else {
      journeys.start();
    }
  } else if (isDevvitHost) {
    // NEVER hijack live Reddit players into fake offline preview mode!
    showToast('Connection hiccup loading daily counter — reopen post to sync.', 3500);
    showcase = buildHouseSenseiMenus(seed);
    leaderboard = buildFallbackLeaderboard(seed);
    renderAll();
  } else {
    // Standalone local browser preview mode
    isOfflinePreview = true;
    showcase = buildHouseSenseiMenus(seed);
    leaderboard = buildFallbackLeaderboard(seed);
    renderAll();
  }

  journeys.appReady();
}

void bootstrap();
