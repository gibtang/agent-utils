'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const CONSENT_KEY = 'agent_utils_analytics_consent';
const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

function isAnalyticsDeclined(): boolean {
  try {
    if (document.cookie.split(';').some((cookie) => cookie.trim() === `${CONSENT_KEY}=declined`)) {
      return true;
    }
    return window.localStorage.getItem(CONSENT_KEY) === 'declined';
  } catch {
    return true;
  }
}

function loadAnalytics(): void {
  if (!GA_MEASUREMENT_ID || typeof window === 'undefined' || isAnalyticsDeclined()) return;

  window.dataLayer = window.dataLayer ?? [];
  if (!window.gtag) {
    // gtag.js only processes command entries queued as the official
    // snippet's `arguments` object. Array entries (the pre-migration shim)
    // sit in dataLayer unprocessed, so `config` never ran and no beacon was
    // ever sent — verified: the same page fires from 127.0.0.1 with the
    // official queue format and never fires with Array pushes.
    window.gtag = function () {
      // A rest array is a real Array, which gtag.js ignores; only the
      // arguments object processes.
      // eslint-disable-next-line prefer-rest-params
      (window.dataLayer as unknown[] | undefined)?.push(arguments);
    };
  }

  if (!document.querySelector('script[data-agent-utils-ga]')) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
    script.dataset.agentUtilsGa = 'true';
    document.head.appendChild(script);
  }

  // Consent must have an explicit default before gtag.js reads the queue:
  // browsers in Chrome's privacy experiments (pscdl) otherwise default
  // analytics_storage to denied and silently drop every hit. Analytics is
  // on unless the visitor declined (see isAnalyticsDeclined above).
  window.gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'granted',
  });
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    anonymize_ip: true,
    send_page_view: false,
  });
}

function normalizePagePath(pathname: string): string {
  return pathname.replace(/^\/h\/[^/]+(?=\/|$)/, '/h/[handoffId]');
}

export default function AnalyticsConsent() {
  const pathname = usePathname();

  useEffect(() => {
    loadAnalytics();
  }, []);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID || !window.gtag || isAnalyticsDeclined()) return;
    window.gtag('event', 'page_view', { page_path: normalizePagePath(pathname) });
  }, [pathname]);

  return null;
}
