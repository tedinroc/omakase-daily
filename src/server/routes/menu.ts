import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { CRITIC_RULES } from '../../shared/catalog.ts';
import {
  createDailyPost,
  normalizePostId,
  resetModeratorProgress,
  resolveSubredditName,
} from '../core/post.ts';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const [post, subredditName] = await Promise.all([createDailyPost(), resolveSubredditName()]);
    return c.json<UiResponse>({
      navigateTo: `https://www.reddit.com/r/${subredditName}/comments/${post.id.replace(/^t3_/, '')}`,
    });
  } catch (err) {
    console.error('Open today OMAKASE failed:', err);
    // Always return HTTP 200 for UiResponse so Devvit fetchWebbit displays the toast cleanly
    return c.json<UiResponse>({ showToast: 'Could not open today’s OMAKASE counter.' });
  }
});

menu.post('/reset-progress', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { targetId?: unknown } | null;
  const targetPostId =
    typeof body?.targetId === 'string' && body.targetId.trim().length > 0
      ? normalizePostId(body.targetId)
      : undefined;
  const postId = context.postId ? normalizePostId(context.postId) : targetPostId;
  const userId = context.userId;

  if (!postId || !userId) {
    return c.json<UiResponse>({ showToast: 'Open an OMAKASE post while signed in.' });
  }
  try {
    await resetModeratorProgress(postId, userId);
    return c.json<UiResponse>({
      showToast: 'Your OMAKASE tasting progress on this post has been reset. Reopen to replay!',
    });
  } catch (err) {
    console.error('Reset moderator progress failed:', err);
    return c.json<UiResponse>({ showToast: 'Could not reset progress right now.' });
  }
});

menu.post('/create-test-form', async (c) => {
  return c.json<UiResponse>({
    showForm: {
      name: 'createTestDay',
      form: {
        title: 'Create Extra OMAKASE Test Counter',
        description: 'Spawn an extra playable test counter with a chosen Critic Craving.',
        acceptLabel: 'Open Counter',
        fields: [
          {
            type: 'select',
            name: 'criticRuleId',
            label: 'Critic Craving Modifier',
            options: CRITIC_RULES.map((r) => ({
              label: `${r.name} (${r.shortTag})`,
              value: String(r.id),
            })),
            defaultValue: ['0'],
            required: true,
          },
        ],
      },
    },
  });
});
