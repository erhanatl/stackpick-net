#!/usr/bin/env node
/**
 * Works out which tools DuckDuckGo has no favicon for, and writes the list to
 * src/data/missing-icons.json.
 *
 * icons.duckduckgo.com answers an unknown domain with HTTP 404 and a grey
 * placeholder arrow in the body. A browser renders that body happily, so the
 * <img> never fires onerror and a card cannot tell the difference at runtime.
 * The only place to catch it is here, before the build.
 *
 * A network failure is NOT treated as a missing icon. Hammering the service in
 * parallel gets you rate-limited, and a flaky run must never strip working
 * logos off the site, so each domain is retried and anything still unresolved
 * is left alone.
 *
 * Usage: npm run check-icons
 */
import { readFile, writeFile } from 'node:fs/promises';

const TOOLS = new URL('../src/data/tools.json', import.meta.url);
const OUT = new URL('../src/data/missing-icons.json', import.meta.url);
const CONCURRENCY = 4;
const ATTEMPTS = 3;
const TIMEOUT_MS = 20000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** @returns {Promise<'ok'|'missing'|'unknown'>} */
async function probe(domain) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`https://icons.duckduckgo.com/ip3/${domain}.ico`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) return 'missing';
      if (res.ok) return 'ok';
      // 429 and friends: back off and try again.
    } catch {
      // Timeout or connection reset: same treatment.
    }
    if (attempt < ATTEMPTS) await sleep(attempt * 1500);
  }
  return 'unknown';
}

const tools = JSON.parse(await readFile(TOOLS, 'utf8')).filter((t) => t.status === 'Published');

const domains = [...new Set(
  tools
    .map((t) => {
      // Must match logoDomain() in src/lib/logo.ts exactly, or the list is
      // keyed on domains the site never asks for. That means keeping www.:
      // DuckDuckGo indexes the exact hostname.
      try { return new URL(t.website_url).hostname; } catch { return null; }
    })
    .filter(Boolean),
)].sort();

const missing = [];
const unknown = [];
let done = 0;

const queue = [...domains];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const domain = queue.shift();
      const verdict = await probe(domain);
      if (verdict === 'missing') missing.push(domain);
      if (verdict === 'unknown') unknown.push(domain);
      done++;
      if (done % 25 === 0) process.stderr.write(`  ${done}/${domains.length}\n`);
    }
  }),
);

// Refuse to write a result built on a half-finished run. Unattended, this
// script's output decides whether 309 cards show a logo, and a bad network
// night that resolved nothing would otherwise quietly write an empty list.
const UNKNOWN_LIMIT = Math.ceil(domains.length * 0.1);
if (unknown.length > UNKNOWN_LIMIT) {
  console.error(
    `${unknown.length} of ${domains.length} domains unresolved, over the ${UNKNOWN_LIMIT} limit.`,
  );
  console.error('Leaving src/data/missing-icons.json as it was.');
  process.exit(1);
}

missing.sort();
await writeFile(OUT, JSON.stringify(missing, null, 2) + '\n');

console.log(`${domains.length} domains checked`);
console.log(`${missing.length} without a favicon -> src/data/missing-icons.json`);
if (unknown.length) {
  console.log(`${unknown.length} unresolved, left as having an icon: ${unknown.join(', ')}`);
}
