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
  window.gtag = window.gtag ?? ((...args: unknown[]) => {
    (window.dataLayer as unknown[] | undefined)?.push(args);
  });

  if (!document.querySelector('script[data-agent-utils-ga]')) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
    script.dataset.agentUtilsGa = 'true';
    document.head.appendChild(script);
  }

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
