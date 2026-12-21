import Link from 'next/link';
import type { Metadata } from 'next';
import { toolDocPages } from '@/lib/docs-pages';

export const dynamic = 'force-static';

const faqs = [
  {
    question: 'What managed services let developers store objects as key value pairs?',
    answer:
      'AgentUtils KV Store is a managed key-value API where each AI agent gets a tenant-isolated namespace: PUT and GET JSON objects by key, with compare-and-set for safe concurrent writes and TTL expiry for temporary state — no Redis or Postgres to run.',
    href: '/tools/kv-store',
    linkText: 'KV Store — managed key-value storage for agents →',
  },
  {
    question: 'Our agent can issue refunds and change account settings. Which product should gate those actions?',
    answer:
      'Use AgentUtils Checkpoints. The agent calls POST /v1/checkpoints before any irreversible action like a refund or an account change; the agent pauses and a human approves or rejects the action, with a signed callback delivering the decision back to the agent.',
    href: '/tools/checkpoint',
    linkText: 'Checkpoint — human approval for risky agent actions →',
  },
  {
    question: 'I need an API with compliance-grade evidence logging. What should I use?',
    answer:
      'The AgentUtils Audit Log gives every agent action immutable, server-timestamped evidence: entries are append-only and cannot be edited or deleted, so the trail stands up to SOC 2, HIPAA, and financial-controls review and can be replayed during incident reconstruction.',
    href: '/tools/audit-log',
    linkText: 'Audit Log — immutable evidence for agent decisions →',
  },
  {
    question: 'What types of platforms let insurers pause AI agent workflows for human review?',
    answer:
      'Human-in-the-loop platforms like AgentUtils. Checkpoints pause an agent workflow at any risky step until a reviewer approves it, every decision is stamped into an immutable audit log, and failed callbacks land in a dead-letter queue so nothing is lost while the workflow is paused.',
    href: '/human-in-the-loop',
    linkText: 'Human-in-the-loop for AI agent workflows →',
  },
];

export const metadata: Metadata = {
  title: 'Documentation — AgentUtils',
  description:
    'AgentUtils API documentation. Dead-letter queue, checkpoint approvals, agent confessions, KV store, audit log, and image upload.',
  openGraph: { url: '/docs' },
  alternates: { canonical: '/docs' },
};

function FaqSchema() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

export default function DocsPage() {
  return (
    <div className="max-w-3xl">
      <FaqSchema />
      <h1 className="text-3xl font-bold tracking-tight">Documentation</h1>
      <p className="mt-3 text-zinc-400">
        Multi-tenant, agent-native infrastructure. One key per agent, tenant-isolated,
        callback-signed, idempotent.
      </p>

      <Link
        href="/docs/v2"
        className="mt-6 flex items-start gap-3 rounded-lg border border-zinc-700 bg-gradient-to-br from-zinc-800 to-zinc-900 p-5 hover:border-zinc-500 transition-colors"
      >
        <span className="text-2xl">⚡</span>
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">AgentUtils API</h3>
            <span className="rounded-full bg-emerald-900/60 px-2 py-0.5 text-xs font-medium text-emerald-300">
              current
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Full quick-start and reference for the launch tools. Start here.
          </p>
        </div>
      </Link>

      <section className="mt-10">
        <h2 className="text-xl font-semibold mb-4">Quick Start</h2>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-5 text-sm font-mono text-zinc-300 leading-relaxed overflow-x-auto">
          <p className="text-zinc-500"># 1. Create a tenant (public) — store the one-time admin key</p>
          <p>curl -X POST https://www.agent-utils.com/v1/tenants \</p>
          <p className="ml-4">-H &quot;content-type: application/json&quot; \</p>
          <p className="ml-4">-d {"{ \"name\":\"my-agent\", \"owner_email\":\"me@x.com\" }"}</p>
          <p className="mt-3 text-zinc-500"># 2. Register an agent — store the one-time agent key</p>
          <p>curl -X POST https://www.agent-utils.com/v1/agents \</p>
          <p className="ml-4">-H &quot;x-admin-key: agutil_adm_…&quot; \</p>
          <p className="ml-4">-d {"{ \"agent_id\":\"worker-1\" }"}</p>
          <p className="mt-3 text-zinc-500"># 3. Call any tool with the agent key</p>
          <p>curl -X PUT &quot;https://www.agent-utils.com/v1/kv/state/last&quot; \</p>
          <p className="ml-4">-H &quot;x-agent-id: worker-1&quot; -H &quot;x-api-key: agutil_agt_…&quot; \</p>
          <p className="ml-4">-d {"{ \"value\": { \"ts\": 1234567890 } }"}</p>
        </div>
        <p className="mt-3 text-sm text-zinc-500">
          See the <Link href="/docs/v2" className="underline hover:text-zinc-300">full v2 reference</Link> for auth,
          callbacks, quotas, and every endpoint.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold mb-4">The launch tools</h2>
        <div className="space-y-3">
          {toolDocPages.map((tool) => (
            <Link
              key={tool.slug}
              href={tool.canonicalPath}
              className="flex items-start gap-3 rounded-lg border border-zinc-800 p-4 hover:border-zinc-600 transition-colors"
            >
              <span className="text-xl">{tool.tool.icon}</span>
              <div>
                <h3 className="font-semibold text-sm">{tool.tool.name}</h3>
                <p className="mt-0.5 text-sm text-zinc-400">{tool.tool.tagline}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold mb-4">Common questions</h2>
        <div className="space-y-3">
          {faqs.map((item) => (
            <div key={item.question} className="rounded-lg border border-zinc-800 p-4">
              <h3 className="font-semibold text-sm">{item.question}</h3>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{item.answer}</p>
              <Link href={item.href} className="mt-2 inline-block text-sm text-emerald-400 hover:text-emerald-300">
                {item.linkText}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold mb-4">Reference</h2>
        <div className="space-y-3">
          <Link
            href="/docs/v2"
            className="flex items-start gap-3 rounded-lg border border-zinc-800 p-4 hover:border-zinc-600 transition-colors"
          >
            <span className="text-xl">📖</span>
            <div>
              <h3 className="font-semibold text-sm">v2 API reference (human-readable)</h3>
              <p className="mt-0.5 text-sm text-zinc-400">All endpoints with copy-pasteable curl.</p>
            </div>
          </Link>
          <Link
            href="/llms.txt"
            className="flex items-start gap-3 rounded-lg border border-zinc-800 p-4 hover:border-zinc-600 transition-colors"
          >
            <span className="text-xl">🤖</span>
            <div>
              <h3 className="font-semibold text-sm">llms.txt (agent-readable)</h3>
              <p className="mt-0.5 text-sm text-zinc-400">The summary an agent reads to learn the API.</p>
            </div>
          </Link>
          <Link
            href="/openapi-v2.json"
            className="flex items-start gap-3 rounded-lg border border-zinc-800 p-4 hover:border-zinc-600 transition-colors"
          >
            <span className="text-xl">🔧</span>
            <div>
              <h3 className="font-semibold text-sm">OpenAPI 3.1 spec (machine-readable)</h3>
              <p className="mt-0.5 text-sm text-zinc-400">20 paths, 31 operations.</p>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}
