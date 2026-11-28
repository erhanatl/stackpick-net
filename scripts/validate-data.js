#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = path.join(ROOT, 'src', 'data');

const CATEGORIES = [
  'Code Assistant', 'Security', 'AIOps', 'Monitoring',
  'Testing', 'CI/CD', 'IaC', 'AI Code Review',
];
const PRICING_MODELS = ['Free', 'Freemium', 'Paid', 'Enterprise', 'Open Source'];
const TOOL_FIELDS = [
  'tool_name', 'slug', 'category', 'short_description', 'vendor',
  'pricing_model', 'starting_price', 'website_url', 'affiliate_url',
  'pros', 'cons', 'status', 'content', 'known_issues', 'avoid_if',
  'last_updated',
];

const errors = [];
const warnings = [];

function load(file) {
  const p = path.join(DATA, file);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    errors.push(`${file}: invalid JSON — ${e.message}`);
    return null;
  }
}

function checkSlugs(items, file) {
  const seen = new Map();
  items.forEach((item, i) => {
    const slug = item.slug;
    const at = `${file}[${i}] (${item.tool_name || item.title || 'untitled'})`;
    if (!slug) {
      errors.push(`${at}: missing slug`);
      return;
    }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      errors.push(`${at}: slug "${slug}" is not lowercase-hyphenated`);
    }
    if (seen.has(slug)) {
      errors.push(`${at}: duplicate slug "${slug}" — also at index ${seen.get(slug)}. Slugs collide in getStaticPaths.`);
    } else {
      seen.set(slug, i);
    }
  });
}

const tools = load('tools.json');
if (tools) {
  if (!Array.isArray(tools)) {
    errors.push('tools.json: expected a top-level array');
  } else {
    checkSlugs(tools, 'tools.json');

    tools.forEach((tool, i) => {
      const at = `tools.json[${i}] (${tool.tool_name || tool.slug || 'untitled'})`;

      for (const field of TOOL_FIELDS) {
        if (!(field in tool)) {
          errors.push(`${at}: missing required field "${field}"`);
        } else if (typeof tool[field] !== 'string') {
          errors.push(`${at}: field "${field}" must be a string, got ${typeof tool[field]}`);
        }
      }

      const extra = Object.keys(tool).filter((k) => !TOOL_FIELDS.includes(k));
      if (extra.length) {
        warnings.push(`${at}: unexpected field(s) ${extra.join(', ')} — nothing renders these (see "rating" drift in CLAUDE.md)`);
      }

      if (tool.category && !CATEGORIES.includes(tool.category)) {
        errors.push(`${at}: category "${tool.category}" is not one of: ${CATEGORIES.join(', ')}`);
      }
      if (tool.pricing_model && !PRICING_MODELS.includes(tool.pricing_model)) {
        errors.push(`${at}: pricing_model "${tool.pricing_model}" is not one of: ${PRICING_MODELS.join(', ')}`);
      }
      if (tool.last_updated && !/^\d{4}-\d{2}-\d{2}$/.test(tool.last_updated)) {
        errors.push(`${at}: last_updated "${tool.last_updated}" must be YYYY-MM-DD (update-check.sh sorts on it)`);
      }
      if (tool.website_url && !/^https?:\/\//.test(tool.website_url)) {
        errors.push(`${at}: website_url "${tool.website_url}" must start with http(s)://`);
      }
      for (const field of ['pros', 'cons']) {
        if (Array.isArray(tool[field])) {
          errors.push(`${at}: "${field}" must be a comma-separated string, not an array`);
        }
      }
    });
  }
}

for (const file of ['comparisons.json', 'guides.json', 'categories.json', 'hub-pages.json', 'use-cases.json']) {
  const items = load(file);
  if (Array.isArray(items)) checkSlugs(items, file);
}

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);

if (errors.length) {
  console.error(`\n${errors.length} error(s) in src/data/. Fix before building or pushing.`);
  process.exit(1);
}

const counts = tools ? `${tools.length} tools` : 'no tools.json';
console.log(`src/data OK — ${counts}${warnings.length ? `, ${warnings.length} warning(s)` : ''}`);
