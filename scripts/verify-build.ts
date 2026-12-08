import fs from 'node:fs';
import path from 'node:path';
import { getDishSvg, getSharedDishDefsSvg } from '../src/client/dishArt.ts';

const ROOT = process.cwd();
const errors: string[] = [];

function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

// 1. P0-1 Gate: Strictly ONE @devvit/server/context.js inside dist/server/index.cjs.map!
const mapPath = path.join(ROOT, 'dist/server/index.cjs.map');
check(fs.existsSync(mapPath), 'Missing dist/server/index.cjs.map — run npm run build first.');
if (fs.existsSync(mapPath)) {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8')) as { sources?: string[] };
  const ctxSources = (map.sources ?? []).filter((s) => s.includes('server/context'));
  check(
    ctxSources.length === 1,
    `P0-1 REGRESSION: Expected strictly 1 @devvit/server/context.js in server bundle, found ${ctxSources.length}: ${ctxSources.join(', ')}`
  );
}

// 2. P0-2 Gate: Zero HTTP 400 returns in Devvit menu/form UiResponse handlers
for (const rel of ['src/server/routes/menu.ts', 'src/server/routes/forms.ts']) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  check(
    !/c\.json<UiResponse>\([\s\S]*?,\s*400\s*\)/.test(txt),
    `P0-2 REGRESSION: Found HTTP 400 UiResponse in ${rel}`
  );
}

// 3. P0-3 Gate: reset-progress parses MenuItemRequest.targetId
const menuTxt = fs.readFileSync(path.join(ROOT, 'src/server/routes/menu.ts'), 'utf8');
check(menuTxt.includes('targetId'), 'P0-3 REGRESSION: menu.ts missing MenuItemRequest.targetId support');

// 4. P0-4 Gate: cleanupPostData releases dailyPost key & postShares Hash
const postTxt = fs.readFileSync(path.join(ROOT, 'src/server/core/post.ts'), 'utf8');
check(
  postTxt.includes('KEYS.dailyPost(dateToRelease)') && postTxt.includes('KEYS.postShares(postId)'),
  'P0-4 REGRESSION: post.ts cleanupPostData missing dailyPost release or postShares Hash cleanup'
);

// 5. P0-5 Gate: Zero duplicate <defs> IDs across all 12 rendered dishes + shared defs sprite
const defsSvg = getSharedDishDefsSvg();
const defIds = Array.from(defsSvg.matchAll(/\bid="([^"]+)"/g)).map((m) => m[1]!);
check(new Set(defIds).size === defIds.length && defIds.length >= 10, 'P0-5 REGRESSION: Shared SVG defs IDs invalid or duplicated.');
for (let id = 0; id < 12; id++) {
  const dishSvg = getDishSvg(id);
  check(!/\bid="/.test(dishSvg), `P0-5 REGRESSION: Dish SVG #${id} contains duplicate DOM id="..."`);
  check(!/<defs[\s>]/i.test(dishSvg), `P0-5 REGRESSION: Dish SVG #${id} contains inline <defs>`);
}

// 6. P1-1 Gate: Zero innerHTML template interpolations of authorLabel or archetypeName + zero @devvit/cache PII leak
const gameTs = fs.readFileSync(path.join(ROOT, 'src/client/game.ts'), 'utf8');
check(
  !/innerHTML\s*=\s*`[^`]*?(authorLabel|archetypeName)/.test(gameTs),
  'P1-1 REGRESSION: Potential DOM XSS innerHTML interpolation found in src/client/game.ts'
);
const apiTs = fs.readFileSync(path.join(ROOT, 'src/server/routes/api.ts'), 'utf8');
check(
  !apiTs.includes('@devvit/cache') && !/\bcache\s*\(/.test(apiTs),
  'PII REGRESSION: api.ts must use pure RAM Map for username cache (never @devvit/cache which writes to Redis)'
);

// 7. Compliance Gate: Zero banned trademarks, gambling terms, external URLs, localStorage, inline handlers, or CJK
const banned = [
  /\bbalatro\b/i,
  /\bmichelin\b/i,
  /\bsnoo\b/i,
  /\bluck be a landlord\b/i,
  /\bante\b/i,
  /\bblind\b/i,
  /\bchips\b/i,
  /\bwager\b/i,
  /\bjackpot\b/i,
  /\bpoker\b/i,
  /\bblackjack\b/i,
  /\bcasino\b/i,
  /\bslot machine\b/i,
  /\breroll\b/i,
  /\bbento\b/i,
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const submissionDocs = [
  'submission_kit/DEVPOST_SUBMISSION.md',
  'submission_kit/VIDEO_SCRIPT_52S.md',
  'submission_kit/FEEDBACK_SURVEY_DRAFT.md',
].map((rel) => path.join(ROOT, rel));

for (const file of [
  ...walk(path.join(ROOT, 'src')),
  path.join(ROOT, 'README.md'),
  path.join(ROOT, 'devvit.json'),
  ...submissionDocs,
]) {
  if (!fs.existsSync(file)) continue;
  const txt = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  check(!/[\u4e00-\u9fff]/.test(txt), `CJK character found in ${rel}`);
  for (const pat of banned) {
    const m = txt.match(pat);
    if (m) check(false, `Banned term "${m[0]}" found in ${rel}`);
  }
  if (rel.startsWith('src/client/')) {
    check(!/\b(localStorage|sessionStorage)\b/.test(txt), `Forbidden web storage in ${rel}`);
    if (file.endsWith('.html')) {
      check(!/\bon[a-z]+\s*=/i.test(txt), `Inline event handler in ${rel}`);
    }
    for (const m of txt.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
      if (!m[0].includes('w3.org/2000/svg')) {
        check(false, `External URL in client ${rel}: ${m[0]}`);
      }
    }
  }
}

// 8. Verify devvit.json entrypoints exist in dist/ and no hardcoded dev subreddit or deprecated inline flag
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'devvit.json'), 'utf8')) as {
  post: { dir: string; entrypoints: Record<string, { entry: string; inline?: boolean }> };
  server: { dir: string; entry: string };
  dev?: { subreddit?: string };
};
check(
  !cfg.dev?.subreddit ||
    !/^(omakase_daily_test|your_subreddit|test_sub|placeholder)$/i.test(cfg.dev.subreddit),
  `P1-9 REGRESSION: devvit.json contains placeholder dev.subreddit (${cfg.dev?.subreddit ?? ''})`
);
check(
  cfg.post.entrypoints.default?.inline === undefined,
  'P2 REGRESSION: Remove deprecated post.entrypoints.default.inline from devvit.json'
);
for (const [name, ep] of Object.entries(cfg.post.entrypoints)) {
  const p = path.join(ROOT, cfg.post.dir, ep.entry);
  check(fs.existsSync(p), `Missing built client entrypoint ${name}: ${p}`);
}
check(
  fs.existsSync(path.join(ROOT, cfg.server.dir, cfg.server.entry)),
  `Missing built server entrypoint: ${cfg.server.dir}/${cfg.server.entry}`
);

if (errors.length > 0) {
  console.error('DEPLOY BUILD VERIFICATION FAILED:');
  for (const e of errors) console.error('  ✗', e);
  process.exit(1);
}

console.log('DEPLOY BUILD VERIFICATION PASSED 100% (P0-1..P0-5, P1-1, CSP, Entrypoints, Zero Banned Terms)');
