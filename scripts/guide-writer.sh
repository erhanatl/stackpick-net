#!/bin/bash
CLAUDE=/Users/erhan/.local/bin/claude
# Stackpick — Guide Writer
# Researches and writes one guide, appending it to guides.json.
# Usage: ./scripts/guide-writer.sh
#
# Same division of labour as discovery.sh: the model edits one data file and
# nothing else, and this script decides whether the result ships. Guides are
# the format most able to pull traffic and the one most able to repeat the
# thin-content pattern that got 777 pages deindexed in June, so the gate in
# check-new-guide.js is not optional.

set -uo pipefail
cd "$(dirname "$0")/.."

fail() { echo "guide-writer: $*" >&2; }

echo "Pulling latest changes..."
git pull origin main || { fail "git pull failed"; exit 1; }

if ! git diff --quiet -- src/data/guides.json; then
  fail "src/data/guides.json has uncommitted changes — refusing to run on top of them"
  exit 1
fi

TODAY=$(date +%Y-%m-%d)

$CLAUDE -p \
  --permission-mode acceptEdits \
  --allowedTools "Edit Read WebSearch WebFetch" <<PROMPT
You are writing for Stackpick, an independent directory of AI DevOps tools.

Add exactly ONE new guide to src/data/guides.json. Append it to the array.

FIRST, READ THESE
- src/data/guides.json — every guide already published. Read the titles before
  choosing a subject so you do not repeat one.
- src/data/tools.json — the 309 tools covered, with pricing, pros, cons,
  known_issues and avoid_if on each. This is material no competitor has.

CHOOSING THE SUBJECT — this is where the run is won or lost
The site was removed from Google's index in June for thin pages that competed
with each other. Two shapes are therefore forbidden:
- Anything titled "Best AI <Category> Tools <year>". Each of the 8 categories
  already has its own /category/ page targeting exactly that.
- "<Tool> Pricing <year>" for a tool in tools.json. Every tool already has a
  /pricing/<slug>/ page.
Pick a subject those pages cannot answer. Good ground:
- A decision that cuts across categories (consolidating overlapping tools,
  what to ask in a security review, when self-hosting stops paying off).
- A pattern visible in tools.json that nobody has written up. You can count.
- A specific comparison between two or three named tools with a real trade-off.
- A problem a team hits in month three, not on day one.

WRITING IT
- 2,500-4,000 characters of markdown in the content field. Minimum 2,200.
- Use ## headings that belong to this subject. Do NOT use Overview /
  Key Features / Pricing Details / Pros and Cons / Final Verdict / Conclusion.
  203 existing pages already share that skeleton.
- Be concrete. Name the actual price, the actual limit, the actual trade-off.
  Verify any figure you take from the web against the vendor's own page; if you
  take it from tools.json, it is already checked.
- Say at least one thing that is genuinely awkward or unresolved. A guide with
  no friction in it reads as marketing.
- A markdown table is welcome where it carries real data.
- Never write: represents a paradigm shift, stands as, what sets X apart,
  is ideal for, particularly valuable for, comprehensive solution, seamless,
  robust, cutting-edge, compelling, landscape, delve, testament, in today's.

FIELDS — all 7, exactly these names, no others
title, slug, category, type, description, date, content

- title: specific, under 65 characters, not a category name.
- slug: lowercase with hyphens, unique in the file.
- category: a tool category (CI/CD, Code Assistant, Monitoring, Testing,
  Security, IaC, AI Code Review, AIOps) or one of Trend, Guide, Roundup,
  DevOps when the subject spans categories.
- type: exactly one of best-tools, how-to-choose, buyer-guide.
- description: 160 characters MAXIMUM. It becomes the meta description and is
  truncated past that. Count the characters.
- date: $TODAY
- content: the markdown body.

Edit src/data/guides.json only. Do not run git commands — this script validates
your work and commits it if it passes. Finish by reporting the subject you
chose and why the existing pages could not already answer it.
PROMPT

CLAUDE_STATUS=$?
if [ $CLAUDE_STATUS -ne 0 ]; then
  fail "claude exited $CLAUDE_STATUS"
  git checkout -- src/data/guides.json 2>/dev/null
  exit 1
fi

if git diff --quiet -- src/data/guides.json; then
  fail "no changes were written — nothing to commit"
  exit 1
fi

echo
echo "Validating..."
if ! node scripts/validate-data.js; then
  fail "schema validation failed — reverting"
  git checkout -- src/data/guides.json
  exit 1
fi

if ! node scripts/check-new-guide.js; then
  fail "guide quality gate failed — reverting"
  git checkout -- src/data/guides.json
  exit 1
fi

SLUG=$(node -e "
  const fs = require('node:fs');
  const { execSync } = require('node:child_process');
  const now = JSON.parse(fs.readFileSync('src/data/guides.json', 'utf8'));
  const was = new Set(JSON.parse(execSync('git show HEAD:src/data/guides.json', { encoding: 'utf8' })).map(g => g.slug));
  process.stdout.write(now.filter(g => !was.has(g.slug))[0].slug);
")

echo
echo "Committing..."
git add src/data/guides.json
git commit -m "Add guide: $SLUG - automated" || { fail "commit failed"; exit 1; }
git push origin main || { fail "push failed — commit is local"; exit 1; }

echo "guide-writer: done — $(git log --oneline -1)"
