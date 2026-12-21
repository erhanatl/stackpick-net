#!/usr/bin/env node
/**
 * Stackpick — guide freshness audit.
 *
 * Tools are re-verified every day, so a tool page's "Last verified" line is
 * backed by real data. Guides had no equivalent: they are written once and
 * never revisited, which is how 41 of 44 of them came to be six months old
 * while still quoting specific prices.
 *
 * This reports; it does not edit. Price claims need judgement — a guide that
 * says "teams spend $340 a year on idle nodes" names a tool in the same line
 * without claiming that is the tool's price, and only a human can see the
 * difference. So the job here is to put every candidate in front of someone
 * with enough context to rule on it in a few seconds.
 *
 * Reports three things:
 *   1. guides whose last review is older than STALE_MONTHS
 *   2. price claims that no longer match tools.json
 *   3. index sizes quoted in prose that have drifted from the real count
 *
 * Exits 0 even when it finds things: this runs unattended from the daily job,
 * where a non-zero exit would read as a broken script rather than as findings.
 * Pass --strict to exit 1 when anything is found, for use in a gate.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STALE_MONTHS = 6;
const strict = process.argv.includes('--strict');

const tools = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/tools.json'), 'utf8'));
const guides = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/guides.json'), 'utf8'));
const comparisons = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/comparisons.json'), 'utf8'));

// Matching has to be on what prose actually calls a tool, not on the index's
// own label. The index records "Windsurf (now Devin Desktop)" and "Google
// Gemini Code Assist"; guides say "Windsurf" and "Gemini Code Assist". Matching
// the label literally meant the two guides most in need of attention — both
// about products that had been renamed or withdrawn — were the two this script
// could not see.
const VENDOR_PREFIX = /^(Google|Amazon|AWS|Microsoft|Meta|IBM|Red Hat)\s+/;
function aliases(name) {
  const out = new Set([name]);
  const bare = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (bare) out.add(bare);
  for (const n of [...out]) {
    const stripped = n.replace(VENDOR_PREFIX, '');
    // Only when something substantial is left: "Amazon Q" must not become "Q".
    if (stripped !== n && stripped.split(/\s+/).length >= 2) out.add(stripped);
  }
  return [...out];
}

const byName = new Map();
for (const t of tools) for (const a of aliases(t.tool_name)) if (!byName.has(a)) byName.set(a, t);
// Longest first, so "GitHub Copilot" wins over a bare "Copilot" on the same line.
const names = [...byName.keys()].sort((a, b) => b.length - a.length);

// A tool the index knows is withdrawn, renamed or closed to new customers. This
// is the failure that matters most and the one a price check cannot catch: a
// guide quoting the right price for something nobody can buy is still wrong.
// Read only starting_price and the name. The index states withdrawal there as a
// fact ("No longer sold", "closed to new signups", "now Devin Desktop"), while
// known_issues is prose that discusses a tool's whole history — searching it
// flagged Snyk, Continue and PR-Agent, none of which are going anywhere.
const RETIRED =
  /no new subscriptions|closed to new signups|being retired|being discontinued|end of sale|no longer (?:available|sold)|discontinued/i;

// A second vocabulary, for known_issues. This field was deliberately excluded
// at first because reading it loosely flagged healthy tools, but excluding it
// cost more: Codeium rebranded to Windsurf in April 2025 and Continue was
// acqui-hired and wound down, and neither shows in starting_price, so the
// guide ranking them as the best free assistants looked clean. The phrases
// here all describe the product going away, not a rough patch.
const RETIRED_ISSUE =
  /wound down|winding down|shut down|sunset|rebranded to|is now read-only|acqui-hire|no longer actively maintained|DISCONTINUED/i;

// Tools whose record says something ended but which a reader can still get:
// the sponsor folded while the CNCF project continued (Flagger), a hosted tier
// closed over a live open-source core (Earthly), a rebrand where the product
// carried on under the new name (PR-Agent to Qodo, Digger to OpenTaco), a
// replacement shipped by the same vendor (Amp), or free tiers dropped while
// the product stayed on sale (Sourcegraph Cody). Recommending these is fine.
const ISSUE_SURVIVES = new Set([
  'Flagger', 'Earthly', 'PR-Agent', 'Amp', 'Sourcegraph Cody', 'Digger',
]);

const isRetired = (t) =>
  RETIRED.test(t.starting_price || '') ||
  /\(now\s/i.test(t.tool_name) ||
  (!ISSUE_SURVIVES.has(t.tool_name) && RETIRED_ISSUE.test(t.known_issues || ''));

// The K/M/B lookahead matters more than it looks: "$50K/month" and
// "$340/month in RDS costs" are rhetorical examples sitting on the same line as
// a tool name, and they were three of the first five false positives this
// script produced.
const MONEY = /\$\d[\d,]*(?:\.\d+)?(?![\dKMB])/g;
const today = new Date();

/** A guide's review date: when it was last checked, falling back to publication. */
const reviewedOn = (g) => g.reviewed || g.date;

const monthsSince = (iso) => {
  const d = new Date(iso);
  return (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
};

// This used to compare the guide's review date against the tool's last_updated,
// on the theory that a later review meant someone had looked. That cannot work:
// update-check.sh tells the daily job to "set last_updated to today's date even
// if nothing changed", so the field means last *checked*, not last *changed*,
// and it moves forward under guides that were never touched. Worse, the job
// stamps only fifteen tools a run, so which guides stayed suppressed came down
// to which tools happened to be in that day's rotation. The withdrawn count
// drifting from 12 to 19 in six days was almost entirely this.
//
// Acknowledgement is explicit instead. A guide lists the tools whose mention
// someone has read and judged correct, and that judgement does not expire.
const acknowledged = (g, t) =>
  Array.isArray(g.freshness_ok) && g.freshness_ok.includes(t.tool_name);

// Tools whose record carries withdrawal language that applies to one tier, not
// to the product. Botkube's commercial Cloud and Enterprise stopped in 2024,
// but the MIT project is alive and is what our guides actually recommend;
// Refact.ai and env0 are the same shape, with a hosted tier and a free tier
// gone respectively. Treating these as dead products made six guides look
// broken when they were right.
//
// An explicit list because no pattern separates them: Amazon Q's record reads
// "Free (Individual) and Pro $19/user/month — closed to new signups", the same
// shape as Botkube's, and that one genuinely is closed. It lives here rather
// than in tools.json because the daily job rewrites that file.
const TIER_ONLY = new Set(['Botkube', 'Refact.ai', 'env0']);

const fmt = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

// --- 1. Stale guides ---------------------------------------------------------
const stale = guides
  .map((g) => ({ g, months: monthsSince(reviewedOn(g)) }))
  .filter((x) => x.months >= STALE_MONTHS)
  .sort((a, b) => b.months - a.months);

// --- 2. Price drift ----------------------------------------------------------
const drift = [];
for (const g of guides) {
  for (const raw of (g.content || '').split('\n')) {
    const line = raw.trim();
    const money = line.match(MONEY);
    if (!money) continue;
    const tool = names.find((n) => line.includes(n));
    if (!tool) continue;

    const t = byName.get(tool);
    if (acknowledged(g, t)) continue;
    const current = t.starting_price || '';
    const currentFigures = current.match(MONEY) || [];
    // Agreement is generous on purpose: if any figure the guide quotes still
    // appears in the tool's price, the claim is close enough not to chase.
    if (money.some((m) => currentFigures.includes(m))) continue;

    drift.push({
      slug: g.slug,
      reviewed: reviewedOn(g),
      tool,
      quoted: money.join(', '),
      current: current || '(no price on record)',
      context: line.length > 150 ? line.slice(0, 147) + '…' : line,
    });
  }
}

// --- 3. Index size quoted in prose -------------------------------------------
// A guide that analyses "309 tools" is a snapshot, and its other figures ("116
// of them answer the pricing question") belong to that same snapshot. Rewriting
// 309 to today's count alone would leave the analysis internally inconsistent,
// so what matters is whether the guide declares the index it was built against.
const indexDrift = [];
for (const g of guides) {
  const text = `${g.title} ${g.description || ''} ${g.content || ''}`;
  // Two filters, both earned by false positives this produced. The lookahead
  // keeps "300,000-token context window" out: a thousands separator means the
  // number is a measurement. The nearby-word test keeps "$340/month in RDS
  // costs" out: a number is only a claim about our index if it is standing next
  // to a word that says so.
  const INDEXY = /\b(tools?|index|track(?:ed|ing)?)\b/i;
  const quoted = [...new Set(
    [...text.matchAll(/\b[23]\d\d\b(?!,\d)/g)]
      .filter((m) => INDEXY.test(text.slice(Math.max(0, m.index - 60), m.index + 60)))
      .map((m) => m[0])
  )]
    .map(Number)
    .filter((n) => n >= 250 && n <= 500 && n !== tools.length);
  if (!quoted.length) continue;
  indexDrift.push({
    slug: g.slug,
    date: g.date,
    quoted,
    declared: g.index_size ?? null,
    actual: tools.length,
  });
}

// --- 4. Guides recommending withdrawn or renamed tools -----------------------
const retired = [];
for (const g of guides) {
  const text = `${g.title} ${g.description || ''} ${g.content || ''}`;
  const hits = new Set();
  for (const n of names) {
    if (!text.includes(n)) continue;
    const t = byName.get(n);
    if (TIER_ONLY.has(t.tool_name)) continue;
    if (isRetired(t) && !acknowledged(g, t) && !hits.has(t.tool_name)) hits.add(t.tool_name);
  }
  if (hits.size) retired.push({ slug: g.slug, date: reviewedOn(g), tools: [...hits] });
}

// --- 5. Comparisons built around a withdrawn tool -----------------------------
// A comparison names its subjects in a `tools` array of slugs, which makes this
// the one structural check in the file: it does not ask what the prose claims,
// it asks whether the page's premise still exists. "PagerDuty vs Opsgenie" is
// not a page with a stale line in it — it is a page offering a choice the
// reader cannot make, and no amount of editing the body fixes that.
//
// Comparisons carry no date field, so the staleness check above cannot cover
// them, and the price check is not applied here yet: run loose over 104 pages
// it produces 51 findings, and the same check over guides started at roughly
// two false positives in three before it was tuned. Better to leave it out and
// say so than to hand over a section nobody trusts.
const bySlug = new Map(tools.map((t) => [t.slug, t]));
const deadComparisons = [];
const unknownSlugs = new Set();
for (const c of comparisons) {
  const hits = [];
  for (const slug of c.tools || []) {
    const t = bySlug.get(slug);
    if (!t) { unknownSlugs.add(slug); continue; }
    if (TIER_ONLY.has(t.tool_name)) continue;
    if (isRetired(t) && !acknowledged(c, t)) hits.push(t.tool_name);
  }
  if (hits.length) deadComparisons.push({ slug: c.slug, tools: hits });
}

// --- Report ------------------------------------------------------------------
const line = (s = '') => console.log(s);
line(
  `Guide freshness — ${guides.length} guides, ${comparisons.length} comparisons, ` +
  `${tools.length} tools, ${fmt(today.toISOString())}`
);
line('='.repeat(78));

line(`\n1. Not reviewed in ${STALE_MONTHS}+ months: ${stale.length}`);
for (const { g, months } of stale.slice(0, 50))
  line(`   ${fmt(reviewedOn(g)).padEnd(14)} ${String(months).padStart(2)}mo  ${g.slug}`);
if (stale.length > 50) line(`   … and ${stale.length - 50} more`);

line(`\n2. Price claims that disagree with tools.json: ${drift.length}`);
for (const d of drift) {
  line(`   ${d.slug}`);
  line(`     ${d.tool}: guide says ${d.quoted} — now ${d.current.slice(0, 70)}`);
  line(`     > ${d.context}`);
}

line(`\n3. Index sizes quoted in prose: ${indexDrift.length}`);
for (const i of indexDrift) {
  const note = i.declared
    ? `declares index_size ${i.declared} — fine, the page can date the figure`
    : `NO index_size field — the reader cannot tell when ${i.quoted.join('/')} was true`;
  line(`   ${i.date}  ${i.slug}`);
  line(`     quotes ${i.quoted.join(', ')} · index is ${i.actual} · ${note}`);
}

line(`\n4. Guides naming tools the index flags as withdrawn or renamed: ${retired.length}`);
for (const r of retired) {
  line(`   ${r.date}  ${r.slug}`);
  for (const name of r.tools) line(`     ${name} — ${(byName.get(name).starting_price || '').slice(0, 72)}`);
}

line(`\n5. Comparisons whose subject is a withdrawn or renamed tool: ${deadComparisons.length}`);
for (const c of deadComparisons) {
  line(`   /compare/${c.slug}/`);
  for (const name of c.tools) line(`     ${name} — ${(byName.get(name).starting_price || '').slice(0, 72)}`);
}
if (unknownSlugs.size)
  line(`   (${unknownSlugs.size} tool slug(s) in comparisons.json are not in tools.json: ${[...unknownSlugs].join(', ')})`);

const total =
  stale.length + drift.length + indexDrift.length + retired.length + deadComparisons.length;
line(`\n${'='.repeat(78)}`);
line(
  `${total} finding(s): ${stale.length} stale, ${drift.length} price, ` +
  `${indexDrift.length} index, ${retired.length} withdrawn, ` +
  `${deadComparisons.length} comparisons`
);

if (strict && total) process.exit(1);
