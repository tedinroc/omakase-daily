import type { CriticRuleDef, DishDef, FlavorSeal, GlazeDef } from './types.ts';

export const SEAL_META: Record<
  FlavorSeal,
  { label: string; color: string; symbol: string; emoji: string }
> = {
  rich: { label: 'RICH', color: '#D94B38', symbol: '●', emoji: '🔴' },
  bright: { label: 'BRIGHT', color: '#4E9A5E', symbol: '▲', emoji: '🟢' },
  base: { label: 'BASE', color: '#E0A838', symbol: '■', emoji: '🟡' },
  pour: { label: 'POUR', color: '#4A7FB5', symbol: '◆', emoji: '🔵' },
};

/**
 * Exactly 12 iconic Kyoto dishes across 4 seals (3 per seal).
 * Zero gambling terminology, zero third-party trademarks, concise <=4-word visual badges.
 */
export const DISHES: readonly DishDef[] = [
  {
    id: 0,
    slug: 'otoro',
    name: 'Otoro',
    subtitle: 'Marbled Bluefin Belly',
    seal: 'rich',
    baseFlavor: 175,
    chip: '+175',
    ruleShort: '+175 base Flavor · Pure Rich powerhouse',
  },
  {
    id: 1,
    slug: 'unagi',
    name: 'Unagi',
    subtitle: 'Charred Tare Eel',
    seal: 'rich',
    baseFlavor: 70,
    chip: '×2/Crs',
    ruleShort: '70 Flavor · Doubles each Course locked (70→140→280)',
  },
  {
    id: 2,
    slug: 'uni',
    name: 'Uni',
    subtitle: 'Hokkaido Sea Urchin',
    seal: 'rich',
    baseFlavor: 60,
    chip: '+55/Seal',
    ruleShort: '60 + 55 Flavor per unique seal in row + col',
  },
  {
    id: 3,
    slug: 'wasabi',
    name: 'Wasabi',
    subtitle: 'Fresh Grated Root',
    seal: 'bright',
    baseFlavor: 30,
    chip: '+×0.8/●',
    ruleShort: '+×0.8 Harmony per adjacent RICH dish',
  },
  {
    id: 4,
    slug: 'yuzu',
    name: 'Yuzu',
    subtitle: 'Kyoto Citrus Zest',
    seal: 'bright',
    baseFlavor: 40,
    chip: '×1.5●',
    ruleShort: '×1.5 Harmony if beside a RICH dish (Encore: +×1.0)',
  },
  {
    id: 5,
    slug: 'shiso',
    name: 'Shiso',
    subtitle: 'Aromatic Perilla Leaf',
    seal: 'bright',
    baseFlavor: 35,
    chip: '+×0.6/Row',
    ruleShort: '+×0.6 Harmony per other dish in its row',
  },
  {
    id: 6,
    slug: 'tamago',
    name: 'Tamago',
    subtitle: 'Layered Sweet Omelette',
    seal: 'base',
    baseFlavor: 65,
    chip: '+45/Adj',
    ruleShort: '65 + 45 Flavor per adjacent dish on tray',
  },
  {
    id: 7,
    slug: 'tempura',
    name: 'Tempura',
    subtitle: 'Lacy Crispy Prawn',
    seal: 'base',
    baseFlavor: 90,
    chip: '+×1.2 Crn',
    ruleShort: '+×1.2 Harmony in a corner (+×0.7 on edge)',
  },
  {
    id: 8,
    slug: 'ikura',
    name: 'Ikura',
    subtitle: 'Glazed Salmon Roe',
    seal: 'base',
    baseFlavor: 50,
    chip: '+35/■●',
    ruleShort: '50 + 35 Flavor per BASE or RICH dish on tray',
  },
  {
    id: 9,
    slug: 'matcha',
    name: 'Matcha',
    subtitle: 'Whisked Uji Ceremonial Tea',
    seal: 'pour',
    baseFlavor: 25,
    chip: '↻ ←↑',
    ruleShort: 'Encore! Re-fires Left & Above dishes once',
    encoreDirs: ['left', 'up'],
  },
  {
    id: 10,
    slug: 'sake',
    name: 'Sake',
    subtitle: 'Chilled Junmai Carafe',
    seal: 'pour',
    baseFlavor: 30,
    chip: '×1.6 3+',
    ruleShort: '×1.6 Harmony with 3+ seals on tray (Encore: +×1.1)',
  },
  {
    id: 11,
    slug: 'dashi',
    name: 'Dashi',
    subtitle: 'Golden Kombu Broth',
    seal: 'pour',
    baseFlavor: 40,
    chip: '↻ →↓',
    ruleShort: 'Encore! Re-fires Right & Below dishes once',
    encoreDirs: ['right', 'down'],
  },
] as const;

export const DISH_BY_ID: ReadonlyMap<number, DishDef> = new Map(DISHES.map((d) => [d.id, d]));

export const GLAZES: readonly GlazeDef[] = [
  {
    id: 0,
    slug: 'tare',
    name: 'Aged Tare',
    badge: 'Corners +×0.5',
    ruleShort: 'Each corner dish adds +×0.5 Harmony every course',
  },
  {
    id: 1,
    slug: 'ponzu',
    name: 'Citrus Ponzu',
    badge: 'BRIGHT +60',
    ruleShort: 'Each BRIGHT dish gains +60 Flavor & +×0.4 Harmony',
  },
  {
    id: 2,
    slug: 'goldleaf',
    name: 'Kinpaku Gold',
    badge: 'Course 3 ×1.4',
    ruleShort: 'Course 3 Grand Tasting Harmony multiplied by ×1.4',
  },
] as const;

/**
 * 10 curated Critic Craving modifiers rotated daily & selectable via Tomorrow's Kitchen Special vote.
 */
export const CRITIC_RULES: readonly CriticRuleDef[] = [
  {
    id: 0,
    slug: 'ocean-feast',
    name: 'Ocean Feast',
    shortTag: 'RICH +55',
    ruleShort: 'Every RICH dish gains +55 Flavor each course',
  },
  {
    id: 1,
    slug: 'corner-sear',
    name: 'Charred Corners',
    shortTag: 'Corners +×0.5',
    ruleShort: 'Each corner dish grants +×0.5 Harmony each course',
  },
  {
    id: 2,
    slug: 'diagonal-zen',
    name: 'Diagonal Zen',
    shortTag: 'Diag +50',
    ruleShort: 'Main diagonal (3 corner-to-corner tiles) gain +50 Flavor',
  },
  {
    id: 3,
    slug: 'tea-ceremony',
    name: 'Tea Ceremony',
    shortTag: 'POUR +×0.7',
    ruleShort: 'Every POUR dish grants +×0.7 Harmony each course',
  },
  {
    id: 4,
    slug: 'center-stage',
    name: 'Center Stage',
    shortTag: 'Center ×2 Flv',
    ruleShort: 'Center dish doubles its base Flavor',
  },
  {
    id: 5,
    slug: 'rainbow-rows',
    name: 'Seasonal Rows',
    shortTag: '3-Seal Row +×1.0',
    ruleShort: 'Each full row with 3 unique seals adds +×1.0 Harmony',
  },
  {
    id: 6,
    slug: 'first-impression',
    name: 'Opening Spark',
    shortTag: 'Course 1 ×2.8',
    ruleShort: 'Course 1 tasting Harmony is boosted by ×2.8',
  },
  {
    id: 7,
    slug: 'bright-palate',
    name: 'Bright Palate',
    shortTag: 'BRIGHT +×0.5',
    ruleShort: 'Every BRIGHT dish grants +×0.5 Harmony each course',
  },
  {
    id: 8,
    slug: 'foundation-craft',
    name: 'Artisan Base',
    shortTag: 'BASE +55',
    ruleShort: 'Every BASE dish gains +55 Flavor each course',
  },
  {
    id: 9,
    slug: 'grand-finale',
    name: 'Grand Finale',
    shortTag: 'Course 3 ×1.25',
    ruleShort: 'Course 3 Grand Tasting Harmony is boosted by ×1.25',
  },
] as const;

export const CRITIC_BY_ID: ReadonlyMap<number, CriticRuleDef> = new Map(
  CRITIC_RULES.map((r) => [r.id, r])
);

export const CORNERS = new Set([0, 2, 6, 8]);
export const MAIN_DIAGONAL = new Set([0, 4, 8]);
export const EDGES = new Set([1, 3, 5, 7]);
