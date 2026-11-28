/**
 * Vendor logo URLs.
 *
 * Previously every logo on the site pointed at Google's favicon service
 * (`google.com/s2/favicons`). That endpoint now answers with a 330-byte
 * text/html document rather than an image for every domain tested, so the
 * `<img>` loaded "successfully" and rendered as an empty box — on all 300+ tool
 * pages, not just the ones anyone happened to notice.
 *
 * DuckDuckGo's icon service returns real image bytes for the same domains, so
 * that is what these build. It takes no size parameter; display size is a CSS
 * concern.
 *
 * DuckDuckGo answers a domain it has not indexed with HTTP 404 and a grey
 * placeholder arrow in the body. A browser renders that body regardless of the
 * status, so the <img> loads "successfully" and never fires onerror — a
 * monogram underneath with onerror="this.remove()" does NOT catch it. The only
 * place to catch it is before the build: scripts/check-icons.js probes the
 * domains and writes src/data/missing-icons.json, which logoUrl consults here.
 *
 * Keep the monogram fallback anyway. It covers a domain that stops resolving
 * between two runs of the probe.
 */
import missingIcons from '../data/missing-icons.json';

const MISSING = new Set(missingIcons as string[]);

/**
 * The hostname exactly as the tool's URL gives it, www. included.
 *
 * Stripping www. looks like a tidy normalisation and is not: DuckDuckGo keys
 * its index on the exact hostname. Measured over all 292 domains, stripping it
 * costs six working icons (pulumi.com, opsramp.com, squadcast.com and others
 * are indexed only under www.) and recovers none — the seven www. domains with
 * no icon have none on the apex either.
 */
export function logoDomain(websiteUrl: string | undefined): string | null {
  if (!websiteUrl) return null;
  try {
    return new URL(websiteUrl).hostname;
  } catch {
    return null;
  }
}

export function logoUrl(websiteUrl: string | undefined): string | null {
  const domain = logoDomain(websiteUrl);
  if (!domain || MISSING.has(domain)) return null;
  return `https://icons.duckduckgo.com/ip3/${domain}.ico`;
}

/** First character for the monogram shown when no logo is available. */
export function monogram(name: string | undefined): string {
  return (name || '?').trim().charAt(0).toUpperCase();
}
