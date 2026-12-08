# OMAKASE — Daily 3-Course Kyoto Tasting Puzzle for Reddit

**Build a 3-course Kyoto tasting tray in 60 seconds. Line up dish combos, watch top community menus replay live on your board, and vote on tomorrow's daily rule.**

Built for Reddit on **Devvit Web 0.15.6** with zero external runtime dependencies, custom SVG ceramic art, and a local Karplus-Strong WebAudio engine.

---

## How to Play

Every UTC day opens a fresh **OMAKASE Counter** shared across the subreddit. Everyone gets the same **12 Daily Catch dishes**, the same **3 Fresh Catch (`+25`) dishes**, the same **Gold-Leaf Bonus Cell (`×1.5`)**, and the same **Daily Critic Craving** rule.

1. **Pick a Glaze:** Choose *Aged Tare*, *Citrus Ponzu*, or *Kinpaku Gold* before serving Course 1 (your Glaze locks once Course 1 is served).
2. **Play 3 Locking Courses (3 dishes per course):**
   - **Course 1 (Starter):** Place 3 dishes on the 3×3 tray (`1` → `9` reading order) and tap **Serve Course 1**. Live `EST` readouts preview your score before locking. Those 3 dishes stay locked on the tray and score again in Course 2 and Course 3.
   - **Course 2 (Main):** Place 3 more dishes around your locked Course 1 plates and serve all 6 together.
   - **Course 3 (Grand Tasting):** Fill the remaining 3 wells and serve the full 9-dish cascade.
3. **Order and Adjacency:** The tray scores left-to-right, top-to-bottom (`1`–`9`). Dashed synergy arcs show live connections as you draft. Put additive Flavor/Harmony builders early, Encore triggers (*Matcha* `←↑`, *Dashi* `→↓`) next to non-Encore engines, and multiplicative finishers (*Yuzu* `×1.5`, *Sake* `×1.6`) late (multipliers apply once per course, then add flat Harmony on Encore hits).
4. **Replays, Leaderboard, and Tomorrow's Rule:**
   - Clear today's calibrated **1 / 2 / 3-Lantern** targets.
   - **Replays:** Watch top community layouts—plus 3 clearly labeled **House Sensei** benchmark runs (*Haru*, *Ren*, *Kenji*)—replay their Course 3 cascade live on your tray with synced Glaze and board state, and tap the flame icon to send a **Chef's Nod**.
   - **Top 10:** Check today's ranked subreddit leaderboard.
   - **Tomorrow:** Vote on 3 candidate Critic Cravings. The winning rule automatically shapes tomorrow's `09:00 UTC` post and shows a **★ COMMUNITY PICK** badge.
   - **Opt-In Receipt Sharing:** Tap **Share as u/You** to reply under today's single pinned score comment with your score, Lanterns, menu title, Glaze, peak Harmony, and a spoiler-free 3×3 seal grid. Nothing ever auto-posts.

### Moderator Controls

Installing OMAKASE schedules one daily counter post at `09:00 UTC` (plus an initial counter on install). Three moderator actions are built into the Reddit menus:

- **Subreddit Menu → `Open today's OMAKASE counter`**: Creates or opens today's canonical UTC counter post (idempotent).
- **Subreddit Menu → `Create extra OMAKASE test day`**: Opens a form to spawn a test counter with any of the 10 Critic Cravings.
- **Post Menu → `Debug: reset my daily tasting`**: Resets your own ranked run on that post for testing.

### Privacy & Data Hygiene

- **Guest Play:** Logged-out visitors can play all 3 courses and watch House Sensei replays with zero walls.
- **No Stored Usernames:** OMAKASE never writes Reddit usernames or PII to Redis. Records are keyed by opaque user IDs and display names are resolved via `reddit.getUserById()` with a short in-memory cache.
- **Retention & Cleanup:** Post-scoped Redis keys carry 30-day TTLs, vote keys carry 7-day TTLs, and `onPostDelete` / `onCommentDelete` triggers clean up deleted posts and receipts.
- **Support:** Use Reddit's native report tools or Modmail for bugs or moderation issues.

---

## Architecture & Technical Overview

### Stack
- **Platform:** `devvit@0.15.6`, `@devvit/web@0.15.6`, `@devvit/start@0.15.6`, `@devvit/analytics@0.15.6` (single deduplicated `@devvit/server` context verified pre-deploy)
- **Backend:** Hono (`hono@4.13.17`) on `@hono/node-server`, Devvit Redis (Strings, Hashes, Sorted Sets), Devvit Scheduler (`0 9 * * *`), Devvit Journeys (`/api/telemetry`)
- **Frontend:** Vanilla TypeScript + Vite (`vite@7.3.5`), custom top-down SVG dish art (`src/client/dishArt.ts`), concert-tuned Karplus-Strong & modal Kyoto WebAudio engine (`src/client/audio.ts`)
- **Bundle Footprint:** Inline splash (`splash.html` + shared assets) ~51 KB uncompressed (~17 KB gzipped); full `dist/client` ~129 KB uncompressed (~41 KB gzipped, `sourcemap: false`, zero external fetches or fonts, strict CSP compliant)

### Shared Fixed-Point Engine (`src/shared/engine.ts`)
- Pure integer fixed-point math (`flavor` capped at `50,000`, `harmonyTenths` where `10 = ×1.0` capped at `2,000`, total score capped at `9,999,999`).
- **Provable Encore Termination:** *Matcha* and *Dashi* only re-trigger adjacent non-Encore dishes (`depth <= 1`), eliminating infinite loops and evaluating in `< 0.05 ms` on both client and server.
- **Server-Authoritative Scoring:** `POST /api/serve` validates input structure, recomputes all 3 courses server-side, locks each signed-in player's first ranked run with `redis.hSetNX`, writes a composite tie-break score to the daily ZSet, and deduplicates Critic's Counter replays by `layoutHash`.

### Project Layout
```text
src/
  shared/
    types.ts            # Shared TypeScript models
    catalog.ts          # 12 dishes, 3 glazes, 10 Critic Cravings
    engine.ts           # Deterministic 3-course evaluator & live preview arcs
    houseSensei.ts      # 3 Day-0 House Sensei par benchmarks (1/2/3 Lanterns)
    engine.test.ts      # Node built-in unit tests (13 engine/balance tests)
  server/
    index.ts            # Hono app mounting /api, /internal, /api/telemetry
    core/post.ts        # Idempotent daily post creation, 60s lease lock, TTLs, cleanup
    core/streak.test.ts # Server streak, voting gate & ID normalization tests (5 tests)
    routes/api.ts       # /splash, /state, /serve, /nod, /vote-tomorrow, /share-score
    routes/menu.ts      # 3 moderator menu actions
    routes/forms.ts     # Extra test day form handler
    routes/triggers.ts  # Daily cron, onAppInstall, onPostDelete, onCommentDelete
    routes/journeys.ts  # Devvit Journeys Hono telemetry adapter
  client/
    splash.html/css/ts  # Zero-scroll inline feed card (288px–880px)
    game.html/css/ts    # Expanded tray, live SVG arcs, cascade & 3-tab results
    dishArt.ts          # 12 top-down Kyoto ceramic dish SVGs + hoisted shared defs
    icons.ts            # Inline SVG UI icons (lanterns, flame, lock, sound)
    audio.ts            # Concert-tuned Karplus-Strong & modal Kyoto WebAudio engine
    journeys.ts         # Fail-safe client telemetry wrapper
scripts/
  verify-seeds.ts       # 35-day Monte Carlo + simulated annealing balance verifier
  verify-build.ts       # Automated deploy gate (single AsyncLocalStorage, XSS, SVG defs, CSP)
```

### Local Verification Commands
```bash
npm install
npm run type-check    # TypeScript checks across shared, client, server, vite
npm run test:unit     # 18 unit tests (engine, null guards, Peak Harmony, Senseis, streaks, vote gate)
npm run verify:seeds  # 35-day balance gate (35/35 multi-glaze & 1/2/3L Senseis)
npm run build         # Production Vite + Devvit bundle into dist/client and dist/server
npm run verify:build  # Deploy gate (single AsyncLocalStorage, XSS, SVG defs, PII, CSP, entrypoints)
```

### Deploying to a Devvit Test Subreddit
```bash
npx devvit login
npm run deploy                                           # 1st run: creates private _dev test sub + uploads v0.0.1
# After ANY subsequent update or after stopping `devvit playtest`, lock the static @latest install:
npx devvit install <your_dev_subreddit> omakase-daily@latest
```

> **Hackathon Judging Notes:** Install [`devvit-dev-bot`](https://developers.reddit.com/apps/devvit-dev-bot) on your test subreddit so judges can access private `_dev` test subs. Do **not** run `devvit publish` or upload changes during the judging period.

---

## License

MIT
