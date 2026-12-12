'use client';

/**
 * Client UI for /tools/cron-builder (#35). Plain English → cron expression,
 * explanation, and the next five run times — all computed in the browser via
 * lib/tools/cron. No signup, no key.
 */
import { useMemo, useState } from 'react';
import { parseNaturalCron } from '@/lib/tools/cron/nl-to-cron';
import { nextRuns, parseCronExpression } from '@/lib/tools/cron/cron';

const EXAMPLES = [
  'every weekday at 9am ET',
  'every 15 minutes',
  'on the 1st of every month at noon',
  'every 10 minutes from 9am to 5pm',
  'every monday and friday at 17:00 in UTC',
];

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
      className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-zinc-500"
    >
      {copied ? 'Copied ✓' : `Copy ${label}`}
    </button>
  );
}

export default function CronBuilder() {
  const [input, setInput] = useState('');

  const parsed = useMemo(() => (input.trim() ? parseNaturalCron(input) : null), [input]);

  const cronOnly = useMemo(() => {
    const text = input.trim();
    if (!text || text.split(/\s+/).length !== 5) return null;
    const fields = parseCronExpression(text);
    if (!fields.ok) return null;
    return { expr: text, tz: null as string | null, explanation: 'Parsed as a 5-field cron expression.' };
  }, [input]);

  const result = parsed?.ok ? parsed : cronOnly;
  // NL parse failure is fine when the input turned out to be a cron expression.
  const error = parsed && !parsed.ok ? (cronOnly ? null : parsed.error) : null;

  const runs = useMemo(() => {
    if (!result) return null;
    return nextRuns(result.expr, { count: 5, tz: result.tz ?? undefined });
  }, [result]);

  const displayTz = result?.tz ?? 'UTC';
  const formattedRuns = useMemo(() => {
    if (!runs || !runs.ok) return [];
    const fmt = new Intl.DateTimeFormat(undefined, { timeZone: displayTz, dateStyle: 'medium', timeStyle: 'short' });
    return runs.runs.map((iso) => ({ iso, label: fmt.format(new Date(iso)) }));
  }, [runs, displayTz]);

  const scheduleCurl = result && runs && runs.ok
    ? `curl -X POST https://www.agent-utils.com/v1/schedules \\
  -H "x-agent-id: my-agent" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "callback_url": "https://your-app.com/hooks/agent",
    "callback_payload": { "trigger": "cron ${result.expr}" },
    "fire_at": "${runs.runs[0]}"
  }'`
    : null;

  const crontabLine = result ? `${result.expr}  /usr/local/bin/run-agent.sh` : null;

  return (
    <div className="mt-8">
      <label htmlFor="cron-input" className="block text-sm font-medium text-zinc-300">
        Describe the schedule in plain English — or paste an existing cron expression
      </label>
      <input
        id="cron-input"
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder='e.g. "every weekday at 9am ET"'
        spellCheck={false}
        className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-4 py-3 text-base text-zinc-300 focus:border-zinc-600 focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => setInput(example)}
            className="rounded-full border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200"
          >
            {example}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300">{error}</p>}

      {result && (
        <div className="mt-8 space-y-6">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Cron expression</p>
              <CopyButton text={result.expr} label="expression" />
            </div>
            <p className="mt-2 font-mono text-3xl tracking-wide text-emerald-400">{result.expr}</p>
            <p className="mt-3 text-sm text-zinc-400">{result.explanation}</p>
            {!result.tz && (
              <p className="mt-2 text-xs text-amber-300/80">
                No timezone in the phrase — run times below assume UTC. Add “in ET”, “in PT”, or “in America/New_York”.
              </p>
            )}
          </div>

          {runs && runs.ok && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Next 5 run times ({displayTz})</p>
              <ul className="mt-2 divide-y divide-zinc-800/60 rounded-lg border border-zinc-800">
                {formattedRuns.map((run) => (
                  <li key={run.iso} className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="text-zinc-300">{run.label}</span>
                    <span className="font-mono text-xs text-zinc-500">{run.iso}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {crontabLine && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">crontab line</p>
                <CopyButton text={crontabLine} label="crontab line" />
              </div>
              <pre className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-300 overflow-x-auto">
                <code>{crontabLine}</code>
              </pre>
            </div>
          )}

          {scheduleCurl && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                  Schedule the next run with the AgentUtils API (placeholder key)
                </p>
                <CopyButton text={scheduleCurl} label="curl" />
              </div>
              <pre className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed text-zinc-300 overflow-x-auto">
                <code>{scheduleCurl}</code>
              </pre>
              <p className="mt-2 text-xs text-zinc-500">
                AgentUtils schedules one-off callbacks with retries and DLQ fallback. For a recurring job, drive the API
                from your own cron line above — each tick can schedule the next run.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
