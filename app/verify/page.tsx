import { type Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import VerifyChain from '@/components/tools/VerifyChain';
import MobileNav from '@/components/MobileNav';
import GetApiKeyButton from '@/components/GetApiKeyButton';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Verify an Audit Trail — Free, No Signup | AgentUtils',
  description:
    'Paste an AgentUtils audit segment and the public verifier recomputes its tamper-evident hash chain — the segment travels in a POST body and is not stored. No API key, no signup. Embed the "Audit trail verified by AgentUtils" badge on your own site.',
  alternates: { canonical: 'https://www.agent-utils.com/verify' },
  openGraph: {
    title: 'Verify an Audit Trail — Free, No Signup | AgentUtils',
    description: 'Paste an audit segment and verify its tamper-evident hash chain. No key, no signup.',
    type: 'website',
    url: 'https://www.agent-utils.com/verify',
    siteName: 'AgentUtils',
  },
};

export default function VerifyPage() {
  const embedSnippet = `<script
  src="https://www.agent-utils.com/embed/audit-badge.js"
  data-text="Audit trail verified by AgentUtils"
  async
></script>`;

  return (
    <>
      <nav className="fixed top-0 w-full z-50 bg-space-black/80 backdrop-blur-md border-b border-border-subtle">
        <div className="flex items-center justify-between px-[var(--spacing-gutter)] py-4 max-w-[var(--spacing-container-max)] mx-auto">
          <Link href="/" className="text-[32px] font-semibold tracking-tight text-on-surface font-[family-name:var(--font-geist-sans)] min-h-[44px] flex items-center">
            AgentUtils
          </Link>
          <div className="flex items-center gap-8 text-base text-on-surface-variant">
            <div className="hidden md:flex items-center gap-8 text-base text-on-surface-variant">
              <Link href="/docs" className="text-primary-container font-bold hover:text-primary-fixed-dim transition-colors duration-200 py-3 px-1 min-h-[44px] flex items-center">
                Docs
              </Link>
              <Link href="/tools/audit-log" className="hover:text-primary-fixed-dim transition-colors duration-200 py-3 px-1 min-h-[44px] flex items-center">
                Audit Log API
              </Link>
            </div>
            <MobileNav />
            <GetApiKeyButton
              className="bg-primary-container text-on-primary-container px-6 py-3 rounded-md font-bold hover:bg-primary transition-all scale-100 active:scale-95 min-h-[44px] flex items-center"
            >
              Get API Key
            </GetApiKeyButton>
          </div>
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-6 py-16 pt-28">
        <header>
          <p className="text-sm text-zinc-500 mb-2">🔍 Free verification — no signup, no API key</p>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight">Verify an AI-agent audit trail</h1>
          <p className="mt-4 text-lg text-zinc-400 max-w-2xl">
            Every AgentUtils audit entry is hashed onto a tamper-evident chain. Paste a segment below and the public
            verifier recomputes every hash and linkage — the same code path the API uses — and shows the chain timeline.
            Your segment travels in a POST request body and is never stored.
          </p>
        </header>

        <Suspense fallback={null}>
          <VerifyChain />
        </Suspense>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">How the chain works</h2>
          <p className="text-zinc-300 leading-relaxed">
            When your agent writes an audit entry, the server computes <code className="text-zinc-400">chain_hash = SHA-256(everything in the entry + the previous entry&apos;s chain_hash)</code>.
            The first entry chains from a public genesis value. Changing any past entry — action, payload, even the timestamp — breaks every hash after it, so the
            tampering is detectable by anyone holding the exported segment. Verify it here, or call the public endpoint yourself:
          </p>
          <pre className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed overflow-x-auto text-zinc-300">
            <code>{`curl -X POST "https://www.agent-utils.com/verify/chain" \\
  -H "content-type: application/json" \\
  -d @segment.json`}</code>
          </pre>
          <p className="mt-3 text-sm text-zinc-500">
            Use the POST body for real segments — a GET query string would leak them into access logs and browser
            history. Export a segment with <code>GET /v1/audit</code> (every entry includes <code>chain_hash</code> and{' '}
            <code>prev_chain_hash</code>) — see the{' '}
            <Link href="/docs/audit-log" className="text-emerald-400 hover:text-emerald-300">audit-log docs</Link>.
          </p>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">Show it off: the embeddable badge</h2>
          <p className="text-zinc-300 leading-relaxed">
            If your product&apos;s actions are audited with AgentUtils, prove it to your users. One script tag renders an
            &quot;Audit trail verified by AgentUtils&quot; badge that deep-links here. Every embedding site is a public, verifiable claim — not a screenshot.
          </p>
          <pre className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed overflow-x-auto text-zinc-300">
            <code>{embedSnippet}</code>
          </pre>
          <p className="mt-3 text-sm text-zinc-500">
            Optional attributes: <code>data-text</code> (custom label) and <code>data-target</code> (element id to mount
            into). The badge links here without carrying your audit segment in the URL — visitors paste it on /verify,
            where it stays in a POST body. The script is a single self-contained file, under 10 KB, no network calls of
            its own.
          </p>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">Use the audit chain in production</h2>
          <p className="text-zinc-300 leading-relaxed">
            The chain is built automatically as your agents write audit entries — no extra calls, no configuration.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/tools/audit-log"
              className="px-5 py-3 rounded-lg bg-zinc-100 text-zinc-950 font-semibold hover:bg-white transition-colors text-sm"
            >
              Explore the Audit Log API →
            </Link>
            <Link
              href="/docs/audit-log"
              className="px-5 py-3 rounded-lg border border-zinc-700 text-zinc-300 font-medium hover:border-zinc-500 transition-colors text-sm"
            >
              Read the audit-log docs
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
