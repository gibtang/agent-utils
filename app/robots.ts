import { type MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // /h/ and /c/ are magic-link views carrying per-link tokens in the URL
        // (/h/{id}?t=… handoffs, /c/{id}?t=… confession review). They are also
        // noindex at the page level — robots.txt is a second layer, not the
        // only one.
        disallow: ['/api/', '/v1/', '/h/', '/c/'],
      },
      { userAgent: 'GPTBot', allow: '/' },
      { userAgent: 'ChatGPT-User', allow: '/' },
      { userAgent: 'Google-Extended', allow: '/' },
      { userAgent: 'CCBot', allow: '/' },
      { userAgent: 'anthropic-ai', allow: '/' },
      { userAgent: 'ClaudeBot', allow: '/' },
    ],
    sitemap: 'https://www.agent-utils.com/sitemap.xml',
  };
}
