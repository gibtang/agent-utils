import { type MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  // Token-carrying paths (/h/{id}?t=… handoffs, /c/{id}?t=… confession
  // review) are disallowed for every crawler group — the pages also carry
  // route-specific noindex metadata, which only helps crawlers we let fetch
  // the page. Blocking the fetch is the deliberate policy for AI groups too:
  // a URL carrying a live access token must not sit in a crawler's cache or
  // corpus even without its content being indexed.
  const TOKEN_PATHS = ['/api/', '/v1/', '/h/', '/c/'];
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: TOKEN_PATHS,
      },
      { userAgent: 'GPTBot', allow: '/', disallow: TOKEN_PATHS },
      { userAgent: 'ChatGPT-User', allow: '/', disallow: TOKEN_PATHS },
      { userAgent: 'Google-Extended', allow: '/', disallow: TOKEN_PATHS },
      { userAgent: 'CCBot', allow: '/', disallow: TOKEN_PATHS },
      { userAgent: 'anthropic-ai', allow: '/', disallow: TOKEN_PATHS },
      { userAgent: 'ClaudeBot', allow: '/', disallow: TOKEN_PATHS },
    ],
    sitemap: 'https://www.agent-utils.com/sitemap.xml',
  };
}
