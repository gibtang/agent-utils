import type { Metadata } from 'next';

// /c/{id}?t=… is the confession magic-link review page — the token in the URL
// is the only auth, so the URL must never be indexed or canonicalized to "/"
// by the root layout's robots default. The page itself is a client component
// and cannot export metadata, so the noindex lives in this layout.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ConfessionReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
