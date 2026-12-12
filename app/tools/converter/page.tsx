import { type Metadata } from 'next';
import Link from 'next/link';
import SchemaConverter from '@/components/tools/SchemaConverter';
import MobileNav from '@/components/MobileNav';
import GetApiKeyButton from '@/components/GetApiKeyButton';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'AI Tool Schema Converter — OpenAI ⇄ Anthropic ⇄ Gemini ⇄ MCP | Free | AgentUtils',
  description:
    'Convert agent tool/function definitions between OpenAI, Anthropic, Gemini, and MCP schema formats — free, no signup, runs in your browser. Inline validation for every dialect.',
  keywords: ['tool schema converter', 'openai to anthropic tool converter', 'gemini function declarations converter', 'mcp input schema', 'llm tool definition converter'],
  alternates: { canonical: 'https://www.agent-utils.com/tools/converter' },
  openGraph: {
    title: 'AI Tool Schema Converter — OpenAI ⇄ Anthropic ⇄ Gemini ⇄ MCP | Free | AgentUtils',
    description: 'Paste any tool definition, get the equivalent schema for all four dialects. Free, no signup.',
    type: 'website',
    url: 'https://www.agent-utils.com/tools/converter',
    siteName: 'AgentUtils',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Tool Schema Converter — OpenAI ⇄ Anthropic ⇄ Gemini ⇄ MCP | AgentUtils',
    description: 'Convert tool definitions between OpenAI, Anthropic, Gemini, and MCP. Free, no signup.',
  },
};

export default function ConverterPage() {
  const productionCurl = `curl -X POST https://www.agent-utils.com/v1/audit \\
  -H "x-agent-id: my-agent" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "action": "tool.get_weather.called",
    "resource_type": "tool_call",
    "payload": { "city": "Tokyo", "unit": "c" }
  }'`;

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
              <Link href="/tools" className="hover:text-primary-fixed-dim transition-colors duration-200 py-3 px-1 min-h-[44px] flex items-center">
                Tools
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
          <p className="text-sm text-zinc-500 mb-2">🔧 Free tool — no signup, runs entirely in your browser</p>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight">LLM tool-schema converter</h1>
          <p className="mt-4 text-lg text-zinc-400 max-w-2xl">
            Paste a tool definition from any provider — OpenAI, Anthropic, Gemini, or MCP — and get the equivalent for
            the other three, with validation and nothing sent to a server.
          </p>
        </header>

        <SchemaConverter />

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">What gets converted</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                title: 'OpenAI ⇄ Anthropic',
                body: 'Chat Completions tools (type: "function", parameters) ↔ Messages API tools (input_schema). Plain JSON Schema passes through on both sides.',
              },
              {
                title: 'Gemini functionDeclarations',
                body: 'Gemini accepts an OpenAPI 3.0 subset. Unsupported keys ($ref, oneOf, additionalProperties, …) are dropped and reported as warnings instead of failing silently.',
              },
              {
                title: 'MCP inputSchema',
                body: 'Model Context Protocol tools expose inputSchema JSON Schema — converted to and from every provider wrapper.',
              },
              {
                title: 'Validation built in',
                body: 'Missing names, non-object schemas, and dialect-specific conflicts surface inline before you paste a broken definition into an agent.',
              },
            ].map((card) => (
              <div key={card.title} className="rounded-lg border border-zinc-800 p-4">
                <h3 className="font-medium text-zinc-100">{card.title}</h3>
                <p className="mt-2 text-sm text-zinc-400">{card.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">Use the tool in production — with a tamper-evident trail</h2>
          <p className="text-zinc-300 leading-relaxed">
            Agents built on AgentUtils can log every tool call to a hash-chained audit trail with one call. The same key
            unlocks scheduled callbacks, human-in-the-loop gates, and durable state.
          </p>
          <pre className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed overflow-x-auto text-zinc-300">
            <code>{productionCurl}</code>
          </pre>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/tools/audit-log"
              className="px-5 py-3 rounded-lg bg-zinc-100 text-zinc-950 font-semibold hover:bg-white transition-colors text-sm"
            >
              Explore the Audit Log API →
            </Link>
            <Link
              href="/verify"
              className="px-5 py-3 rounded-lg border border-zinc-700 text-zinc-300 font-medium hover:border-zinc-500 transition-colors text-sm"
            >
              Verify an audit trail — free
            </Link>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">More free tools</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link href="/tools/cron-builder" className="rounded-lg border border-zinc-800 p-4 transition-colors hover:border-zinc-600">
              <h3 className="font-medium text-zinc-100">⏰ Cron builder</h3>
              <p className="mt-2 text-sm text-zinc-400">Plain English → cron expression, next 5 run times, ready-to-run schedule.</p>
            </Link>
            <Link href="/verify" className="rounded-lg border border-zinc-800 p-4 transition-colors hover:border-zinc-600">
              <h3 className="font-medium text-zinc-100">🔍 Audit verifier</h3>
              <p className="mt-2 text-sm text-zinc-400">Verify a tamper-evident audit chain segment — no key needed.</p>
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
