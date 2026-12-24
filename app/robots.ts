import { type MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  // Token-carrying paths (/h/{id}?t=… handoffs, /c/{id}?t=… confession
  // review) are disallowed for every crawler group — the pages also carry
  // route-specific noindex metadata, which only helps crawlers we let fetch
  // the page. Blocking the fetch is the deliberate policy for AI groups too:
  // a URL carrying a live access token must not sit in a crawler's cache or
  // corpus even without its content being indexed.
  // /mcp is the MCP transport endpoint for connected agents, not a page for
  // crawlers. Robots rules are prefix matches, so disallowing a bare "/mcp"
  // would also block /mcp-docs. Use the "$" end-of-path anchor (supported by
  // Googlebot and the major AI crawlers) plus "/mcp/" for path segments.
  const TOKEN_PATHS = ['/api/', '/v1/', '/h/', '/c/'];
  const CRAWLER_BLOCKED_PATHS = [...TOKEN_PATHS, '/mcp$', '/mcp/'];
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: CRAWLER_BLOCKED_PATHS,
      },
      { userAgent: 'GPTBot', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
      { userAgent: 'ChatGPT-User', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
      { userAgent: 'Google-Extended', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
      { userAgent: 'CCBot', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
      { userAgent: 'anthropic-ai', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
      { userAgent: 'ClaudeBot', allow: '/', disallow: CRAWLER_BLOCKED_PATHS },
    ],
    sitemap: 'https://www.agent-utils.com/sitemap.xml',
  };
}
