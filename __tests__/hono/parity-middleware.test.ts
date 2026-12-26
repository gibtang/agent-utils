import { describe, expect, it } from 'vitest';
import { createHonoApp, type WorkerEnv } from '@/worker/app';

/**
 * Middleware + metadata-route parity, including the review-gated Hono port of PR #52:
 * - apex → www 301 with PR #52 security headers (matcher exclusions intact)
 * - next.config.ts permanent redirects (308, relative Location) evaluated
 *   before the middleware (apex /signup 308s to /docs/v2, probed on prod)
 * - trailing-slash 308 normalization
 * - dashboard/login auth-cookie gates (307)
 * - robots.txt + sitemap.xml contracts
 * - public assets served before the middleware (no headers on /llms.txt),
 *   favicon.ico reachable
 * - 404 boundary with noindex + no-store
 * - HEAD support on pages
 */

function app(env: WorkerEnv = {}) {
  return createHonoApp(env);
}

describe('middleware parity', () => {
  it('redirects the apex host to www with PR #52 security headers', async () => {
    const response = await app().request('https://agent-utils.com/', { headers: { host: 'agent-utils.com' } });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('https://www.agent-utils.com/');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('does not redirect the apex host on /api (matcher exclusion)', async () => {
    const response = await app().request('https://agent-utils.com/api/health', { headers: { host: 'agent-utils.com' } });
    expect(response.status).not.toBe(301);
  });

  it('evaluates next.config redirects before the middleware (prod-probed)', async () => {
    const response = await app().request('https://agent-utils.com/signup', { headers: { host: 'agent-utils.com' } });
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('/docs/v2');
  });

  it('serves the removed-tool redirects as 308', async () => {
    for (const [from, to] of [['/tools/notify', '/tools/dlq'], ['/tools/audit', '/tools/checkpoint'], ['/docs/webhook', '/docs/dlq']]) {
      const response = await app().request(from);
      expect(response.status).toBe(308);
      expect(response.headers.get('location')).toBe(to);
    }
  });

  it('normalizes trailing slashes with a 308', async () => {
    const response = await app().request('https://www.agent-utils.com/docs/');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://www.agent-utils.com/docs');
  });

  it('bounces unauthenticated dashboard requests to /login (307)', async () => {
    const response = await app().request('https://www.agent-utils.com/dashboard');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/login');
  });

  it('lets the auth-cookie hint through to the dashboard shell', async () => {
    const response = await app().request('https://www.agent-utils.com/dashboard', {
      headers: { cookie: '__au_authed=uid123' },
    });
    expect(response.status).toBe(200);
  });

  it('bounces authenticated users off the login page (307)', async () => {
    const response = await app().request('https://www.agent-utils.com/login', {
      headers: { cookie: '__au_authed=uid123' },
    });
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/dashboard');
  });

  it('applies PR #52 headers to v1 but not excluded /api responses', async () => {
    const v1 = await app().request('https://www.agent-utils.com/v1/tenants', { method: 'GET' });
    expect(v1.status).toBe(405);
    expect(v1.headers.get('x-frame-options')).toBe('SAMEORIGIN');

    const api = await app().request('https://www.agent-utils.com/api/handoffs');
    expect(api.status).toBe(401);
    expect(api.headers.get('x-frame-options')).toBeNull();
  });

  it('answers OPTIONS with 204 + the module Allow list (Next auto-OPTIONS)', async () => {
    const response = await app().request('https://www.agent-utils.com/v1/tenants', { method: 'OPTIONS' });
    expect(response.status).toBe(204);
    expect(response.headers.get('allow')).toContain('POST');
    expect(response.headers.get('allow')).toContain('OPTIONS');
  });
});

describe('metadata routes', () => {
  it('serves robots.txt with the crawler policy and sitemap pointer', async () => {
    const response = await app().request('https://www.agent-utils.com/robots.txt');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain');
    const body = await response.text();
    expect(body).toContain('User-Agent: *');
    expect(body).toContain('Disallow: /api/');
    expect(body).toContain('Disallow: /mcp$');
    expect(body).toContain('Disallow: /mcp/');
    expect(body).toContain('Sitemap: https://www.agent-utils.com/sitemap.xml');
  });

  it('serves the sitemap with the baseline URL set', async () => {
    const response = await app().request('https://www.agent-utils.com/sitemap.xml');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/xml');
    const body = await response.text();
    expect(body).toContain('https://www.agent-utils.com/');
    expect(body).toContain('https://www.agent-utils.com/tools/dlq');
    expect(body).toContain('<priority>1</priority>');
  });

  it('serves the OG image as a PNG (metadata route contract)', async () => {
    const response = await app().request('https://www.agent-utils.com/opengraph-image');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const buffer = await response.arrayBuffer();
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});

describe('assets + 404 boundary', () => {
  it('serves public assets before the middleware chain (prod parity)', async () => {
    const llms = 'AgentUtils llms.txt contents';
    const assets = {
      fetch: async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? new URL(input) : input instanceof URL ? input : new URL(input.url);
        if (url.pathname === '/llms.txt') return new Response(llms, { headers: { 'content-type': 'text/plain' } });
        return new Response(null, { status: 404 });
      },
    };
    const response = await app({ ASSETS: assets } as unknown as WorkerEnv).request('https://agent-utils.com/llms.txt', {
      headers: { host: 'agent-utils.com' },
    });
    // Assets bypass the middleware: no apex redirect, no security headers.
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(llms);
    expect(response.headers.get('x-frame-options')).toBeNull();
  });

  it('renders the not-found boundary with 404 + noindex + no-store', async () => {
    const response = await app().request('https://www.agent-utils.com/nope-404');
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const html = await response.text();
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).toContain('Page not found');
  });

  it('answers HEAD on pages without a body and with PR #52 headers', async () => {
    const response = await app().request('https://www.agent-utils.com/', { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
