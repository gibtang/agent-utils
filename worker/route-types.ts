import type { ReactNode } from "react";
import { NEXT_NOT_FOUND_DIGEST, NextNotFoundError, notFound, redirect as navigationRedirect } from "./next-shims/navigation";

/**
 * Structural view of Next's Metadata (the real type has extra variants
 * these routes never emit — see worker/metadata.tsx for the resolver).
 */
export type MetadataLike = {
  title?: string | null;
  description?: string | null;
  keywords?: string[] | string | null;
  alternates?: { canonical?: string | null } | null;
  robots?: {
    index?: boolean | string;
    follow?: boolean | string;
    googleBot?: { index?: boolean | string; follow?: boolean | string; "max-image-preview"?: string; "max-snippet"?: number } | null;
  } | null;
  openGraph?: {
    title?: string;
    description?: string;
    url?: string;
    siteName?: string;
    type?: string;
    locale?: string;
    images?: Array<{ url: string; width?: number; height?: number }>;
  } | null;
  twitter?: {
    card?: string;
    title?: string;
    description?: string;
  } | null;
};

export type RouteParams = Record<string, string>;
export type RouteSearchParams = Record<string, string | string[] | undefined>;

export type PageProps = {
  params?: Promise<RouteParams>;
  searchParams?: Promise<RouteSearchParams>;
};

type PageComponent = (props: never) => ReactNode | Promise<ReactNode>;
type MetadataFactory = (props: never) => MetadataLike | Promise<MetadataLike>;

export type PageRoute = {
  page: PageComponent;
  metadata?: MetadataLike | MetadataFactory;
};

export type { MetadataFactory };

export { navigationRedirect, notFound };

export function isNextRedirectDigest(digest: string | undefined): string | undefined {
  if (digest && digest.startsWith("NEXT_REDIRECT;")) {
    const parts = digest.split(";");
    return parts[2] || undefined;
  }
  return undefined;
}

export { NEXT_NOT_FOUND_DIGEST, NextNotFoundError };
