import robotsModule from "../app/robots";
import sitemapModule from "../app/sitemap";

/**
 * Metadata-file routes (robots.txt, sitemap.xml) rendered from the app's
 * UNMODIFIED robots.ts / sitemap.ts modules in Next's exact serialization.
 */

type RobotsRule = { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] };
type RobotsFile = { rules: RobotsRule[] | RobotsRule; sitemap?: string | string[]; host?: string };
type SitemapEntry = { url: string; lastModified?: Date | string; changeFrequency?: string; priority?: number };

function list(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Serialize MetadataRoute.Robots exactly like Next (User-Agent capitalized,
 * one rule per line, blank line between groups, Sitemap last). */
export function renderRobotsTxt(file: RobotsFile): string {
  const rules = Array.isArray(file.rules) ? file.rules : [file.rules];
  const blocks = rules.map((rule) => {
    const lines = list(rule.userAgent).map((agent) => `User-Agent: ${agent}`);
    for (const allow of list(rule.allow)) lines.push(`Allow: ${allow}`);
    for (const disallow of list(rule.disallow)) lines.push(`Disallow: ${disallow}`);
    return lines.join("\n");
  });
  const sitemap = list(file.sitemap).map((url) => `Sitemap: ${url}`);
  return [...blocks, ...sitemap].join("\n\n") + "\n";
}

/** Serialize MetadataRoute.Sitemap exactly like Next (two-space indent-free
 * template, changefreq/priority only when set, lastmod only when set). */
export function renderSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const lines = ["<url>", `<loc>${entry.url}</loc>`];
      if (entry.lastModified) {
        const date = entry.lastModified instanceof Date ? entry.lastModified : new Date(entry.lastModified);
        lines.push(`<lastmod>${date.toISOString()}</lastmod>`);
      }
      if (entry.changeFrequency) lines.push(`<changefreq>${entry.changeFrequency}</changefreq>`);
      if (entry.priority !== undefined) lines.push(`<priority>${entry.priority}</priority>`);
      lines.push("</url>");
      return lines.join("\n");
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// PR #52 (2026-12-24) added exact /mcp and /mcp/* crawler exclusions.
// Preserve the pre-2026-12-23 robots contract in the migration PR; the
// review-gated Hono port PR removes this filter.
const PORT_MCP_ROBOTS_EXCLUSIONS = false;

export function robotsTxt(): string {
  const text = renderRobotsTxt(robotsModule() as RobotsFile);
  return PORT_MCP_ROBOTS_EXCLUSIONS
    ? text
    : text.replace(/^Disallow: \/mcp(?:\$|\/)\r?\n/gm, "");
}

export function sitemapXml(): string {
  return renderSitemapXml(sitemapModule() as SitemapEntry[]);
}
