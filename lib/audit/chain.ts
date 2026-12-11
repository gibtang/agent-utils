/**
 * Tamper-evident audit chaining (#36).
 *
 * Every audit entry stores `chain_hash` = SHA-256 over its content plus the
 * previous entry's `chain_hash` (tenant-level chain; genesis = 64 zeros).
 * The public /verify surface re-computes those hashes over a pasted segment
 * with this same module — one code path shared by the server write path, the
 * public endpoint, the browser page, and the tests.
 *
 * Isomorphic: uses WebCrypto (`crypto.subtle`), available in Node 20+ and all
 * browsers. All functions are async.
 */

export const GENESIS_HASH = '0'.repeat(64);

/** Entry cap and serialized-size cap for one verification request. */
export const MAX_SEGMENT_ENTRIES = 100;
export const MAX_SEGMENT_BYTES = 256 * 1024;

export interface AuditChainEntry {
  audit_id: string;
  agent_id: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  payload: unknown;
  metadata: unknown;
  /** ISO 8601 timestamp, exactly as the server assigned it. */
  timestamp: string;
  request_id: string | null;
  prev_chain_hash: string | null;
  chain_hash: string;
}

export type AuditChainContent = Omit<AuditChainEntry, 'chain_hash'>;

/** Deterministic JSON: recursively sorted object keys, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The hash chain input for one entry. Field order is part of the contract. */
function chainInput(entry: AuditChainContent): string {
  return canonicalJson({
    audit_id: entry.audit_id,
    agent_id: entry.agent_id,
    action: entry.action,
    resource_type: entry.resource_type,
    resource_id: entry.resource_id,
    payload: entry.payload,
    metadata: entry.metadata,
    timestamp: entry.timestamp,
    request_id: entry.request_id,
    prev_chain_hash: entry.prev_chain_hash,
  });
}

export async function computeEntryHash(entry: AuditChainContent): Promise<string> {
  return sha256Hex(chainInput(entry));
}

export interface ChainProblem {
  index: number;
  audit_id: string | null;
  reason: string;
}

export interface ChainVerification {
  valid: boolean;
  /** Number of entries hash-verified (stops counting sense after a break). */
  checked: number;
  first_invalid_index: number | null;
  problems: ChainProblem[];
  timeline: Array<{ audit_id: string; action: string; timestamp: string; valid: boolean }>;
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/**
 * Verify a pasted segment of audit entries. Each entry's `chain_hash` is
 * recomputed from its content; `prev_chain_hash` must equal the previous
 * entry's stored hash (or the genesis/expected head for the first entry).
 */
export async function verifyChainSegment(
  entries: unknown,
  opts: { expectedPrevHead?: string; maxEntries?: number } = {},
): Promise<ChainVerification> {
  const problems: ChainProblem[] = [];
  const timeline: ChainVerification['timeline'] = [];

  if (!Array.isArray(entries)) {
    return { valid: false, checked: 0, first_invalid_index: null, problems: [{ index: 0, audit_id: null, reason: 'Segment must be an array of entries.' }], timeline };
  }
  const maxEntries = opts.maxEntries ?? MAX_SEGMENT_ENTRIES;
  if (entries.length === 0) {
    return { valid: false, checked: 0, first_invalid_index: null, problems: [{ index: 0, audit_id: null, reason: 'Segment contains no entries.' }], timeline };
  }
  if (entries.length > maxEntries) {
    return { valid: false, checked: 0, first_invalid_index: null, problems: [{ index: 0, audit_id: null, reason: `Segment exceeds ${maxEntries} entries.` }], timeline };
  }

  let checked = 0;
  let firstInvalid: number | null = null;
  let previousHash: string | null = null;

  // The audit API serializes the entry id as `id` (serialize() in
  // app/v1/audit/[[...id]]/route.ts), while the hash contract names it
  // `audit_id`. Accept either so a pasted API response verifies as-is.
  // List exports default to descending order (newest first); reorder a
  // descending paste into chain order so verification does not fail on
  // export order rather than on the chain itself. Ascending and mixed
  // segments keep their given order.
  const rows = entries as unknown[];
  const times = rows.map((row) => {
    const ts = (row as Record<string, unknown> | null)?.timestamp;
    if (typeof ts !== 'string') return Number.NaN;
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? Number.NaN : parsed;
  });
  const comparable = times.every((t) => !Number.isNaN(t));
  const descending = comparable && times.length > 1 && times.every((t, i) => i === 0 || t <= times[i - 1]);
  const ascending = comparable && times.length > 1 && times.every((t, i) => i === 0 || t >= times[i - 1]);
  const ordered = descending && !ascending ? [...rows].reverse() : rows;

  for (let i = 0; i < ordered.length; i++) {
    const raw = ordered[i] as Record<string, unknown>;
    const auditId =
      typeof raw.audit_id === 'string' && raw.audit_id.length > 0
        ? raw.audit_id
        : typeof raw.id === 'string' && raw.id.length > 0
          ? raw.id
          : null;

    if (typeof raw !== 'object' || raw === null) {
      problems.push({ index: i, audit_id: auditId, reason: 'Entry is not an object.' });
      timeline.push({ audit_id: auditId ?? '(unknown)', action: '', timestamp: '', valid: false });
      if (firstInvalid === null) firstInvalid = i;
      break;
    }

    const required: Array<[string, unknown]> = [
      ['audit_id', auditId],
      ['agent_id', raw.agent_id],
      ['action', raw.action],
      ['timestamp', raw.timestamp],
      ['chain_hash', raw.chain_hash],
    ];
    const missing = required.filter(([, v]) => typeof v !== 'string' || (v as string).length === 0).map(([k]) => k);
    if (missing.length > 0) {
      // Rows written before chain hashing went live serialize `chain_hash:
      // null` (serialize() in the audit route). Name that case instead of a
      // generic missing-field error.
      const legacyOnly = missing.length === 1 && missing[0] === 'chain_hash' && raw.chain_hash == null;
      problems.push({
        index: i,
        audit_id: auditId,
        reason: legacyOnly
          ? 'This entry was written before chain hashing went live (chain_hash is null) and cannot be chain-verified. Start the segment at the first chained entry, or re-export after the legacy backfill.'
          : `Missing required field(s): ${missing.join(', ')}.`,
      });
      timeline.push({ audit_id: auditId ?? '(unknown)', action: String(raw.action ?? ''), timestamp: String(raw.timestamp ?? ''), valid: false });
      if (firstInvalid === null) firstInvalid = i;
      break;
    }
    if (!isHash(raw.chain_hash)) {
      problems.push({ index: i, audit_id: auditId, reason: 'chain_hash is not a 64-char hex SHA-256.' });
      timeline.push({ audit_id: auditId ?? '(unknown)', action: String(raw.action), timestamp: String(raw.timestamp), valid: false });
      if (firstInvalid === null) firstInvalid = i;
      break;
    }

    const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
    const entry: AuditChainEntry = {
      audit_id: auditId as string,
      agent_id: String(raw.agent_id),
      action: String(raw.action),
      resource_type: strOrNull(raw.resource_type),
      resource_id: strOrNull(raw.resource_id),
      payload: raw.payload ?? null,
      metadata: raw.metadata ?? null,
      timestamp: String(raw.timestamp),
      request_id: strOrNull(raw.request_id),
      prev_chain_hash: strOrNull(raw.prev_chain_hash),
      chain_hash: String(raw.chain_hash),
    };

    const recomputed = await computeEntryHash(entry);
    if (recomputed !== entry.chain_hash) {
      problems.push({ index: i, audit_id: entry.audit_id, reason: 'Hash mismatch: content does not match chain_hash (entry was modified after being written).' });
      timeline.push({ audit_id: entry.audit_id, action: entry.action, timestamp: entry.timestamp, valid: false });
      if (firstInvalid === null) firstInvalid = i;
      break;
    }

    const expectedPrev = i === 0 ? (opts.expectedPrevHead ?? GENESIS_HASH) : previousHash;
    if (entry.prev_chain_hash !== expectedPrev) {
      problems.push({ index: i, audit_id: entry.audit_id, reason: i === 0 ? 'First entry does not chain from the genesis/expected head.' : 'Linkage broken: prev_chain_hash does not match the previous entry.' });
      timeline.push({ audit_id: entry.audit_id, action: entry.action, timestamp: entry.timestamp, valid: false });
      if (firstInvalid === null) firstInvalid = i;
      break;
    }

    checked++;
    timeline.push({ audit_id: entry.audit_id, action: entry.action, timestamp: entry.timestamp, valid: true });
    previousHash = entry.chain_hash;
  }

  return { valid: problems.length === 0, checked, first_invalid_index: firstInvalid, problems, timeline };
}

/** Parse and size-check a raw segment payload (string or parsed array). */
export function parseSegment(raw: string | unknown, maxBytes = MAX_SEGMENT_BYTES): { ok: true; entries: unknown[] } | { ok: false; error: string } {
  if (typeof raw === 'string') {
    if (raw.length > maxBytes) return { ok: false, error: `Segment exceeds ${maxBytes} bytes.` };
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Segment is not valid JSON. Paste the `data` array from the audit API response.' };
    }
  }
  if (!Array.isArray(raw)) return { ok: false, error: 'Segment must be an array of audit entries.' };
  if (raw.length > MAX_SEGMENT_ENTRIES) return { ok: false, error: `Segment exceeds ${MAX_SEGMENT_ENTRIES} entries.` };
  return { ok: true, entries: raw };
}
