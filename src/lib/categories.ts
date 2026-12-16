/**
 * Single source of truth for category presentation.
 *
 * Replaces the per-page `categoryConfig` maps that had drifted across
 * index.astro, best/index.astro, tools/index.astro and compare/index.astro,
 * each carrying its own copy of the emoji and a different colour for the same
 * category.
 *
 * Two deliberate changes from what those maps held:
 *
 * 1. Icons are stroke SVG paths, not emoji. Emoji render as a different
 *    typeface on every platform and read as informal — the opposite of the
 *    signal a reference directory wants.
 *
 * 2. Each category carries one hue, taken from the Categories dropdown in the
 *    site header so that a dot there, a pill on a tool card and a card hover
 *    on the home page all read as the same category. The dropdown's dots are
 *    the Tailwind *-400 step; everything else is derived from that hue.
 */

export type CategoryName =
  | 'CI/CD'
  | 'Code Assistant'
  | 'Monitoring'
  | 'Testing'
  | 'Security'
  | 'IaC'
  | 'AI Code Review'
  | 'AIOps';

export interface CategoryMeta {
  /** URL segment under /category/ */
  slug: string;
  /** Inner markup for a 24x24 SVG with stroke="currentColor" */
  icon: string;
  /** One line used as the category card's supporting text */
  blurb: string;
  /** Tailwind classes for this category's hue, all from one base colour */
  colors: CategoryColors;
}

export interface CategoryColors {
  /** Pill background, text and border on a tool card */
  pill: string;
  /** The dot inside that pill, matching the header dropdown exactly */
  dot: string;
  /**
   * Hover text colour for a category card's title and icon. The 700 step, not
   * 600: amber, green, orange and cyan at 600 sit between 3.1:1 and 3.6:1 on
   * white, under WCAG AA. At 700 every hue clears 4.9:1.
   */
  hoverText: string;
  /** Hover background for a category card's icon tile */
  hoverIconBg: string;
  /** Hover border for a category card */
  hoverBorder: string;
  /** Solid text colour in this hue, for small links on a tool card */
  text: string;
  /** The accent rule across the top of a tool card on hover */
  bar: string;
  /**
   * The hue as a bare CSS value, for `--card-accent`. .card-hover in
   * global.css sets a tool card's hover border from this, falling back to
   * violet for the cards that are not tied to a category.
   */
  accentVar: string;
}

const s = (d: string) => `<path d="${d}" />`;

/**
 * Tailwind cannot see a class name it has to build at runtime, so every class
 * is written out in full here rather than interpolated from the hue.
 */
const COLORS: Record<string, CategoryColors> = {
  blue:   { pill: 'bg-blue-50 text-blue-700 border-blue-200',       dot: 'bg-blue-400',   hoverText: 'group-hover:text-blue-700',   hoverIconBg: 'group-hover:bg-blue-50',   hoverBorder: 'hover:border-blue-300' , text: 'text-blue-700', bar: 'bg-gradient-to-r from-blue-400 to-blue-600', accentVar: 'var(--color-blue-300)' },
  purple: { pill: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-400', hoverText: 'group-hover:text-purple-700', hoverIconBg: 'group-hover:bg-purple-50', hoverBorder: 'hover:border-purple-300' , text: 'text-purple-700', bar: 'bg-gradient-to-r from-purple-400 to-purple-600', accentVar: 'var(--color-purple-300)' },
  green:  { pill: 'bg-green-50 text-green-700 border-green-200',    dot: 'bg-green-400',  hoverText: 'group-hover:text-green-700',  hoverIconBg: 'group-hover:bg-green-50',  hoverBorder: 'hover:border-green-300' , text: 'text-green-700', bar: 'bg-gradient-to-r from-green-400 to-green-600', accentVar: 'var(--color-green-300)' },
  red:    { pill: 'bg-red-50 text-red-700 border-red-200',          dot: 'bg-red-400',    hoverText: 'group-hover:text-red-700',    hoverIconBg: 'group-hover:bg-red-50',    hoverBorder: 'hover:border-red-300' , text: 'text-red-700', bar: 'bg-gradient-to-r from-red-400 to-red-600', accentVar: 'var(--color-red-300)' },
  orange: { pill: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-400', hoverText: 'group-hover:text-orange-700', hoverIconBg: 'group-hover:bg-orange-50', hoverBorder: 'hover:border-orange-300' , text: 'text-orange-700', bar: 'bg-gradient-to-r from-orange-400 to-orange-600', accentVar: 'var(--color-orange-300)' },
  cyan:   { pill: 'bg-cyan-50 text-cyan-700 border-cyan-200',       dot: 'bg-cyan-400',   hoverText: 'group-hover:text-cyan-700',   hoverIconBg: 'group-hover:bg-cyan-50',   hoverBorder: 'hover:border-cyan-300' , text: 'text-cyan-700', bar: 'bg-gradient-to-r from-cyan-400 to-cyan-600', accentVar: 'var(--color-cyan-300)' },
  indigo: { pill: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-400', hoverText: 'group-hover:text-indigo-700', hoverIconBg: 'group-hover:bg-indigo-50', hoverBorder: 'hover:border-indigo-300' , text: 'text-indigo-700', bar: 'bg-gradient-to-r from-indigo-400 to-indigo-600', accentVar: 'var(--color-indigo-300)' },
  pink:   { pill: 'bg-pink-50 text-pink-700 border-pink-200',       dot: 'bg-pink-400',   hoverText: 'group-hover:text-pink-700',   hoverIconBg: 'group-hover:bg-pink-50',   hoverBorder: 'hover:border-pink-300' , text: 'text-pink-700', bar: 'bg-gradient-to-r from-pink-400 to-pink-600', accentVar: 'var(--color-pink-300)' },
  amber:  { pill: 'bg-amber-50 text-amber-700 border-amber-200',    dot: 'bg-amber-400',  hoverText: 'group-hover:text-amber-700',  hoverIconBg: 'group-hover:bg-amber-50',  hoverBorder: 'hover:border-amber-300' , text: 'text-amber-700', bar: 'bg-gradient-to-r from-amber-400 to-amber-600', accentVar: 'var(--color-amber-300)' },
};

/** Falls back to the old neutral treatment for a category not in CATEGORIES. */
const NEUTRAL: CategoryColors = {
  pill: 'bg-gray-50 text-text-muted border-border',
  dot: 'bg-gray-300',
  hoverText: 'group-hover:text-primary',
  hoverIconBg: 'group-hover:bg-primary/5',
  hoverBorder: 'hover:border-primary/40',
  text: 'text-primary',
  bar: 'bg-gradient-to-r from-primary to-accent',
  accentVar: '#c4b5fd',
};

export const CATEGORIES: Record<CategoryName, CategoryMeta> = {
  'CI/CD': {
    slug: 'ci-cd',
    // circular arrows — a pipeline that runs repeatedly
    icon: s('M21 2v6h-6') + s('M3 12a9 9 0 0 1 15-6.7L21 8') + s('M3 22v-6h6') + s('M21 12a9 9 0 0 1-15 6.7L3 16'),
    blurb: 'Build, test and deploy pipelines',
    colors: COLORS.blue,
  },
  'Code Assistant': {
    slug: 'code-assistant',
    // angle brackets with a caret
    icon: s('m18 16 4-4-4-4') + s('m6 8-4 4 4 4') + s('m14.5 4-5 16'),
    blurb: 'Completion, generation and pair programming',
    colors: COLORS.purple,
  },
  Monitoring: {
    slug: 'monitoring',
    // waveform on a baseline
    icon: s('M3 12h4l3-9 4 18 3-9h4'),
    blurb: 'Metrics, logs, traces and alerting',
    colors: COLORS.green,
  },
  Testing: {
    slug: 'testing',
    // flask
    icon: s('M9 2v6.5L3.8 17A2 2 0 0 0 5.5 20h13a2 2 0 0 0 1.7-3L15 8.5V2') + s('M8 2h8') + s('M6.5 15h11'),
    blurb: 'Automated, visual and end-to-end testing',
    // Was orange, which the brand accent has since taken. A category hue has to
    // mean "this category" and nothing else; sharing one with the brand made a
    // Testing pill read as a site accent. Pink was the free hue in the ramp.
    colors: COLORS.pink,
  },
  Security: {
    slug: 'security',
    // shield
    icon: s('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'),
    blurb: 'Scanning, secrets and supply chain',
    colors: COLORS.red,
  },
  IaC: {
    slug: 'iac',
    // stacked layers
    icon: s('m12 2 9 5-9 5-9-5 9-5z') + s('m3 12 9 5 9-5') + s('m3 17 9 5 9-5'),
    blurb: 'Provisioning and infrastructure as code',
    colors: COLORS.cyan,
  },
  'AI Code Review': {
    slug: 'ai-code-review',
    // document with a check
    icon: s('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z') + s('M14 2v5h6') + s('m9 14 2 2 4-4'),
    blurb: 'Automated pull request review',
    colors: COLORS.indigo,
  },
  AIOps: {
    slug: 'aiops',
    // bolt
    icon: s('M13 2 4 14h7l-1 8 9-12h-7l1-8z'),
    blurb: 'Incident response and operational AI',
    colors: COLORS.amber,
  },
};

/**
 * Use cases are a separate taxonomy from tool categories, and carried their own
 * emoji in use-cases.json. Keyed by slug so the data file holds content and
 * this file holds presentation.
 */
const USE_CASE_ICONS: Record<string, string> = {
  // downward trend — recovery time falling
  'reduce-mttr': s('M3 6l6 6 4-4 8 8') + s('M21 16v-6h-6'),
  // shield with a check
  'shift-left-security': s('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z') + s('m9 11 2 2 4-4'),
  // two overlapping carets — a pair at the keyboard
  'ai-pair-programming': s('m7 8-4 4 4 4') + s('m14 8 4 4-4 4') + s('M21 4v16'),
  // helm wheel
  'kubernetes-management': s('M12 2v4') + s('m12 18 0 4') + s('M2 12h4') + s('M18 12h4') + s('m4.9 4.9 2.9 2.9') + s('m16.2 16.2 2.9 2.9') + s('m19.1 4.9-2.9 2.9') + s('m7.8 16.2-2.9 2.9'),
  // coin with a downward arrow
  'cloud-cost-optimization': s('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z') + s('M12 7v10') + s('m9 14 3 3 3-3'),
};

export function useCaseIcon(slug: string): string {
  const path = USE_CASE_ICONS[slug];
  if (!path) return '';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function categoryMeta(name: string): CategoryMeta | undefined {
  return CATEGORIES[name as CategoryName];
}

export function categorySlug(name: string): string {
  return categoryMeta(name)?.slug ?? '';
}

/** Tailwind classes for a category's hue, neutral if the category is unknown. */
export function categoryColors(name: string): CategoryColors {
  return categoryMeta(name)?.colors ?? NEUTRAL;
}

/** 24x24 stroke icon markup for a category, or an empty string if unknown. */
export function categoryIcon(name: string): string {
  const meta = categoryMeta(name);
  if (!meta) return '';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.icon}</svg>`;
}
