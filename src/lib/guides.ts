/**
 * How a guide's `type` is presented. This lived twice — once in the blog index
 * and once, reduced to a two-way ternary, on the homepage. The ternary had no
 * branch for `buyer-guide`, so those eight guides were labelled "How to Choose"
 * wherever the homepage showed them. One copy, so the two cannot drift again.
 */

export interface GuideTypeMeta {
  label: string;
  badge: string;
}

const TYPES: Record<string, GuideTypeMeta> = {
  'best-tools': { label: 'Best Tools', badge: 'bg-brand-50 text-brand-700' },
  'how-to-choose': { label: 'How to Choose', badge: 'bg-slate-100 text-slate-700' },
  'buyer-guide': { label: 'Buyer Guides', badge: 'bg-emerald-50 text-emerald-700' },
};

/** Known types keep this order; an unknown one sorts after them. */
export const TYPE_ORDER = Object.keys(TYPES);

const titleCase = (slug: string) =>
  slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/**
 * Presentation for a guide type. An unrecognised type is labelled from its own
 * slug and given a neutral badge, so a new type shows up plainly rather than
 * borrowing another type's name.
 */
export function guideType(type: string | undefined): GuideTypeMeta {
  if (type && TYPES[type]) return TYPES[type];
  return {
    label: type ? titleCase(type) : 'Guide',
    badge: 'bg-gray-100 text-text-muted',
  };
}

/** Types present in the given guides, in TYPE_ORDER, unknown ones last. */
export function presentTypes(guides: { type: string }[]): string[] {
  return [...new Set(guides.map(g => g.type))].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a), ib = TYPE_ORDER.indexOf(b);
    return (ia === -1 ? TYPE_ORDER.length : ia) - (ib === -1 ? TYPE_ORDER.length : ib);
  });
}

/** Minutes to read, at 200 words a minute. */
export function readingTime(content: string): number {
  return Math.ceil(content.split(/\s+/).length / 200);
}
