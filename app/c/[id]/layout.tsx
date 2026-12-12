import type { Metadata } from 'next';

// /c/{id}?t=… is the confession magic-link review page — the token in the
// URL is the only auth. Deliberate policy, same two layers as /h/{id}:
// robots.txt disallows /c/ for every crawler group (app/robots.ts), and this
// layout noindexes with a route-specific canonical that drops the ?t= query
// — the root layout defaults every page's canonical to "/", which must never
// absorb (or be fed) a tokenized URL. The page is a client component and
// cannot export metadata, so this lives in the layout.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    robots: { index: false, follow: false },
    alternates: { canonical: `/c/${id}` },
  };
}

export default function ConfessionReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
