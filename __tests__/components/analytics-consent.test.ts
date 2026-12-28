// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost"}
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { trackEvent } from '@/lib/analytics';

describe('analytics bootstrap', () => {
  const originalMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;
  const storedValues = new Map<string, string>();

  beforeEach(() => {
    storedValues.clear();
    document.cookie = 'agent_utils_analytics_consent=; Max-Age=0; Path=/';
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => storedValues.get(key) ?? null,
        setItem: (key: string, value: string) => storedValues.set(key, value),
        removeItem: (key: string) => storedValues.delete(key),
      } as Storage,
    });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = undefined;
    }
    container?.remove();
    container = undefined;
    delete (window as Window & { gtag?: unknown }).gtag;
    delete (window as Window & { dataLayer?: unknown }).dataLayer;
    document.querySelector('script[data-agent-utils-ga]')?.remove();
    try {
      window.localStorage.removeItem('agent_utils_analytics_consent');
    } catch {
      // The blocked-storage case deliberately makes this cleanup unavailable.
    }
    document.cookie = 'agent_utils_analytics_consent=; Max-Age=0; Path=/';
    window.history.replaceState(null, '', '/');
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = originalMeasurementId;
  });

  it('renders no consent dialog and initializes GA automatically when configured', async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    // Import after setting the ID because the component captures it at module load.
    const { default: AnalyticsConsent } = await import('@/components/AnalyticsConsent');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(AnalyticsConsent));
    });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).not.toContain('Accept analytics');
    expect(document.querySelector<HTMLScriptElement>('script[data-agent-utils-ga]')?.src)
      .toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST');
    // gtag.js only processes commands queued as the official snippet's
    // `arguments` object, so the queue holds arguments-form entries.
    expect(window.dataLayer).toContainEqual(expect.objectContaining({
      0: 'consent',
      1: 'default',
      2: { analytics_storage: 'granted', ad_storage: 'granted' },
    }));
    expect(window.dataLayer).toContainEqual(expect.objectContaining({
      0: 'config',
      1: 'G-TEST',
      2: { anonymize_ip: true, send_page_view: false },
    }));
    expect(window.dataLayer).toContainEqual(expect.objectContaining({
      0: 'event',
      1: 'page_view',
      2: { page_path: '/' },
    }));
  });

  it('does not send client events after a visitor declines analytics', () => {
    window.localStorage.setItem('agent_utils_analytics_consent', 'declined');
    const gtag = vi.fn();
    window.gtag = gtag;

    trackEvent('tool_viewed', { tool_slug: 'audit-log' });

    expect(gtag).not.toHaveBeenCalled();
  });

  it('honors a declined cookie when localStorage has no decision', async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    document.cookie = 'agent_utils_analytics_consent=declined; Path=/';
    const { default: AnalyticsConsent } = await import('@/components/AnalyticsConsent');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(AnalyticsConsent));
    });

    expect(document.querySelector('script[data-agent-utils-ga]')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it('fails closed if the persisted opt-out cannot be read', async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('storage blocked'); },
    });
    const { default: AnalyticsConsent } = await import('@/components/AnalyticsConsent');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(AnalyticsConsent));
    });

    expect(document.querySelector('script[data-agent-utils-ga]')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it('keeps declined visitors opted out', async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    window.localStorage.setItem('agent_utils_analytics_consent', 'declined');
    const { default: AnalyticsConsent } = await import('@/components/AnalyticsConsent');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(AnalyticsConsent));
    });

    expect(document.querySelector('script[data-agent-utils-ga]')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('normalizes handoff IDs in page views', async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    window.history.replaceState(null, '', '/h/private-handoff-id');
    const { default: AnalyticsConsent } = await import('@/components/AnalyticsConsent');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(createElement(AnalyticsConsent));
    });

    expect(window.dataLayer).toContainEqual(expect.objectContaining({
      0: 'event',
      1: 'page_view',
      2: { page_path: '/h/[handoffId]' },
    }));
  });
});
