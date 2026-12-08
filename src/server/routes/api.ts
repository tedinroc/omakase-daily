import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { CRITIC_BY_ID, GLAZES } from '../../shared/catalog.ts';
import { evaluateOmakase, getPeakHarmonyTenths, validateSubmission } from '../../shared/engine.ts';
import { buildHouseSenseiMenus } from '../../shared/houseSensei.ts';
import type { LeaderboardEntry, OmakaseSubmission, ShowcaseMenu } from '../../shared/types.ts';
import {
  getNextUtcDate,
  getSeedForPost,
  getUtcDate,
  isTomorrowVotingOpen,
  KEYS,
  normalizeCommentId,
  normalizePostId,
  SEVEN_DAYS_SEC,
  THIRTY_DAYS_SEC,
  tryAcquireLock,
} from '../core/post.ts';

export const api = new Hono();

const ALLOWED_SENSEI_IDS = new Set(['sensei-apprentice', 'sensei-sous', 'sensei-itamae']);

/**
 * Pure ephemeral in-process RAM cache for resolved usernames (5-min TTL, max 250 entries).
 * NEVER persisted to Redis (and intentionally avoids Redis-backed cache helpers)
 * to remain 100% compliant with Devvit Rules L294/L301 while capping Reddit gRPC fan-out.
 */
const USER_CACHE_TTL_MS = 5 * 60_000;
const USER_CACHE_MAX = 250;
const userLabelCache = new Map<string, { label: string; exp: number }>();
const userLabelInflight = new Map<string, Promise<string>>();

async function resolveChefLabel(uid: string): Promise<string> {
  if (uid === context.userId && context.username) {
    return `u/${context.username}`;
  }
  const now = Date.now();
  const cached = userLabelCache.get(uid);
  if (cached && cached.exp > now) {
    return cached.label;
  }
  const inflight = userLabelInflight.get(uid);
  if (inflight) return inflight;

  const pending = (async () => {
    try {
      const u = await reddit.getUserById(uid as `t2_${string}`);
      const label = u?.username ? `u/${u.username}` : 'Master Chef';
      if (userLabelCache.size >= USER_CACHE_MAX) {
        const oldestKey = userLabelCache.keys().next().value;
        if (oldestKey !== undefined) userLabelCache.delete(oldestKey);
      }
      userLabelCache.set(uid, { label, exp: Date.now() + USER_CACHE_TTL_MS });
      return label;
    } catch {
      return 'Master Chef';
    } finally {
      userLabelInflight.delete(uid);
    }
  })();
  userLabelInflight.set(uid, pending);
  return pending;
}

interface StoredBuild {
  submission: OmakaseSubmission;
  score: number;
  lanterns: 0 | 1 | 2 | 3;
  archetypeName: string;
  layoutHash: string;
}

interface StoredStreak {
  current: number;
  best: number;
  lastDate: string;
}

export function computeNextStreak(prev: StoredStreak, todayDate: string): StoredStreak {
  // Never corrupt or roll back an active streak when replaying/finishing an older archived post!
  if (prev.lastDate && todayDate <= prev.lastDate) {
    return prev;
  }
  const expectedNext = prev.lastDate ? getNextUtcDate(prev.lastDate) : '';
  const current = prev.lastDate && expectedNext === todayDate ? prev.current + 1 : 1;
  const best = Math.max(prev.best, current);
  return { current, best, lastDate: todayDate };
}

async function readUserStreak(userId: string | undefined): Promise<StoredStreak> {
  if (!userId) return { current: 0, best: 0, lastDate: '' };
  const raw = await redis.get(KEYS.userStreak(userId));
  if (!raw) return { current: 0, best: 0, lastDate: '' };
  try {
    const p = JSON.parse(raw) as Partial<StoredStreak>;
    return {
      current: typeof p.current === 'number' ? p.current : 0,
      best: typeof p.best === 'number' ? p.best : 0,
      lastDate: typeof p.lastDate === 'string' ? p.lastDate : '',
    };
  } catch {
    return { current: 0, best: 0, lastDate: '' };
  }
}

async function bumpUserStreak(userId: string, todayDate: string): Promise<StoredStreak> {
  const prev = await readUserStreak(userId);
  const next = computeNextStreak(prev, todayDate);
  const key = KEYS.userStreak(userId);
  if (next === prev) {
    // Refresh sliding 30-day TTL on active play without altering streak
    if (prev.lastDate) await redis.expire(key, THIRTY_DAYS_SEC);
    return prev;
  }
  await redis.set(key, JSON.stringify(next));
  await redis.expire(key, THIRTY_DAYS_SEC);
  return next;
}

async function readTomorrowVotes(
  nextDate: string,
  optionIds: readonly [number, number, number],
  userId?: string
): Promise<{ counts: Record<number, number>; userVote: number | null }> {
  const rawCounts = await redis.hGetAll(KEYS.votesForDate(nextDate));
  const counts: Record<number, number> = {};
  for (const id of optionIds) {
    counts[id] = Number(rawCounts[String(id)] ?? 0);
  }
  let userVote: number | null = null;
  if (userId) {
    const v = await redis.hGet(KEYS.votedByDate(nextDate), userId);
    if (v !== undefined) userVote = Number(v);
  }
  return { counts, userVote };
}

async function computeRankAndPct(
  postId: string,
  userId: string | undefined,
  chefsServed: number
): Promise<{ rank: number | null; topPct: number | null }> {
  if (!userId || chefsServed <= 0) return { rank: null, topPct: null };
  const rawRank = await redis.zRank(KEYS.postLb(postId), userId);
  if (rawRank === undefined) return { rank: null, topPct: null };
  const rank = Math.max(1, chefsServed - rawRank);
  const topPct = chefsServed >= 3 ? Math.max(1, Math.min(99, Math.ceil((rank / chefsServed) * 100))) : null;
  return { rank, topPct };
}

async function buildCommunityPanels(
  postId: string,
  seed: Awaited<ReturnType<typeof getSeedForPost>>['seed'],
  includeCommunityReplays: boolean,
  currentUserId?: string
): Promise<{ showcase: ShowcaseMenu[]; leaderboard: LeaderboardEntry[] }> {
  const senseis = buildHouseSenseiMenus(seed);
  const [nodMap, topRaw] = await Promise.all([
    redis.hGetAll(KEYS.postNods(postId)),
    redis.zRange(KEYS.postLb(postId), 0, 14, { by: 'rank', reverse: true }),
  ]);

  for (const s of senseis) {
    s.nods = Number(nodMap[s.id] ?? 0);
  }

  const fallbackLeaderboard: LeaderboardEntry[] = [...senseis]
    .sort((a, b) => b.score - a.score)
    .map((s, idx) => ({
      rank: idx + 1,
      authorLabel: s.authorLabel,
      score: s.score,
      lanterns: s.lanterns,
      archetypeName: s.archetypeName,
      isSelf: false,
      isHouseSensei: true,
    }));

  if (topRaw.length === 0) {
    return { showcase: senseis, leaderboard: fallbackLeaderboard };
  }

  const memberIds = topRaw.map((e) => e.member);
  const rawBuilds = await redis.hMGet(KEYS.postBuilds(postId), memberIds);

  const parsedEntries: Array<{ uid: string; zScore: number; build: StoredBuild | null }> = [];
  const selectedShowcase: Array<{ uid: string; build: StoredBuild }> = [];
  const seenHashes = new Set<string>();

  for (let i = 0; i < memberIds.length; i++) {
    const uid = memberIds[i];
    const zEntry = topRaw[i];
    const rawBuild = rawBuilds[i];
    if (!uid || !zEntry) continue;
    let parsed: StoredBuild | null = null;
    if (rawBuild) {
      try {
        parsed = JSON.parse(rawBuild) as StoredBuild;
      } catch {
        parsed = null;
      }
    }
    parsedEntries.push({ uid, zScore: zEntry.score, build: parsed });

    if (includeCommunityReplays && parsed && selectedShowcase.length < 5) {
      if (!seenHashes.has(parsed.layoutHash)) {
        seenHashes.add(parsed.layoutHash);
        selectedShowcase.push({ uid, build: parsed });
      }
    }
  }

  const top10Rows = parsedEntries.slice(0, 10);
  const uidsToResolve = new Set<string>();
  for (const row of top10Rows) uidsToResolve.add(row.uid);
  for (const row of selectedShowcase) uidsToResolve.add(row.uid);

  const labelMap = new Map<string, string>();
  await Promise.all(
    Array.from(uidsToResolve).map(async (uid) => {
      labelMap.set(uid, await resolveChefLabel(uid));
    })
  );

  // Never expose raw composite tie-break float from ZSet; always emit integer score!
  const leaderboard: LeaderboardEntry[] = top10Rows.map((row, idx) => ({
    rank: idx + 1,
    authorLabel: labelMap.get(row.uid) ?? 'Master Chef',
    score: row.build ? row.build.score : Math.floor(row.zScore),
    lanterns: row.build ? row.build.lanterns : 0,
    archetypeName: row.build?.archetypeName ?? 'Daily Counter',
    isSelf: Boolean(currentUserId && row.uid === currentUserId),
    isHouseSensei: false,
  }));

  if (!includeCommunityReplays || selectedShowcase.length === 0) {
    return { showcase: senseis, leaderboard };
  }

  const community: ShowcaseMenu[] = selectedShowcase.map(({ uid, build }) => {
    const menuId = `chef:${uid}`;
    return {
      id: menuId,
      authorLabel: labelMap.get(uid) ?? 'Master Chef',
      isHouseSensei: false,
      archetypeName: build.archetypeName,
      score: build.score,
      lanterns: build.lanterns,
      nods: Number(nodMap[menuId] ?? 0),
      submission: build.submission,
    };
  });

  // Prioritize real community chefs first (up to 5), supplemented by official House Senseis up to 6 slots
  const neededSenseis = Math.max(1, 6 - community.length);
  const topSenseis = [...senseis].sort((a, b) => b.score - a.score).slice(0, neededSenseis);
  const showcase = [...community, ...topSenseis].sort((a, b) => b.score - a.score).slice(0, 6);
  return { showcase, leaderboard };
}

/** Lightweight splash metadata for inline feed card (<1KB JSON). */
api.get('/splash', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  if (!postId) {
    return c.json({ error: 'Post context missing.' }, 400);
  }
  const { seed, meta } = await getSeedForPost(
    postId,
    context.postData as Record<string, unknown> | undefined
  );
  const critic = CRITIC_BY_ID.get(seed.criticRuleId);
  const [chefsServed, streak] = await Promise.all([
    redis.zCard(KEYS.postLb(postId)),
    readUserStreak(context.userId),
  ]);

  return c.json({
    dayNumber: seed.dayNumber,
    date: seed.date,
    criticName: critic?.name ?? 'Daily Counter',
    criticShort: critic?.shortTag ?? '',
    votedByCommunity: Boolean(meta.votedByCommunity),
    votePct: meta.votePct ?? null,
    chefsServed, // 100% honest live count — ZERO synthetic fake numbers!
    streak: streak.current,
    isGuest: !context.userId,
  });
});

/** Main game bootstrap — supports full stateless guest play when logged out! */
api.get('/state', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  if (!postId) return c.json({ error: 'Open this counter from a Reddit post.' }, 400);

  const userId = context.userId;
  const { seed, meta } = await getSeedForPost(
    postId,
    context.postData as Record<string, unknown> | undefined
  );
  const nextDate = getNextUtcDate(seed.date);

  const [chefsServed, streak, votes, existingBuildRaw, sharedCommentId, nextDayPostId] = await Promise.all([
    redis.zCard(KEYS.postLb(postId)),
    readUserStreak(userId),
    readTomorrowVotes(nextDate, seed.voteOptionIds, userId),
    userId ? redis.hGet(KEYS.postBuilds(postId), userId) : Promise.resolve(undefined),
    userId ? redis.hGet(KEYS.postShares(postId), userId) : Promise.resolve(undefined),
    redis.get(KEYS.dailyPost(nextDate)),
  ]);

  let savedBuild: StoredBuild | null = null;
  if (existingBuildRaw) {
    try {
      savedBuild = JSON.parse(existingBuildRaw) as StoredBuild;
    } catch {
      savedBuild = null;
    }
  }

  const currentUtcDate = getUtcDate();
  const nextDayOpen = Boolean(nextDayPostId);
  const votingOpen = isTomorrowVotingOpen(meta, currentUtcDate, nextDayOpen);
  const votingClosedReason = votingOpen
    ? null
    : meta.isTestDay
      ? 'test'
      : meta.date !== currentUtcDate
        ? 'archived'
        : nextDayOpen
          ? 'next_open'
          : 'archived';
  const [{ rank, topPct }, { showcase, leaderboard }] = await Promise.all([
    savedBuild ? computeRankAndPct(postId, userId, chefsServed) : Promise.resolve({ rank: null, topPct: null }),
    buildCommunityPanels(postId, seed, Boolean(savedBuild), userId),
  ]);

  return c.json({
    seed,
    createdAtMs: meta.createdAtMs,
    isTestDay: Boolean(meta.isTestDay),
    votedByCommunity: Boolean(meta.votedByCommunity),
    votePct: meta.votePct ?? null,
    isGuest: !userId,
    username: context.username ?? null,
    chefsServed,
    streak,
    rank,
    topPct,
    savedBuild,
    alreadyShared: Boolean(sharedCommentId),
    tomorrowDate: nextDate,
    votingOpen,
    votingClosedReason,
    tomorrowVotes: votes,
    showcase,
    leaderboard,
  });
});

/** Server-authoritative 3-course Omakase evaluation & atomic ranked daily score lock. */
api.post('/serve', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  if (!postId) return c.json({ error: 'Post context missing.' }, 400);

  const body = (await c.req.json().catch(() => null)) as { submission?: OmakaseSubmission } | null;
  const sub = body?.submission;
  if (!sub) return c.json({ error: 'Missing Omakase submission.' }, 400);

  const validationErr = validateSubmission(sub);
  if (validationErr) return c.json({ error: validationErr }, 400);

  const { seed, meta } = await getSeedForPost(
    postId,
    context.postData as Record<string, unknown> | undefined
  );
  const evaluation = evaluateOmakase(sub, seed);
  if (!evaluation.valid) return c.json({ error: evaluation.error ?? 'Invalid build.' }, 400);

  const userId = context.userId;
  if (!userId) {
    // Full stateless guest play — never touches user-keyed Redis!
    const [{ showcase, leaderboard }, chefsServed] = await Promise.all([
      buildCommunityPanels(postId, seed, false, undefined),
      redis.zCard(KEYS.postLb(postId)),
    ]);
    return c.json({
      evaluation,
      rankedSaved: false,
      isGuest: true,
      streak: { current: 0, best: 0, lastDate: '' },
      chefsServed,
      rank: null,
      topPct: null,
      showcase,
      leaderboard,
    });
  }

  // Atomic 1st-ranked-service-per-day lock via hSetNX (subsequent runs remain unranked practice!)
  const lockedFirst = await redis.hSetNX(KEYS.postRanked(postId), userId, '1');
  let rankedSaved = false;

  if (lockedFirst === 1) {
    rankedSaved = true;
    const elapsedMs = Math.max(0, Date.now() - meta.createdAtMs);
    // Strict tie-break in [0, 0.999999] so it NEVER adds +1.0 to integer score!
    const tieBreak = (999_999 - Math.min(Math.floor(elapsedMs / 3_000), 999_999)) / 1_000_000;
    const compositeScore = evaluation.totalScore + tieBreak;
    const buildPayload: StoredBuild = {
      submission: sub,
      score: evaluation.totalScore,
      lanterns: evaluation.lanterns,
      archetypeName: evaluation.archetypeName,
      layoutHash: evaluation.layoutHash,
    };

    try {
      await Promise.all([
        redis.zAdd(KEYS.postLb(postId), { member: userId, score: compositeScore }),
        redis.hSet(KEYS.postBuilds(postId), { [userId]: JSON.stringify(buildPayload) }),
        redis.expire(KEYS.postRanked(postId), THIRTY_DAYS_SEC),
        redis.expire(KEYS.postLb(postId), THIRTY_DAYS_SEC),
        redis.expire(KEYS.postBuilds(postId), THIRTY_DAYS_SEC),
      ]);
    } catch (err) {
      // Roll back ranked lock on partial write failure so the player is never permanently locked out
      await redis.hDel(KEYS.postRanked(postId), [userId]).catch(() => {});
      throw err;
    }
  }

  // Only bump streak on official 1st-ranked completion on a canonical daily post (never on practice or test days!)
  const [streak, chefsServed, { showcase, leaderboard }] = await Promise.all([
    rankedSaved && !meta.isTestDay ? bumpUserStreak(userId, seed.date) : readUserStreak(userId),
    redis.zCard(KEYS.postLb(postId)),
    buildCommunityPanels(postId, seed, true, userId),
  ]);

  const { rank, topPct } = await computeRankAndPct(postId, userId, chefsServed);

  return c.json({
    evaluation,
    rankedSaved,
    isGuest: false,
    streak,
    chefsServed,
    rank,
    topPct,
    showcase,
    leaderboard,
  });
});

/** 1-tap "Chef's Nod" appreciation on any Critic's Counter showcase menu (hardened against Hash DoS). */
api.post('/nod', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  const userId = context.userId;
  if (!postId || !userId) return c.json({ error: 'Sign in to give a Chef’s Nod.' }, 401);

  const body = (await c.req.json().catch(() => null)) as { menuId?: unknown } | null;
  const menuId = typeof body?.menuId === 'string' ? body.menuId.trim() : '';
  if (!menuId || menuId.length > 64) {
    return c.json({ error: 'Invalid menu ID.' }, 400);
  }

  if (menuId.startsWith('sensei-')) {
    if (!ALLOWED_SENSEI_IDS.has(menuId)) {
      return c.json({ error: 'Unknown House Sensei menu.' }, 400);
    }
  } else if (/^chef:t2_[a-zA-Z0-9_-]+$/.test(menuId)) {
    const targetUid = menuId.slice('chef:'.length);
    const exists = await redis.hGet(KEYS.postBuilds(postId), targetUid);
    if (!exists) {
      return c.json({ error: 'Chef menu not found on this counter.' }, 400);
    }
  } else {
    return c.json({ error: 'Invalid menu ID.' }, 400);
  }

  const dedupeField = `${userId}:${menuId}`;
  const isNew = await redis.hSetNX(KEYS.postNoddedBy(postId), dedupeField, '1');
  if (isNew === 1) {
    const nods = await redis.hIncrBy(KEYS.postNods(postId), menuId, 1);
    await Promise.all([
      redis.expire(KEYS.postNoddedBy(postId), THIRTY_DAYS_SEC),
      redis.expire(KEYS.postNods(postId), THIRTY_DAYS_SEC),
    ]);
    return c.json({ ok: true, alreadyNodded: false, nods });
  }

  const current = Number((await redis.hGet(KEYS.postNods(postId), menuId)) ?? 0);
  return c.json({ ok: true, alreadyNodded: true, nods: current });
});

/** 1-tap Tomorrow's Kitchen Special vote (zero free-form text, mutates tomorrow's UTC post!). */
api.post('/vote-tomorrow', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  const userId = context.userId;
  if (!postId || !userId) return c.json({ error: 'Sign in to vote for tomorrow’s craving.' }, 401);

  const body = (await c.req.json().catch(() => null)) as { ruleId?: unknown } | null;
  const ruleId = typeof body?.ruleId === 'number' ? body.ruleId : -1;

  const { seed, meta } = await getSeedForPost(
    postId,
    context.postData as Record<string, unknown> | undefined
  );
  if (!seed.voteOptionIds.includes(ruleId)) {
    return c.json({ error: 'Selected rule is not on today’s ballot.' }, 400);
  }

  const nextDate = getNextUtcDate(seed.date);
  const nextDayPostExists = Boolean(await redis.get(KEYS.dailyPost(nextDate)));
  const currentUtcDate = getUtcDate();
  if (!isTomorrowVotingOpen(meta, currentUtcDate, nextDayPostExists)) {
    const msg =
      !meta.isTestDay && meta.date === currentUtcDate && nextDayPostExists
        ? 'Tomorrow’s counter has already opened — voting is closed.'
        : 'Voting is closed on archived or test counters.';
    return c.json({ error: msg }, 400);
  }

  const votedKey = KEYS.votedByDate(nextDate);
  const votesKey = KEYS.votesForDate(nextDate);

  const isFirst = await redis.hSetNX(votedKey, userId, String(ruleId));
  if (isFirst === 1) {
    await Promise.all([
      redis.hIncrBy(votesKey, String(ruleId), 1),
      redis.expire(votedKey, SEVEN_DAYS_SEC),
      redis.expire(votesKey, SEVEN_DAYS_SEC),
    ]);
  }

  const votes = await readTomorrowVotes(nextDate, seed.voteOptionIds, userId);
  return c.json({ ok: true, alreadyVoted: isFirst !== 1, tomorrowVotes: votes });
});

/** Explicit user-triggered spoiler-free receipt reply under the single pinned comment (runAs: USER). */
api.post('/share-score', async (c) => {
  const postId = context.postId ? normalizePostId(context.postId) : '';
  const userId = context.userId;
  if (!postId || !userId) return c.json({ error: 'Sign in to share your receipt.' }, 401);

  const rawBuild = await redis.hGet(KEYS.postBuilds(postId), userId);
  if (!rawBuild) {
    return c.json({ error: 'Complete your daily 3-course OMAKASE service before sharing.' }, 400);
  }

  const existingShare = await redis.hGet(KEYS.postShares(postId), userId);
  if (existingShare) {
    return c.json({ ok: true, alreadyShared: true });
  }

  const lockKey = KEYS.postShareLock(postId, userId);
  // Atomic double-tap lock (60s lease) prevents duplicate Reddit comments!
  const acquired = await tryAcquireLock(lockKey, 60_000);
  if (!acquired) {
    const settledShare = await redis.hGet(KEYS.postShares(postId), userId);
    if (settledShare) {
      return c.json({ ok: true, alreadyShared: true });
    }
    return c.json(
      { error: 'Receipt sharing is already in progress. Please try again in a moment.' },
      409
    );
  }

  try {
    // Re-check postShares AFTER acquiring lock to eliminate TOCTOU double-comment races
    const recheckedShare = await redis.hGet(KEYS.postShares(postId), userId);
    if (recheckedShare) {
      return c.json({ ok: true, alreadyShared: true });
    }

    const build = JSON.parse(rawBuild) as StoredBuild;
    const { seed } = await getSeedForPost(
      postId,
      context.postData as Record<string, unknown> | undefined
    );
    const ev = evaluateOmakase(build.submission, seed);
    const critic = CRITIC_BY_ID.get(seed.criticRuleId);
    const glaze = GLAZES[build.submission.glazeId] ?? GLAZES[0]!;
    const peakHarmony = (getPeakHarmonyTenths(ev) / 10).toFixed(1);

    const rootId = await redis.get(KEYS.postRoot(postId));
    const hasRootComment = Boolean(rootId && rootId.startsWith('t1_'));
    const targetId = hasRootComment ? (rootId as `t1_${string}`) : (postId as `t3_${string}`);

    // Universal dark + light mode contrast (🌑 instead of light-mode-invisible ▫️)
    const lanterns = '🏮'.repeat(ev.lanterns) + '🌑'.repeat(3 - ev.lanterns);
    const text = [
      `**OMAKASE #${seed.dayNumber}** · *${critic?.name ?? 'Daily Counter'}* — **${ev.totalScore.toLocaleString('en-US')} pts** ${lanterns}`,
      `*${ev.archetypeName}* (${ev.rankTitle}) · Glaze: **${glaze.name}** · Peak: **×${peakHarmony}**`,
      '',
      ev.sealGridText.replace(/\n/g, '  \n'),
    ].join('\n');

    let comment;
    try {
      comment = await reddit.submitComment({
        id: targetId,
        text,
        runAs: 'USER',
      });
    } catch (rootErr) {
      if (!hasRootComment) throw rootErr;
      // Only delete KEYS.postRoot AFTER fallback comment on postId succeeds (proving root is dead, not user error!)
      comment = await reddit.submitComment({
        id: postId as `t3_${string}`,
        text,
        runAs: 'USER',
      });
      await redis.del(KEYS.postRoot(postId)).catch(() => {});
    }

    const normCommentId = normalizeCommentId(comment.id);
    await Promise.all([
      redis.hSet(KEYS.postShares(postId), { [userId]: normCommentId }),
      redis.expire(KEYS.postShares(postId), THIRTY_DAYS_SEC),
      redis.hSet(KEYS.postShareComments(postId), { [normCommentId]: userId }),
      redis.expire(KEYS.postShareComments(postId), THIRTY_DAYS_SEC),
    ]);
    // Keep 60s lockKey TTL intact on success to prevent post-write double-tap bursts
    return c.json({ ok: true, alreadyShared: false, permalink: comment.permalink });
  } catch (err) {
    await redis.del(lockKey).catch(() => {});
    console.error('Share score comment failed:', err);
    return c.json({ error: 'Could not post comment right now. Please try again.' }, 500);
  }
});
