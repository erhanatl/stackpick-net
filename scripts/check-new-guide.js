#!/usr/bin/env node
/**
 * Quality gate for guides added since HEAD.
 *
 * validate-data.js only checks that guide slugs are unique. That is not enough
 * to let a model publish unattended: this site was removed from Google's index
 * for thin, uniformly structured pages, and a guide that repeats the pattern
 * costs more than it earns.
 *
 * Exits non-zero and names what failed. guide-writer.sh reverts on a failure.
 *
 * Usage: node scripts/check-new-guide.js
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const PATH = 'src/data/guides.json';
const FIELDS = ['title', 'slug', 'category', 'type', 'description', 'date', 'content'];
const TYPES = ['best-tools', 'how-to-choose', 'buyer-guide'];
const MIN_CONTENT = 2200;
const MAX_DESCRIPTION = 160;

// The skeleton 203 tool pages already share. A guide that reaches for it is
// writing the template, not the subject.
const TIRED_HEADINGS = [
  'overview', 'key features', 'pricing details', 'pros and cons',
  'who should use this tool', 'final verdict', 'conclusion',
];
const BANNED = [
  'represents a paradigm shift', 'stands as', 'what sets', 'is ideal for',
  'particularly valuable for', 'comprehensive solution', 'seamless',
  'robust', 'cutting-edge', 'compelling', 'in today’s', "in today's",
  'landscape', 'delve', 'testament',
];

const errors = [];
const guides = JSON.parse(readFileSync(PATH, 'utf8'));

let previous = [];
try {
  previous = JSON.parse(execSync(`git show HEAD:${PATH}`, { encoding: 'utf8' }));
} catch {
  errors.push(`cannot read ${PATH} at HEAD — run this inside the repo`);
}
const known = new Set(previous.map((g) => g.slug));
const added = guides.filter((g) => !known.has(g.slug));

if (added.length === 0) errors.push('no new guide was added');
if (added.length > 1) errors.push(`${added.length} guides added — this job writes one at a time`);

const today = new Date().toISOString().slice(0, 10);
const categories = new Set(JSON.parse(readFileSync('src/data/categories.json', 'utf8')).map((c) => c.name));
const toolSlugs = new Set(
  JSON.parse(readFileSync('src/data/tools.json', 'utf8')).map((t) => t.slug),
);

for (const g of added) {
  const at = `guide "${g.slug ?? '(no slug)'}"`;
  const extra = Object.keys(g).filter((k) => !FIELDS.includes(k));
  const missing = FIELDS.filter((k) => !(k in g));
  if (missing.length) errors.push(`${at}: missing field(s) ${missing.join(', ')}`);
  if (extra.length) errors.push(`${at}: unexpected field(s) ${extra.join(', ')}`);

  if (g.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(g.slug)) {
    errors.push(`${at}: slug must be lowercase words separated by hyphens`);
  }
  if (!TYPES.includes(g.type)) {
    errors.push(`${at}: type "${g.type}" is not one of ${TYPES.join(', ')}`);
  }
  if (g.date !== today) errors.push(`${at}: date is "${g.date}", expected today (${today})`);

  if (typeof g.description !== 'string' || g.description.length > MAX_DESCRIPTION) {
    errors.push(`${at}: description is ${g.description?.length ?? 0} chars, max ${MAX_DESCRIPTION}`);
  }

  const content = typeof g.content === 'string' ? g.content : '';
  if (content.length < MIN_CONTENT) {
    errors.push(`${at}: content is ${content.length} chars, minimum ${MIN_CONTENT}`);
  }

  const headings = [...content.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) =>
    m[1].toLowerCase().replace(/[^a-z0-9 ]/g, '').trim(),
  );
  if (headings.length < 3) errors.push(`${at}: only ${headings.length} headings — needs real structure`);
  const tired = headings.filter((h) => TIRED_HEADINGS.includes(h));
  if (tired.length >= 2) {
    errors.push(`${at}: headings reuse the stock skeleton (${tired.join(', ')})`);
  }

  const hay = `${g.title} ${g.description} ${content}`.toLowerCase();
  const used = BANNED.filter((phrase) => hay.includes(phrase));
  if (used.length) errors.push(`${at}: banned phrasing — ${used.join(', ')}`);

  // The June deindexing was made worse by pages competing with each other.
  // A guide whose title is just a category name, or a tool's pricing page by
  // another route, is the shape that caused it.
  const title = (g.title ?? '').toLowerCase();
  for (const name of categories) {
    if (new RegExp(`^(the )?best ai ${name.toLowerCase()} tools?( in)? \\d{4}$`).test(title)) {
      errors.push(`${at}: title duplicates the /category/ page for ${name}`);
    }
  }
  const pricingMatch = title.match(/^(.+?) pricing \d{4}/);
  if (pricingMatch) {
    const guess = pricingMatch[1].replace(/[^a-z0-9]+/g, '-');
    if (toolSlugs.has(guess)) {
      errors.push(`${at}: title competes with /pricing/${guess}/`);
    }
  }
}

if (errors.length) {
  for (const e of errors) console.error(`ERROR ${e}`);
  console.error(`\n${errors.length} problem(s) with the new guide.`);
  process.exit(1);
}

const g = added[0];
console.log(`new guide OK — "${g.title}" (${g.type}, ${g.content.length} chars)`);
