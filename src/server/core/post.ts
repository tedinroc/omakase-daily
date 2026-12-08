import { context, redis, reddit } from '@devvit/web/server';
import { CRITIC_BY_ID } from '../../shared/catalog.ts';
import { buildDailySeed } from '../../shared/engine.ts';
import type { DailySeedConfig } from '../../shared/types.ts';

export const THIRTY_DAYS_SEC = 30 * 86_400;
export const SEVEN_DAYS_SEC = 7 * 86_400;

export const KEYS = {
  dailyPost: (date: string) => `oe:daily:post:${date}`,
  dailyLock: (date: string) => `oe:lock:daily:${date}`,
  postMeta: (postId: string) => `oe:post:${postId}:meta`,
  postRoot: (postId: string) => `oe:post:${postId}:root`,
  postLb: (postId: string) => `oe:post:${postId}:lb`,
  postBuilds: (postId: string) => `oe:post:${postId}:builds`,
  postRanked: (postId: string) => `oe:post:${postId}:ranked`,
  postNods: (postId: string) => `oe:post:${postId}:nods`,
  postNoddedBy: (postId: string) => `oe:post:${postId}:nodded`,
  /** Post-scoped Hash mapping userId -> commentId so onPostDelete cleans ALL shares atomically */
  postShares: (postId: string) => `oe:post:${postId}:shares`,
  /** Reverse map commentId -> userId so onCommentDelete purges receipts even if author is omitted */
  postShareComments: (postId: string) => `oe:post:${postId}:shareComments`,
  /** Short 60-second NX lease lock preventing concurrent double-tap comments */
  postShareLock: (postId: string, userId: string) => `oe:lock:share:${postId}:${userId}`,
  votesForDate: (date: string) => `oe:votes:for:${date}`,
  votedByDate: (date: string) => `oe:voted:for:${date}`,
  userStreak: (userId: string) => `oe:u:${userId}:streak`,
};

export interface PostMeta {
  date: string;
  dayNumber: number;
  criticRuleId: number;
  createdAtMs: number;
  isTestDay?: boolean;
  votedByCommunity?: boolean;
  votePct?: number;
}

export function normalizePostId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('t3_') ? trimmed : `t3_${trimmed}`;
}

export function normalizeCommentId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('t1_') ? trimmed : `t1_${trimmed}`;
}

export function normalizeUserId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('t2_') ? trimmed : `t2_${trimmed}`;
}

/** Acquire a Redis NX lease safely, treating redis:nil lock contention as false rather than HTTP 500. */
export async function tryAcquireLock(key: string, ttlMs: number): Promise<boolean> {
  try {
    const res = await redis.set(key, '1', {
      nx: true,
      expiration: new Date(Date.now() + ttlMs),
    });
    return res === 'OK';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('redis: nil')) {
      return false;
    }
    throw err;
  }
}

export async function resolveSubredditName(): Promise<string> {
  if (context.subredditName && context.subredditName.trim().length > 0) {
    return context.subredditName.trim();
  }
  const sub = await reddit.getCurrentSubreddit();
  return sub.name;
}

/** Tomorrow voting is strictly open only on today's canonical UTC counter before tomorrow's post exists. */
export function isTomorrowVotingOpen(
  meta: Pick<PostMeta, 'date' | 'isTestDay'>,
  currentUtcDate: string,
  nextDayPostExists: boolean
): boolean {
  return !meta.isTestDay && meta.date === currentUtcDate && !nextDayPostExists;
}

export function getUtcDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getNextUtcDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const ms = Date.UTC(parts[0] ?? 2026, (parts[1] ?? 12) - 1, parts[2] ?? 8) + 86_400_000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export async function resolveVotedCriticRule(
  date: string
): Promise<{ ruleId: number; votePct: number; totalVotes: number } | undefined> {
  try {
    const counts = await redis.hGetAll(KEYS.votesForDate(date));
    let bestRule: number | undefined;
    let bestCount = 0;
    let totalVotes = 0;
    for (const [k, v] of Object.entries(counts)) {
      const ruleId = Number(k);
      const count = Number(v);
      if (Number.isInteger(ruleId) && CRITIC_BY_ID.has(ruleId) && count > 0) {
        totalVotes += count;
        if (count > bestCount) {
          bestCount = count;
          bestRule = ruleId;
        }
      }
    }
    if (bestRule === undefined || totalVotes <= 0) return undefined;
    return {
      ruleId: bestRule,
      votePct: Math.round((bestCount / totalVotes) * 100),
      totalVotes,
    };
  } catch {
    return undefined;
  }
}

export async function createDailyPost(
  date = getUtcDate(),
  options: { overrideCriticRuleId?: number; forceNew?: boolean } = {}
): Promise<{ id: string; meta: PostMeta }> {
  // Fast idempotency check for canonical daily post
  if (!options.forceNew) {
    const existingId = await redis.get(KEYS.dailyPost(date));
    if (existingId) {
      const existingMeta = await getPostMeta(existingId);
      return { id: existingId, meta: existingMeta };
    }
  }

  // 60-second lease lock prevents duplicate daily posts without risking permanent deadlock
  const lockKey = KEYS.dailyLock(date);
  if (!options.forceNew) {
    const locked = await tryAcquireLock(lockKey, 60_000);
    if (!locked) {
      const racedId = await redis.get(KEYS.dailyPost(date));
      if (racedId) {
        return { id: racedId, meta: await getPostMeta(racedId) };
      }
      throw new Error('Daily OMAKASE post creation already in progress.');
    }
  }

  try {
    const voteResult =
      options.overrideCriticRuleId === undefined ? await resolveVotedCriticRule(date) : undefined;
    const chosenRule = options.overrideCriticRuleId ?? voteResult?.ruleId;
    const seed = buildDailySeed(date, chosenRule);
    const critic = CRITIC_BY_ID.get(seed.criticRuleId);
    const votedTag = voteResult ? ` · Community Pick (${voteResult.votePct}%)` : '';

    const subredditName = await resolveSubredditName();
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `OMAKASE #${seed.dayNumber} · ${critic?.name ?? 'Daily Counter'} (${date})${options.forceNew ? ' [Test]' : ''}`,
      textFallback: {
        text: `OMAKASE #${seed.dayNumber} is open! Craft a 3-course Kyoto tasting counter, ignite synergy cascades, and compare your menu with the community.`,
      },
      postData: {
        date: seed.date,
        dayNumber: seed.dayNumber,
        criticRuleId: seed.criticRuleId,
        bonusSlot: seed.bonusSlot,
        ...(options.forceNew ? { isTestDay: true } : {}),
        ...(voteResult ? { votedByCommunity: true, votePct: voteResult.votePct } : {}),
      },
    });

    // Single pinned comment directly on this game post (never clobbers subreddit sticky slot 1!)
    let rootCommentId = '';
    try {
      const root = await reddit.submitComment({
        id: post.id,
        text: `**OMAKASE #${seed.dayNumber} — Critic’s Tasting Log (${date})**\n\nToday’s Craving: **${critic?.name ?? 'Daily Special'}** (${critic?.ruleShort ?? ''})${votedTag}.\n\nUse **Share as u/You** inside the game to reply here with your spoiler-free 3×3 flavor grid, or discuss how you cracked today’s cascade!`,
      });
      rootCommentId = root.id;
      try {
        await root.distinguish(true);
      } catch (e) {
        console.warn('Could not distinguish/sticky root comment:', e);
      }
    } catch (e) {
      console.warn('Could not create pinned root comment:', e);
    }

    const meta: PostMeta = {
      date: seed.date,
      dayNumber: seed.dayNumber,
      criticRuleId: seed.criticRuleId,
      createdAtMs: Date.now(),
      ...(options.forceNew ? { isTestDay: true } : {}),
      ...(voteResult ? { votedByCommunity: true, votePct: voteResult.votePct } : {}),
    };

    const metaKey = KEYS.postMeta(post.id);
    const writes: Promise<unknown>[] = [
      redis.set(metaKey, JSON.stringify(meta)),
      redis.expire(metaKey, THIRTY_DAYS_SEC),
    ];
    if (rootCommentId) {
      const rk = KEYS.postRoot(post.id);
      writes.push(redis.set(rk, rootCommentId), redis.expire(rk, THIRTY_DAYS_SEC));
    }
    if (!options.forceNew) {
      const dk = KEYS.dailyPost(date);
      writes.push(redis.set(dk, post.id), redis.expire(dk, THIRTY_DAYS_SEC));
    }
    await Promise.all(writes);

    return { id: post.id, meta };
  } catch (err) {
    if (!options.forceNew) {
      await redis.del(lockKey).catch(() => {});
    }
    throw err;
  }
}

export async function getPostMeta(
  rawPostId: string,
  fallbackPostData?: Record<string, unknown>
): Promise<PostMeta> {
  const postId = normalizePostId(rawPostId);
  const raw = postId ? await redis.get(KEYS.postMeta(postId)) : undefined;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<PostMeta>;
      if (typeof parsed.date === 'string' && typeof parsed.criticRuleId === 'number') {
        return {
          date: parsed.date,
          dayNumber:
            typeof parsed.dayNumber === 'number'
              ? parsed.dayNumber
              : buildDailySeed(parsed.date).dayNumber,
          criticRuleId: parsed.criticRuleId,
          createdAtMs: typeof parsed.createdAtMs === 'number' ? parsed.createdAtMs : Date.now(),
          ...(parsed.isTestDay ? { isTestDay: true } : {}),
          ...(parsed.votedByCommunity ? { votedByCommunity: true } : {}),
          ...(typeof parsed.votePct === 'number' ? { votePct: parsed.votePct } : {}),
        };
      }
    } catch {
      // fall through
    }
  }

  // Fallback for posts loaded via postData snapshot or fresh dev playtest post
  const pdDate = typeof fallbackPostData?.date === 'string' ? fallbackPostData.date : getUtcDate();
  const pdRule =
    typeof fallbackPostData?.criticRuleId === 'number' ? fallbackPostData.criticRuleId : undefined;
  const seed = buildDailySeed(pdDate, pdRule);
  return {
    date: seed.date,
    dayNumber: seed.dayNumber,
    criticRuleId: seed.criticRuleId,
    createdAtMs: Date.now(),
    ...(fallbackPostData?.isTestDay === true ? { isTestDay: true } : {}),
    ...(fallbackPostData?.votedByCommunity === true ? { votedByCommunity: true } : {}),
    ...(typeof fallbackPostData?.votePct === 'number'
      ? { votePct: fallbackPostData.votePct }
      : {}),
  };
}

export async function getSeedForPost(
  postId: string,
  fallbackPostData?: Record<string, unknown>
): Promise<{ seed: DailySeedConfig; meta: PostMeta }> {
  const meta = await getPostMeta(postId, fallbackPostData);
  const seed = buildDailySeed(meta.date, meta.criticRuleId);
  return { seed, meta };
}

export async function resetModeratorProgress(rawPostId: string, rawUserId: string): Promise<void> {
  const postId = normalizePostId(rawPostId);
  const userId = normalizeUserId(rawUserId);
  if (!postId || !userId) return;
  const oldShareId = await redis.hGet(KEYS.postShares(postId), userId);
  const ops: Promise<unknown>[] = [
    redis.hDel(KEYS.postRanked(postId), [userId]),
    redis.hDel(KEYS.postBuilds(postId), [userId]),
    redis.zRem(KEYS.postLb(postId), [userId]),
    redis.hDel(KEYS.postShares(postId), [userId]),
    redis.del(KEYS.postShareLock(postId, userId)),
  ];
  if (oldShareId) {
    ops.push(redis.hDel(KEYS.postShareComments(postId), [normalizeCommentId(oldShareId)]));
  }
  await Promise.all(ops);
}

export async function cleanupPostData(rawPostId: string): Promise<void> {
  const postId = normalizePostId(rawPostId);
  if (!postId) return;

  // Read meta BEFORE deleting so deleting today's canonical post clears KEYS.dailyPost(date)
  let dateToRelease: string | undefined;
  try {
    const rawMeta = await redis.get(KEYS.postMeta(postId));
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<PostMeta>;
      if (typeof parsed.date === 'string') {
        const canonicalId = await redis.get(KEYS.dailyPost(parsed.date));
        if (canonicalId === postId) {
          dateToRelease = parsed.date;
        }
      }
    }
  } catch {
    // Continue purging post keys even if meta parse fails
  }

  const deletions: Promise<unknown>[] = [
    redis.del(KEYS.postMeta(postId)),
    redis.del(KEYS.postRoot(postId)),
    redis.del(KEYS.postLb(postId)),
    redis.del(KEYS.postBuilds(postId)),
    redis.del(KEYS.postRanked(postId)),
    redis.del(KEYS.postNods(postId)),
    redis.del(KEYS.postNoddedBy(postId)),
    redis.del(KEYS.postShares(postId)),
    redis.del(KEYS.postShareComments(postId)),
  ];
  if (dateToRelease) {
    deletions.push(
      redis.del(KEYS.dailyPost(dateToRelease)),
      redis.del(KEYS.dailyLock(dateToRelease))
    );
  }
  await Promise.all(deletions);
}

/** Clean up dead pinned root ID or deleted user receipt reference when a comment is deleted. */
export async function cleanupDeletedComment(
  rawPostId: string,
  rawCommentId: string,
  rawAuthorId?: string
): Promise<void> {
  const postId = normalizePostId(rawPostId);
  const commentId = normalizeCommentId(rawCommentId);
  if (!postId || !commentId) return;
  const authorId = rawAuthorId ? normalizeUserId(rawAuthorId) : undefined;

  const [rootId, reverseUid, userShareId] = await Promise.all([
    redis.get(KEYS.postRoot(postId)),
    redis.hGet(KEYS.postShareComments(postId), commentId),
    authorId ? redis.hGet(KEYS.postShares(postId), authorId) : Promise.resolve(undefined),
  ]);

  const ops: Promise<unknown>[] = [];
  if (rootId && normalizeCommentId(rootId) === commentId) {
    ops.push(redis.del(KEYS.postRoot(postId)));
  }

  const targetUid = reverseUid
    ? normalizeUserId(reverseUid)
    : authorId && userShareId && normalizeCommentId(userShareId) === commentId
      ? authorId
      : undefined;

  if (targetUid) {
    const activeShareId =
      targetUid === authorId ? userShareId : await redis.hGet(KEYS.postShares(postId), targetUid);
    if (activeShareId && normalizeCommentId(activeShareId) === commentId) {
      ops.push(
        redis.hDel(KEYS.postShares(postId), [targetUid]),
        redis.del(KEYS.postShareLock(postId, targetUid))
      );
    }
    if (reverseUid !== undefined) {
      ops.push(redis.hDel(KEYS.postShareComments(postId), [commentId]));
    }
  } else if (reverseUid !== undefined) {
    ops.push(redis.hDel(KEYS.postShareComments(postId), [commentId]));
  }

  if (ops.length > 0) {
    await Promise.all(ops);
  }
}
