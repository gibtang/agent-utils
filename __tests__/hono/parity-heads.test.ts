import { describe, expect, it } from 'vitest';
import { createHonoApp, type WorkerEnv } from '@/worker/app';
import headsGolden from './goldens/heads.json';

/**
 * Head parity: every baseline page's <head> tags rendered by the Hono
 * worker must equal the golden captured from a production `next build` of
 * the baseline (pre-Dec-23 + repo tooling only). The goldens normalize the
 * framework-internal tags (/_next/static chunk preloads, next-size-adjust)
 * that are not part of the page contract; the worker's self-hosted font
 * preloads and bundled stylesheet URLs are compared after the same
 * replacement the baseline's hashed next/font assets map to.
 */

const normalizations = (headsGolden as { _normalizations?: { replacements: Array<{ from: string; to: string }> } })._normalizations?.replacements ?? [];
const goldens = headsGolden as unknown as Record<string, { status: number; tags: string[] }>;

function normalizeTag(tag: string): string {
  let out = tag;
  for (const { from, to } of normalizations) out = out.replace(from, to);
  return out;
}

const workerFontPreloads = [
  '<link rel="preload" href="/fonts/geist-latin.woff2" as="font" crossorigin="" type="font/woff2"/>',
  '<link rel="preload" href="/fonts/geist-mono-latin.woff2" as="font" crossorigin="" type="font/woff2"/>',
  '<link rel="preload" href="/fonts/jetbrains-mono-latin.woff2" as="font" crossorigin="" type="font/woff2"/>',
];

function workerTags(html: string): string[] {
  const head = html.split('</head>')[0];
  const tags = Array.from(head.matchAll(/<(?:meta|link|title)[^>]*>|<title>[^<]*<\/title>/g)).map((m) => m[0].replace(/\s+/g, ' '));
  // Drop the worker-only additions the baseline emits as framework-internal
  // tags (normalized away in the goldens): self-hosted font preloads and the
  // bundled stylesheet link.
  return tags
    .filter((t) => !workerFontPreloads.includes(t))
    .filter((t) => !t.includes('href="/globals.css"') && !t.includes('href="/fonts/fonts.css"'))
    .map(normalizeTag);
}

const env: WorkerEnv = {};

describe('hono worker page head parity vs baseline build', () => {
  for (const [route, golden] of Object.entries(goldens)) {
    if (route.startsWith('_')) continue; // fixture metadata keys
    it(`renders ${route} with baseline status and head`, async () => {
      // /h/[id] consults the handoff store; with no Mongo reachable it
      // renders the same "link no longer available" state as the baseline
      // dev run that captured the golden — make the connect fail fast.
      if (route.startsWith('/h/')) {
        process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/none?serverSelectionTimeoutMS=250&connectTimeoutMS=250';
      }
      try {
        const app = createHonoApp(env);
        const response = await app.request(route);
        expect(response.status).toBe(golden.status);
        const html = await response.text();
        expect(workerTags(html)).toEqual(golden.tags);
      } finally {
        delete process.env.MONGODB_URI;
      }
    });
  }

  it('stamps the baseline document shell classes', async () => {
    const app = createHonoApp(env);
    const response = await app.request('/');
    const html = await response.text();
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('class="au-font-geist-sans au-font-geist-mono au-font-jetbrains-mono h-full antialiased"');
    expect(html).toContain('<body class="min-h-full flex flex-col bg-space-black text-on-surface">');
    expect(html).toContain('<script type="module" src="/hono/main.js"');
  });
});
