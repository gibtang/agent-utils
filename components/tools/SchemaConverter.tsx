'use client';

/**
 * Client converter UI for /tools/converter (#34). All conversion runs
 * client-side via lib/tools/schema-converter — no API key, no backend.
 */
import { useMemo, useState } from 'react';
import { convertToolSchema, DIALECTS, DIALECT_LABELS, type Dialect } from '@/lib/tools/schema-converter';

const SAMPLE = `{
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "get_weather",
        "description": "Current weather for a city",
        "parameters": {
          "type": "object",
          "properties": {
            "city": { "type": "string", "description": "City name" },
            "unit": { "type": "string", "enum": ["c", "f"] }
          },
          "required": ["city"]
        }
      }
    }
  ]
}`;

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

export default function SchemaConverter() {
  const [input, setInput] = useState('');
  const [forcedDialect, setForcedDialect] = useState<Dialect | ''>('');
  const [activeTab, setActiveTab] = useState<Dialect | null>(null);

  const result = useMemo(() => (input.trim() ? convertToolSchema(input, forcedDialect || undefined) : null), [input, forcedDialect]);

  // Tabs default to the first dialect other than the input dialect.
  const tabs: Dialect[] = result?.ok ? DIALECTS.filter((d) => d !== result.inputDialect) : [];
  const selectedTab = activeTab && tabs.includes(activeTab) ? activeTab : (tabs[0] ?? null);

  const toolCount = result?.ok ? result.tools.length : 0;

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="tool-input" className="block text-sm font-medium text-zinc-300">
          Paste a tool definition (auto-detects the dialect)
        </label>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="dialect-select" className="text-zinc-500">
            Input dialect
          </label>
          <select
            id="dialect-select"
            value={forcedDialect}
            onChange={(e) => setForcedDialect(e.target.value as Dialect | '')}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300"
          >
            <option value="">Auto-detect</option>
            {DIALECTS.map((d) => (
              <option key={d} value={d}>
                {DIALECT_LABELS[d]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setInput(SAMPLE)}
            className="rounded-md border border-zinc-800 px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200"
          >
            Load example
          </button>
        </div>
      </div>

      <textarea
        id="tool-input"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        rows={12}
        spellCheck={false}
        placeholder={SAMPLE}
        className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-sm text-zinc-300 focus:border-zinc-600 focus:outline-none"
      />

      {result && !result.ok && (
        <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300">{result.error}</p>
      )}

      {result && result.ok && (
        <div className="mt-8">
          <p className="text-sm text-zinc-500">
            Detected input: <span className="text-zinc-300">{DIALECT_LABELS[result.inputDialect]}</span> · {toolCount}{' '}
            {toolCount === 1 ? 'tool' : 'tools'}
          </p>

          {result.warnings.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-amber-300/90">
              {result.warnings.map((w, i) => (
                <li key={i}>⚠ {w}</li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {tabs.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setActiveTab(d)}
                className={`rounded-md px-4 py-2 text-sm transition-colors ${
                  selectedTab === d ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'border border-zinc-800 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {DIALECT_LABELS[d]}
              </button>
            ))}
          </div>

          {selectedTab && (
            <div className="mt-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                  {DIALECT_LABELS[selectedTab]} format
                </p>
                <CopyButton text={result.outputs[selectedTab]} label={DIALECT_LABELS[selectedTab]} />
              </div>
              <pre className="max-h-[28rem] overflow-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed text-zinc-300">
                <code>{result.outputs[selectedTab]}</code>
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
