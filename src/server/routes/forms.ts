import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { CRITIC_RULES } from '../../shared/catalog.ts';
import { createDailyPost, getUtcDate, resolveSubredditName } from '../core/post.ts';

export const forms = new Hono();

forms.post('/create-test-day', async (c) => {
  try {
    const body = (await c.req.json().catch(() => null)) as {
      criticRuleId?: string[] | string;
    } | null;
    const raw = Array.isArray(body?.criticRuleId) ? body.criticRuleId[0] : body?.criticRuleId;
    const parsed = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : 0;
    const ruleId =
      Number.isInteger(parsed) && parsed >= 0 && parsed < CRITIC_RULES.length ? parsed : 0;

    const [post, subredditName] = await Promise.all([
      createDailyPost(getUtcDate(), {
        overrideCriticRuleId: ruleId,
        forceNew: true,
      }),
      resolveSubredditName(),
    ]);
    return c.json<UiResponse>({
      navigateTo: `https://www.reddit.com/r/${subredditName}/comments/${post.id.replace(/^t3_/, '')}`,
    });
  } catch (err) {
    console.error('Create test day failed:', err);
    // Always return HTTP 200 for UiResponse so Devvit fetchWebbit displays the toast cleanly
    return c.json<UiResponse>({ showToast: 'Could not create test OMAKASE post.' });
  }
});
