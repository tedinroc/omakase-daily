import { Hono } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';

export const journeys = new Hono();

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function nonEmpty(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

journeys.post('/journey/app-ready', async (c) => {
  try {
    return c.json(await telemetry.appReady());
  } catch {
    return c.json({ ok: false });
  }
});

journeys.post('/journey/start', async (c) => {
  try {
    return c.json(await telemetry.startJourney());
  } catch {
    return c.json({ ok: false });
  }
});

journeys.post('/journey/progress', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body) || !nonEmpty(body.journeyId) || typeof body.progress !== 'number') {
    return c.json({ error: 'Invalid progress payload.' }, 400);
  }
  const progress = Math.max(0, Math.min(1, Number.isFinite(body.progress) ? body.progress : 0));
  try {
    return c.json(
      await telemetry.journeyProgress({
        journeyId: body.journeyId,
        progress,
        ...(nonEmpty(body.action) ? { action: body.action } : {}),
        ...(nonEmpty(body.actionDetails) ? { actionDetails: body.actionDetails } : {}),
      })
    );
  } catch {
    return c.json({ ok: false });
  }
});

journeys.post('/journey/interaction', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body) || !nonEmpty(body.action)) {
    return c.json({ error: 'Invalid interaction payload.' }, 400);
  }
  try {
    return c.json(
      await telemetry.journeyInteraction({
        journeyId: nonEmpty(body.journeyId) ? body.journeyId : '',
        action: body.action,
        actionDetails: typeof body.actionDetails === 'string' ? body.actionDetails : '',
      })
    );
  } catch {
    return c.json({ ok: false });
  }
});

journeys.post('/journey/end', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body) || !nonEmpty(body.journeyId)) {
    return c.json({ error: 'Invalid end payload.' }, 400);
  }
  const game = isRecord(body.game) && typeof body.game.win === 'boolean' && typeof body.game.score === 'number'
    ? { win: body.game.win, score: body.game.score }
    : undefined;
  try {
    return c.json(
      await telemetry.endJourney({
        journeyId: body.journeyId,
        complete: typeof body.complete === 'boolean' ? body.complete : true,
        ...(game ? { game } : {}),
      })
    );
  } catch {
    return c.json({ ok: false });
  }
});
