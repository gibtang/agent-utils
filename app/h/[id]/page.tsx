import type { Metadata } from 'next';
import HandoffForm from '@/components/handoff/HandoffForm';
import { viewHandoffForForm } from '@/lib/handoff/service';

export const dynamic = 'force-dynamic';

// /h/{id}?t=… is a credential-handoff view — the token in the URL is the
// only auth, so this surface has a deliberate two-layer policy:
//   1. robots.txt disallows /h/ for every crawler group (app/robots.ts);
//   2. this page is noindex/nofollow, with a route-specific canonical that
//      deliberately drops the ?t= query — the root layout defaults every
//      page's canonical to "/", and letting a tokenized URL consolidate
//      onto (or be recorded as) any canonical is unacceptable.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    robots: { index: false, follow: false },
    alternates: { canonical: `/h/${id}` },
  };
}

const unavailable = <main><p>This link is no longer available.</p></main>;

export default async function HandoffPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string | string[] }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === 'string' ? query.t : '';
  let form;
  try { form = await viewHandoffForForm(token); } catch { return unavailable; }
  // Do not reveal whether a valid token was paired with a different path ID.
  if (form.handoffId !== id) return unavailable;
  return <main><HandoffForm handoffId={form.handoffId} token={token} title={form.title} fields={form.fields} /></main>;
}
