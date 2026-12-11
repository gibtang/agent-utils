'use client';

/**
 * Client verifier for /verify (#36). Posts the pasted segment to the public
 * endpoint /verify/chain — the same shared chain module the audit write path
 * uses — and renders a human-readable result with the chain timeline.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

interface VerifyProblem {
  index: number;
  audit_id: string | null;
  reason: string;
}

interface VerifyTimelineRow {
  audit_id: string;
  action: string;
  timestamp: string;
  valid: boolean;
}

interface VerifyResponse {
  valid: boolean;
  checked: number;
  first_invalid_index: number | null;
  problems: VerifyProblem[];
  timeline: VerifyTimelineRow[];
  error?: string;
  message?: string;
}

const SAMPLE = JSON.stringify(
  [
    {
      audit_id: 'log_sample_1',
      agent_id: 'worker-1',
      action: 'deployment.initiated',
      resource_type: 'deployment',
      resource_id: null,
      payload: { v: 1 },
      metadata: null,
      timestamp: '2026-12-11T00:00:00.000Z',
      request_id: null,
      prev_chain_hash: '0000000000000000000000000000000000000000000000000000000000000000',
      chain_hash: 'PASTE-A-REAL-CHAIN-HASH-HERE',
    },
  ],
  null,
  2,
);

export default function VerifyChain() {
  const searchParams = useSearchParams();
  const [segment, setSegment] = useState(() => (searchParams.get('chain') ?? '').slice(0, 256 * 1024));
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  // The ?chain= deep-link prefills the textarea once; then remove it from the
  // address bar so the full segment does not persist in history, shares, or
  // refreshes. The segment never travels back to the server in a GET URL —
  // verification POSTs the body.
  useEffect(() => {
    if (searchParams.get('chain') !== null && typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/verify');
    }
    // Runs once on mount; searchParams is read only for the initial prefill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify() {
    setBusy(true);
    setRequestError(null);
    setResult(null);
    try {
      const res = await fetch('/verify/chain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ entries: JSON.parse(segment) }),
      });
      const body = (await res.json()) as VerifyResponse;
      if (!res.ok && body.error) {
        setRequestError(body.message ?? body.error);
      } else {
        setResult(body);
      }
    } catch (parseError) {
      setRequestError(parseError instanceof Error ? `Segment is not valid JSON: ${parseError.message}` : 'Segment is not valid JSON.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-8">
      <label htmlFor="chain-segment" className="block text-sm font-medium text-zinc-300">
        Paste an audit segment (the <code className="text-zinc-400">data</code> array from <code className="text-zinc-400">GET /v1/audit</code>)
      </label>
      <textarea
        id="chain-segment"
        value={segment}
        onChange={(e) => setSegment(e.target.value)}
        rows={10}
        spellCheck={false}
        placeholder={SAMPLE}
        className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-sm text-zinc-300 focus:border-zinc-600 focus:outline-none"
      />
      <div className="mt-3 flex gap-3">
        <button
          type="button"
          onClick={verify}
          disabled={busy || segment.trim().length === 0}
          className="rounded-lg bg-zinc-100 px-5 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Verifying…' : 'Verify chain'}
        </button>
        <button
          type="button"
          onClick={() => {
            setSegment('');
            setResult(null);
            setRequestError(null);
          }}
          className="rounded-lg border border-zinc-700 px-5 py-3 text-sm font-medium text-zinc-300 transition-colors hover:border-zinc-500"
        >
          Clear
        </button>
      </div>

      {requestError && (
        <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-300">{requestError}</p>
      )}

      {result && (
        <div className="mt-8">
          <div
            className={`rounded-lg border p-4 ${result.valid ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-rose-500/50 bg-rose-500/10'}`}
          >
            <p className={`text-lg font-semibold ${result.valid ? 'text-emerald-300' : 'text-rose-300'}`}>
              {result.valid ? '✓ Chain verified' : '✗ Verification failed'}
            </p>
            <p className="mt-1 text-sm text-zinc-400">
              {result.checked} {result.checked === 1 ? 'entry' : 'entries'} hash-verified.
              {result.first_invalid_index !== null && ` First invalid entry at index ${result.first_invalid_index}.`}
            </p>
          </div>

          {result.problems.length > 0 && (
            <ul className="mt-4 space-y-2">
              {result.problems.map((p, i) => (
                <li key={i} className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
                  <span className="font-mono">[{p.index}]</span> {p.audit_id ?? '(unknown)'} — {p.reason}
                </li>
              ))}
            </ul>
          )}

          {result.timeline.length > 0 && (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-500">
                    <th className="py-2 pr-4 font-medium">#</th>
                    <th className="py-2 pr-4 font-medium">Entry</th>
                    <th className="py-2 pr-4 font-medium">Action</th>
                    <th className="py-2 pr-4 font-medium">Server timestamp</th>
                    <th className="py-2 font-medium">Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {result.timeline.map((row, i) => (
                    <tr key={`${row.audit_id}-${i}`}>
                      <td className="py-2 pr-4 text-zinc-500">{i}</td>
                      <td className="py-2 pr-4 font-mono text-zinc-300">{row.audit_id}</td>
                      <td className="py-2 pr-4 text-zinc-300">{row.action}</td>
                      <td className="py-2 pr-4 text-zinc-400">{row.timestamp}</td>
                      <td className={`py-2 ${row.valid ? 'text-emerald-400' : 'text-rose-400'}`}>{row.valid ? 'match' : 'mismatch'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
