# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Stackpick (stackpick.net) is a static Astro 6 directory site for AI DevOps tools. It is data-driven: **`src/data/*.json` is the source of truth**, not Airtable and not a CMS. Pages import the JSON directly (`import tools from '../../data/tools.json'`) and generate routes with `getStaticPaths()`. There are no Astro content collections, no zod schemas, and no framework-level validation of the data.

`README.md` is unmodified Astro starter boilerplate. Ignore it.

## Commands

- `npm run dev` — Astro dev server on :4321
- `npm run build` — static build to `dist/` (also the only real check that the data is well-formed)
- `npm run validate` — validate `src/data/*.json` (required fields, enum values, duplicate slugs)
- `npm run check` — `astro check` (TypeScript). **Currently reports ~75 pre-existing errors**, almost all `'x' is possibly undefined` from `getStaticPaths` props under `strict`, plus untyped DOM lookups in inline `<script>` blocks. They do not break the build. Treat them as the existing baseline — don't mistake them for a regression you caused, and don't go fix them unless asked.

There is **no test framework, no linter, and no formatter** in this project. Don't reference `npm test` or `npm run lint`; they don't exist.

- `npm run check-icons` — probe every tool domain against DuckDuckGo and rewrite `src/data/missing-icons.json`
- `npm run check-guide` — quality gate for a guide added since HEAD
- `npm run launchd-check` — compare the installed scheduled jobs against `deploy/launchd/`

Content scripts (each is interactive and **self-commits and pushes to `main`**): `npm run add`, `npm run compare`, `npm run guide`, `npm run generate`.

## Data schema (tools.json)

Every tool entry has exactly these 16 fields. `pros` and `cons` are **comma-separated strings, not arrays**.

`tool_name, slug, category, short_description, vendor, pricing_model, starting_price, website_url, affiliate_url, pros, cons, status, content, known_issues, avoid_if, last_updated`

`category` must be one of: **Code Assistant, Security, AIOps, Monitoring, Testing, CI/CD, IaC, AI Code Review**.

`pricing_model` must be one of: **Free, Freemium, Paid, Enterprise, Open Source**.

These enums are load-bearing. `src/pages/tools/[slug].astro` holds hardcoded `categorySlug`, `categoryColors`, and `pricingColors` lookup maps — a value outside the enums silently renders unstyled and can break category links. `status` gates publishing (`getStaticPaths` filters on `status === 'Published'`), and `last_updated` (YYYY-MM-DD) is what `update-check.sh` sorts on to pick the oldest tools. Duplicate slugs collide in `getStaticPaths`.

Run `npm run validate` after any edit to `src/data/`. A PostToolUse hook does this automatically, but it's cheap to run by hand.

## Publishing model

Everything auto-publishes. The content scripts and four shell scripts (`scripts/discovery.sh`, `scripts/guide-writer.sh`, `scripts/update-check.sh`, `scripts/weekly-discovery.sh`) end by running `git add`/`git commit`/`git push origin main` themselves, and a push to `main` triggers a Cloudflare deploy. There is no PR flow and no dry-run flag. This is intentional — but it means running a content script is a publish, not a local edit.

Three launchd agents run this unattended. They are defined in `deploy/launchd/` and installed with `./scripts/install-launchd.sh`; `--check` reports drift between what is installed and what is committed.

| Agent | Schedule | Runs |
|---|---|---|
| `net.stackpick.daily-update` | daily 09:30 | `daily-update.sh` → refreshes the oldest tools |
| `net.stackpick.weekly-discovery` | Wednesdays 10:30 | `weekly-discovery.sh` → 3 new tools, then `check-icons` |
| `net.stackpick.biweekly-guide` | 1st and 15th, 11:30 | `biweekly-guide.sh` → one new guide |

The model never gets git tools in these runs. It edits one data file; the surrounding script validates the result and decides whether it ships, reverting on a failed gate. Don't move committing into the prompt.

## Data schema (guides.json)

Seven fields, no more: `title, slug, category, type, description, date, content`.

`type` must be one of **best-tools, how-to-choose, buyer-guide**. `/blog/` builds its sections from the types present in the data, so a new type gets a heading from its own slug rather than disappearing — which is what used to happen to every `buyer-guide`.

`content` is markdown. `description` becomes the meta description and must stay **under 160 characters**; 21 of the older guides are over it, which is pre-existing and not a pattern to copy.

`scripts/check-new-guide.js` gates anything added since HEAD: field set, enum, today's date, minimum 2,200 characters, at least three headings, no Overview/Key Features/Final Verdict skeleton, no banned marketing phrasing, and no title that competes with an existing `/category/` or `/pricing/` page. That last rule exists because the June 2026 deindexing was made worse by pages competing with each other.

## Category colours and icons

`src/lib/categories.ts` is the single source of truth for category presentation: slug, stroke icon, blurb, and one hue per category. The hue drives the dot in the header dropdown, the pill on a tool card, the whole tool-card hover, and the home page category cards. Add a category there, not in a page.

Every page now reads from the lib; there are no per-page category maps left.

## Tool logos

**`src/lib/logo.ts` is the only place that builds a logo URL.** Call `logoUrl(website_url)`; it returns `null` when there is no logo, and the caller renders a monogram.

Logos come from `icons.duckduckgo.com/ip3/{domain}.ico`. For a domain it has not indexed, DuckDuckGo answers **404 with a grey placeholder arrow in the body**, which a browser renders happily — so the `<img>` never fires `onerror` and nothing detects it at runtime. An `onerror` fallback does not catch this. `scripts/check-icons.js` probes the domains ahead of the build and writes `src/data/missing-icons.json`, which `logoUrl` consults. The script refuses to write when more than 10% of domains are unresolved, so a bad network run cannot strip logos off every page.

Do **not** strip `www.` from the hostname. It looks like a tidy normalisation and costs six working icons: DuckDuckGo indexes the exact hostname, and `pulumi.com`, `opsramp.com` and `squadcast.com` among others are only indexed under `www.`. `logoDomain()` and `check-icons.js` must normalise identically or the list is keyed on domains the site never requests.

Two search UIs run in the browser (`index.astro`, `compare/index.astro`) and get their logo URLs resolved at build time through `define:vars`, since a client script cannot consult the list.

## Known schema drift (do not copy these patterns)

The Node scripts in `scripts/` have drifted from the actual data and should not be treated as the schema reference:

- `generate-tools.js` writes a **13-field** object that drops `known_issues`, `avoid_if`, and `last_updated` — it will strip those fields from any tool it upserts.
- `generate-tools.js`, `add-tool.js`, and `fill-missing-content.js` all still emit a `rating` field. Ratings were removed from the product (`methodology/index.astro` explicitly says no star ratings) and **0 of the entries in `tools.json` have it**.
- `add-tool.js` prompts for only 6 categories and 4 pricing models, missing `Open Source`.

`scripts/discovery.sh` has the correct, current field list and enums.

## Gotchas

- **`.env` is required for the Node scripts** (`ANTHROPIC_API_KEY`, plus `AIRTABLE_API_KEY` / `AIRTABLE_BASE_ID` for `generate-tools.js`). It is hand-parsed — there is no dotenv dependency. The shell scripts need none of these; they shell out to the Claude Code CLI.
- **`scripts/*.sh` and `.claude/launch.json` hardcode absolute paths** to `/Users/erhan/.local/bin/claude` and an npx cache dir. They will not run on another machine or in CI.
- **OG images are generated at build time** (satori + resvg) and read fonts from `node_modules` via `process.cwd()`, so builds must run from the repo root.
- Airtable (`generate-tools.js` only) is a legacy ingest path, not the source of truth.
- Contact/suggest forms POST to web3forms, a third-party endpoint — not an API route.
