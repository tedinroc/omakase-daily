import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeNextStreak } from '../routes/api.ts';
import {
  isTomorrowVotingOpen,
  normalizeCommentId,
  normalizePostId,
  normalizeUserId,
} from './post.ts';

describe('OMAKASE server streak & postId invariants', () => {
  it('normalizes raw base36 and prefixed t3_ post IDs cleanly', () => {
    assert.equal(normalizePostId('abc123'), 't3_abc123');
    assert.equal(normalizePostId('t3_abc123'), 't3_abc123');
    assert.equal(normalizePostId('  t3_xyz  '), 't3_xyz');
    assert.equal(normalizePostId(''), '');
  });

  it('advances consecutive streaks and NEVER wipes streak when playing an older archived post', () => {
    const day1 = computeNextStreak({ current: 0, best: 0, lastDate: '' }, '2026-12-07');
    assert.deepEqual(day1, { current: 1, best: 1, lastDate: '2026-12-07' });

    const day2 = computeNextStreak(day1, '2026-12-08');
    assert.deepEqual(day2, { current: 2, best: 2, lastDate: '2026-12-08' });

    // Playing yesterday's archived post MUST NOT overwrite or reset active streak!
    const archived = computeNextStreak(day2, '2026-12-07');
    assert.deepEqual(archived, day2);

    // Same-day replay keeps streak untouched
    const sameDay = computeNextStreak(day2, '2026-12-08');
    assert.deepEqual(sameDay, day2);

    // Skipping a day resets current to 1 while preserving best
    const afterGap = computeNextStreak({ current: 10, best: 10, lastDate: '2026-12-08' }, '2026-12-10');
    assert.deepEqual(afterGap, { current: 1, best: 10, lastDate: '2026-12-10' });
  });

  it('normalizes raw base36 and prefixed t1_ comment IDs cleanly', () => {
    assert.equal(normalizeCommentId('xyz987'), 't1_xyz987');
    assert.equal(normalizeCommentId('t1_xyz987'), 't1_xyz987');
    assert.equal(normalizeCommentId('  t1_abc  '), 't1_abc');
    assert.equal(normalizeCommentId(''), '');
  });

  it('normalizes raw base36 and prefixed t2_ user IDs cleanly', () => {
    assert.equal(normalizeUserId('u12345'), 't2_u12345');
    assert.equal(normalizeUserId('t2_u12345'), 't2_u12345');
    assert.equal(normalizeUserId(''), '');
  });

  it('gates Tomorrow voting strictly to active canonical UTC counters before tomorrow opens', () => {
    assert.equal(isTomorrowVotingOpen({ date: '2026-12-08' }, '2026-12-08', false), true);
    // Archived counter (past UTC date) must close voting
    assert.equal(isTomorrowVotingOpen({ date: '2026-12-07' }, '2026-12-08', false), false);
    // Extra moderator test counter must never pollute canonical tomorrow ballot
    assert.equal(
      isTomorrowVotingOpen({ date: '2026-12-08', isTestDay: true }, '2026-12-08', false),
      false
    );
    // Once tomorrow's scheduled post exists, voting closes cleanly
    assert.equal(isTomorrowVotingOpen({ date: '2026-12-08' }, '2026-12-08', true), false);
  });
});
