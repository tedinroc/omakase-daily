export type FlavorSeal = 'rich' | 'bright' | 'base' | 'pour';

export type CourseNumber = 1 | 2 | 3;

export interface DishDef {
  id: number;
  slug: string;
  name: string;
  subtitle: string;
  seal: FlavorSeal;
  baseFlavor: number;
  /** Concise <= 4-word badge shown on tile */
  chip: string;
  /** Crisp 1-line rule shown in the fixed mobile inspector bar */
  ruleShort: string;
  /** Optional Encore retrigger directions (never chains into another Encore) */
  encoreDirs?: readonly ('left' | 'up' | 'right' | 'down')[];
}

export interface GlazeDef {
  id: number;
  slug: string;
  name: string;
  badge: string;
  ruleShort: string;
}

export interface CriticRuleDef {
  id: number;
  slug: string;
  name: string;
  shortTag: string;
  ruleShort: string;
}

export interface DailySeedConfig {
  dayNumber: number;
  date: string; // YYYY-MM-DD (UTC)
  criticRuleId: number;
  bonusSlot: number; // 0..8 — highlighted gold-leaf cell (+50% base flavor)
  freshDishIds: readonly [number, number, number]; // 3 highlighted daily-catch dishes (+25 base flavor)
  /** Verified solver targets for 3-Lantern Mastery & Day-0 House Sensei benchmarks */
  targets: {
    apprentice: number;
    sousChef: number;
    itamae: number;
  };
  /** 3 curated tomorrow-rule vote options */
  voteOptionIds: readonly [number, number, number];
}

export interface PlacementEntry {
  slot: number; // 0..8 (row * 3 + col)
  dishId: number; // 0..11
  course: CourseNumber; // 1 | 2 | 3
}

export interface OmakaseSubmission {
  placements: readonly PlacementEntry[]; // exactly 9 entries: 3 per course
  glazeId: number; // 0 | 1 | 2
}

export type CascadeStepKind = 'base' | 'synergy' | 'multiply' | 'encore' | 'critic' | 'glaze';

export interface CascadeStep {
  course: CourseNumber;
  slot: number;
  sourceSlot?: number;
  dishId: number;
  kind: CascadeStepKind;
  label: string;
  flavorDelta: number;
  /** Change in harmonyTenths (10 = x1.0) or multiplicative factor description */
  harmonyDeltaTenths: number;
  /** If multiplicative, numerator/denominator applied to harmonyTenths */
  harmonyMultLabel?: string;
  runningFlavor: number;
  runningHarmonyTenths: number;
  isEncore: boolean;
}

export interface CourseEvaluation {
  course: CourseNumber;
  flavor: number;
  harmonyTenths: number;
  courseScore: number;
  steps: CascadeStep[];
}

export interface OmakaseEvaluation {
  valid: boolean;
  error?: string;
  courses: [CourseEvaluation, CourseEvaluation, CourseEvaluation];
  totalScore: number;
  lanterns: 0 | 1 | 2 | 3;
  rankTitle: 'Apprentice' | 'Sous-Chef' | 'Master' | 'Grand Itamae';
  archetypeName: string;
  layoutHash: string;
  /** Spoiler-free 3x3 flavor seal emoji summary for pinned thread */
  sealGridText: string;
}

export interface LivePreviewArc {
  fromSlot: number;
  toSlot: number;
  label: string;
  tone: 'gold' | 'vermilion' | 'jade' | 'indigo';
}

export interface ShowcaseMenu {
  id: string;
  authorLabel: string;
  isHouseSensei: boolean;
  archetypeName: string;
  score: number;
  lanterns: 0 | 1 | 2 | 3;
  nods: number;
  submission: OmakaseSubmission;
}

export interface LeaderboardEntry {
  rank: number;
  authorLabel: string;
  score: number;
  lanterns: 0 | 1 | 2 | 3;
  archetypeName: string;
  isSelf: boolean;
  isHouseSensei: boolean;
}
