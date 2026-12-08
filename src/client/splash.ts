import { context, requestExpandedMode } from '@devvit/web/client';
import { CRITIC_BY_ID } from '../shared/catalog.ts';
import { buildDailySeed } from '../shared/engine.ts';
import { getDishSvg, getSharedDishDefsSvg } from './dishArt.ts';

interface SplashResponse {
  dayNumber: number;
  date: string;
  criticName: string;
  criticShort: string;
  votedByCommunity?: boolean;
  votePct?: number | null;
  chefsServed: number;
  streak: number;
  isGuest: boolean;
}

const PREVIEW_DISH_IDS = [11, 1, 7, 3, 0, 4, 5, 9, 10];
const isDevvitHost =
  typeof (globalThis as { devvit?: unknown }).devvit !== 'undefined' ||
  (typeof window !== 'undefined' && window.parent !== window);

function mountSharedDefs(): void {
  const host = document.getElementById('svg-defs-host');
  if (host) host.innerHTML = getSharedDishDefsSvg();
}

function renderMiniTray(bonusSlot: number): void {
  const grid = document.getElementById('mini-grid');
  if (!grid) return;
  grid.innerHTML = PREVIEW_DISH_IDS.map(
    (dishId, idx) =>
      `<div class="mini-cell${idx === bonusSlot ? ' bonus' : ''}">${getDishSvg(dishId)}</div>`
  ).join('');
}

function applyMetadata(data: SplashResponse, bonusSlot: number): void {
  const dayEl = document.getElementById('day-badge');
  const criticEl = document.getElementById('critic-name');
  const votedEl = document.getElementById('voted-badge');
  const liveEl = document.getElementById('live-meta');
  const streakEl = document.getElementById('streak-pill');

  if (dayEl) dayEl.textContent = `COUNTER #${data.dayNumber} · ${data.date}`;
  if (criticEl) {
    criticEl.textContent = data.criticShort
      ? `${data.criticName} · ${data.criticShort}`
      : data.criticName;
  }
  if (votedEl) {
    if (data.votedByCommunity) {
      votedEl.textContent =
        typeof data.votePct === 'number'
          ? `★ COMMUNITY PICK (${data.votePct}%)`
          : '★ COMMUNITY PICK';
      votedEl.classList.remove('hidden');
    } else {
      votedEl.classList.add('hidden');
    }
  }
  if (liveEl) {
    liveEl.textContent =
      data.chefsServed > 0
        ? `${data.chefsServed.toLocaleString('en-US')} ${data.chefsServed === 1 ? 'chef' : 'chefs'} served today · 3 locking courses`
        : 'Fresh counter open · 3 locking courses · 60–90 sec';
  }
  if (streakEl && data.streak > 0) {
    streakEl.textContent = `Streak ${data.streak}d`;
    streakEl.classList.remove('hidden');
  }
  renderMiniTray(bonusSlot);
}

mountSharedDefs();

// Synchronous click gesture -> Devvit requestExpandedMode (zero await before call!)
const openBtn = document.getElementById('open-counter-btn');
openBtn?.addEventListener('click', (event) => {
  if (!isDevvitHost) {
    window.location.href = './game.html';
    return;
  }
  try {
    const p = requestExpandedMode(event, 'game');
    void Promise.resolve(p).catch(() => {
      // Never cram expanded game.html into inline Reddit iframe on rejection
    });
  } catch {
    // Stay safely in inline card if bridge rejects an untrusted event
  }
});

// Hydrate Frame 0 immediately from context.postData (if on Reddit) or UTC date
let pd: Record<string, unknown> | undefined;
try {
  pd = (context as { postData?: Record<string, unknown> } | undefined)?.postData;
} catch {
  pd = undefined;
}
const initDate =
  typeof pd?.date === 'string' ? pd.date : new Date().toISOString().slice(0, 10);
const initRule = typeof pd?.criticRuleId === 'number' ? pd.criticRuleId : undefined;
const localSeed = buildDailySeed(initDate, initRule);
const localCritic = CRITIC_BY_ID.get(localSeed.criticRuleId);

applyMetadata(
  {
    dayNumber: localSeed.dayNumber,
    date: localSeed.date,
    criticName: localCritic?.name ?? 'Daily Counter',
    criticShort: localCritic?.shortTag ?? '',
    votedByCommunity: pd?.votedByCommunity === true,
    votePct: typeof pd?.votePct === 'number' ? pd.votePct : null,
    chefsServed: 0,
    streak: 0,
    isGuest: true,
  },
  localSeed.bonusSlot
);

// Hydrate with live server Redis metadata
void fetch('/api/splash')
  .then((r) => (r.ok ? (r.json() as Promise<SplashResponse>) : null))
  .then((data) => {
    if (data && typeof data.dayNumber === 'number') {
      const s = buildDailySeed(data.date);
      applyMetadata(data, s.bonusSlot);
    }
  })
  .catch(() => {
    // Keep clean deterministic fallback
  });
