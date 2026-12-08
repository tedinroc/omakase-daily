import { telemetry } from '@devvit/analytics/client/reddit';

/**
 * Isolated zero-PII Devvit Journeys client adapter.
 * Every call is wrapped safely so denied receipts on un-allowlisted dev apps
 * never log unhandled rejections or stall gameplay interactions.
 */
function safeFire(fn: () => unknown): void {
  try {
    void Promise.resolve(fn()).catch(() => {});
  } catch {
    // ignore telemetry errors in local preview or un-allowlisted dev environments
  }
}

export const journeys = {
  appReady(): void {
    safeFire(() => telemetry.appReady());
  },
  start(): void {
    safeFire(() => telemetry.startJourney());
  },
  courseServed(course: 1 | 2 | 3): void {
    safeFire(() => telemetry.interaction({ action: `course_${course}_served` }));
    safeFire(() =>
      telemetry.progress({
        progress: course === 1 ? 0.33 : course === 2 ? 0.66 : 0.95,
        action: `course_${course}_locked`,
      })
    );
  },
  finish(won: boolean, score: number): void {
    safeFire(() =>
      telemetry.endJourney({
        complete: true,
        game: { win: won, score },
      })
    );
  },
  showcaseReplayed(): void {
    safeFire(() => telemetry.interaction({ action: 'showcase_replayed' }));
  },
  voteCast(): void {
    safeFire(() => telemetry.interaction({ action: 'tomorrow_vote_cast' }));
  },
  sharedReceipt(): void {
    safeFire(() => telemetry.interaction({ action: 'receipt_shared' }));
  },
};
