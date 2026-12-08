import { Hono } from 'hono';
import {
  cleanupDeletedComment,
  cleanupPostData,
  createDailyPost,
  normalizePostId,
} from '../core/post.ts';

export const triggers = new Hono();

triggers.post('/daily-post', async (c) => {
  try {
    const res = await createDailyPost();
    return c.json({ status: 'success', postId: res.id });
  } catch (err) {
    console.error('Daily OMAKASE scheduled post failed:', err);
    return c.json({ status: 'error' }, 500);
  }
});

triggers.post('/on-app-install', async (c) => {
  try {
    const res = await createDailyPost();
    return c.json({ status: 'success', postId: res.id });
  } catch (err) {
    console.error('Initial OMAKASE post creation failed:', err);
    return c.json({ status: 'error' }, 500);
  }
});

/** Devvit Rules L291-292: honor post deletions immediately by purging ALL post-scoped Redis keys. */
triggers.post('/on-post-delete', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { postId?: unknown } | null;
  if (typeof body?.postId === 'string' && body.postId.trim().length > 0) {
    await cleanupPostData(normalizePostId(body.postId)).catch(() => {});
  }
  return c.json({ status: 'ok' });
});

/** Devvit Rules L291-292: clear dead pinned root or receipt pointers immediately when a comment is deleted. */
triggers.post('/on-comment-delete', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    postId?: unknown;
    commentId?: unknown;
    author?: { id?: unknown };
  } | null;
  const postId = typeof body?.postId === 'string' ? body.postId : '';
  const commentId = typeof body?.commentId === 'string' ? body.commentId : '';
  const authorId = typeof body?.author?.id === 'string' ? body.author.id : undefined;
  if (postId && commentId) {
    await cleanupDeletedComment(postId, commentId, authorId).catch(() => {});
  }
  return c.json({ status: 'ok' });
});
