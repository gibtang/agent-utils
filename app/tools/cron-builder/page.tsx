import { type Metadata } from 'next';
import Link from 'next/link';
import CronBuilder from '@/components/tools/CronBuilder';
import MobileNav from '@/components/MobileNav';
import GetApiKeyButton from '@/components/GetApiKeyButton';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Natural Language to Cron Generator — Free, No Signup | AgentUtils',
  description:
    'Type "every weekday at 9am ET" and get the cron expression, a plain-English readback, the next 5 run times, and a ready-to-run schedule. Free cron builder — no signup, runs in your browser.',
  keywords: ['natural language to cron', 'cron expression generator', 'cron builder', 'english to crontab', 'cron every weekday at 9am'],
  alternates: { canonical: 'https://www.agent-utils.com/tools/cron-builder' },
  openGraph: {
    title: 'Natural Language to Cron Generator — Free, No Signup | AgentUtils',
    description: 'Plain English → cron expression + next 5 run times. Free, no signup.',
    type: 'website',
    url: 'https://www.agent-utils.com/tools/cron-builder',
    siteName: 'AgentUtils',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Natural Language to Cron Generator | AgentUtils',
    description: 'Plain English → cron expression + next 5 run times. Free, no signup.',
  },
};

export default function CronBuilderPage() {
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
          <p className="text-sm text-zinc-500 mb-2">⏰ Free tool — no signup, runs entirely in your browser</p>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight">Natural language → cron</h1>
          <p className="mt-4 text-lg text-zinc-400 max-w-2xl">
            Describe the schedule in plain English. Get the cron expression, a readback you can sanity-check, the next
            five run times, and a line you can paste straight into crontab or an agent workflow.
          </p>
        </header>

        <CronBuilder />

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">What it understands</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { title: 'Times', body: '9am, 17:00, 9:30am, noon, midnight — plus a timezone: "in ET", "in PT", "in UTC", or any IANA zone.' },
              { title: 'Days', body: 'every day, weekdays, weekends, single days ("every monday"), lists ("monday and friday"), day-of-month ("on the 15th").' },
              { title: 'Intervals', body: 'every 5 minutes, every 2 hours — with an optional window: "every 10 minutes from 9am to 5pm".' },
              { title: 'Months', body: '"every january 1st", "in march" — month and day-of-month fields together.' },
            ].map((card) => (
              <div key={card.title} className="rounded-lg border border-zinc-800 p-4">
                <h3 className="font-medium text-zinc-100">{card.title}</h3>
                <p className="mt-2 text-sm text-zinc-400">{card.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-zinc-500">
            The parser is deterministic phrase rules — no AI in the loop — so the same phrase always yields the same
            expression, and anything it cannot map to a schedule is an explicit error, never a guessed cron line.
          </p>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">Run it on a schedule that survives restarts</h2>
          <p className="text-zinc-300 leading-relaxed">
            Cron expressions are only half the job — the run still has to happen. AgentUtils&apos; Scheduler delivers
            one-off callbacks with automatic retries and dead-letter-queue fallback, so a failed agent run is visible
            instead of silently lost.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/tools/scheduler"
              className="px-5 py-3 rounded-lg bg-zinc-100 text-zinc-950 font-semibold hover:bg-white transition-colors text-sm"
            >
              Explore the Scheduler API →
            </Link>
            <Link
              href="/docs/scheduler"
              className="px-5 py-3 rounded-lg border border-zinc-700 text-zinc-300 font-medium hover:border-zinc-500 transition-colors text-sm"
            >
              Read the scheduler docs
            </Link>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-3">More free tools</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link href="/tools/converter" className="rounded-lg border border-zinc-800 p-4 transition-colors hover:border-zinc-600">
              <h3 className="font-medium text-zinc-100">🔧 Tool schema converter</h3>
              <p className="mt-2 text-sm text-zinc-400">Convert tool definitions between OpenAI, Anthropic, Gemini, and MCP — free, no signup.</p>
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
