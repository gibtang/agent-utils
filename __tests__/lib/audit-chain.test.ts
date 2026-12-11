/**
 * #36 — Audit chain verification tests.
 *
 * Covers canonical hashing, tamper detection, linkage/genesis rules, and the
 * segment parsing caps. The public /verify endpoint and the audit write path
 * share this exact module — verifying the module verifies the shared path.
 */
import { describe, it, expect } from 'vitest';
import {
  canonicalJson,
  computeEntryHash,
  GENESIS_HASH,
  MAX_SEGMENT_ENTRIES,
  parseSegment,
  verifyChainSegment,
  type AuditChainContent,
  type AuditChainEntry,
} from '@/lib/audit/chain';

/** Build a correctly chained segment: entry i chains from entry i-1. */
async function buildChain(entries: AuditChainContent[], prevHead: string = GENESIS_HASH): Promise<AuditChainEntry[]> {
  const chained: AuditChainEntry[] = [];
  let prev = prevHead;
  for (const raw of entries) {
    const content = { ...raw, prev_chain_hash: prev };
    const chain_hash = await computeEntryHash(content);
    chained.push({ ...content, chain_hash });
    prev = chain_hash;
  }
  return chained;
}

const base: AuditChainContent = {
  audit_id: 'log_1',
  prev_chain_hash: GENESIS_HASH,
  agent_id: 'agt_a',
  action: 'deployment.initiated',
  resource_type: 'deployment',
  resource_id: 'dep_9',
  payload: { version: '2026.12.1', dry_run: false },
  metadata: { workflow_id: 'wf_7' },
  timestamp: '2026-12-11T10:00:00.000Z',
  request_id: 'req_1',
};

describe('canonicalJson', () => {
  it('sorts keys recursively and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(canonicalJson({ a: 1, z: undefined })).toBe('{"a":1}');
    expect(canonicalJson([2, 1])).toBe('[2,1]');
    expect(canonicalJson(null)).toBe('null');
  });
});

describe('computeEntryHash', () => {
  it('is deterministic and content-sensitive', async () => {
    const h1 = await computeEntryHash({ ...base, prev_chain_hash: GENESIS_HASH });
    const h2 = await computeEntryHash({ ...base, prev_chain_hash: GENESIS_HASH });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);

    const changedAction = await computeEntryHash({ ...base, action: 'deployment.cancelled', prev_chain_hash: GENESIS_HASH });
    const changedPayloadKey = await computeEntryHash({ ...base, payload: { version: '2026.12.1', dryRun: false }, prev_chain_hash: GENESIS_HASH });
    const changedPrev = await computeEntryHash({ ...base, prev_chain_hash: 'f'.repeat(64) });
    expect(changedAction).not.toBe(h1);
    // Payload key order must not matter (canonical JSON).
    const reordered = await computeEntryHash({ ...base, payload: { dry_run: false, version: '2026.12.1' }, prev_chain_hash: GENESIS_HASH });
    expect(reordered).toBe(h1);
    expect(changedPayloadKey).not.toBe(h1);
    expect(changedPrev).not.toBe(h1);
  });
});

describe('verifyChainSegment', () => {
  it('accepts a correctly chained genesis segment', async () => {
    const segment = await buildChain([base, { ...base, audit_id: 'log_2', action: 'deployment.completed' }]);
    const r = await verifyChainSegment(segment);
    expect(r.valid).toBe(true);
    expect(r.checked).toBe(2);
    expect(r.first_invalid_index).toBeNull();
    expect(r.problems).toEqual([]);
    expect(r.timeline.map((t) => t.valid)).toEqual([true, true]);
    expect(r.timeline[0].audit_id).toBe('log_1');
  });

  it('accepts a segment chaining from an expected prior head', async () => {
    const prior = await computeEntryHash({ ...base, prev_chain_hash: GENESIS_HASH });
    const segment = await buildChain([{ ...base, audit_id: 'log_3' }], prior);
    const r = await verifyChainSegment(segment, { expectedPrevHead: prior });
    expect(r.valid).toBe(true);
  });

  it('rejects the first entry when it does not chain from genesis/expected head', async () => {
    const segment = await buildChain([base], 'a'.repeat(64)); // built with wrong head
    const r = await verifyChainSegment(segment);
    expect(r.valid).toBe(false);
    expect(r.first_invalid_index).toBe(0);
    expect(r.problems[0].reason).toContain('genesis');
  });

  it('detects a tampered action via hash mismatch', async () => {
    const segment = await buildChain([base, { ...base, audit_id: 'log_2' }]);
    const tampered = [{ ...segment[0], action: 'deployment.cancelled' }, segment[1]];
    const r = await verifyChainSegment(tampered);
    expect(r.valid).toBe(false);
    expect(r.first_invalid_index).toBe(0);
    expect(r.problems[0].reason).toContain('Hash mismatch');
    expect(r.checked).toBe(0);
    expect(r.timeline[0].valid).toBe(false);
  });

  it('detects a tampered payload and a broken linkage', async () => {
    const segment = await buildChain([base, { ...base, audit_id: 'log_2' }, { ...base, audit_id: 'log_3' }]);
    const payloadTampered = [segment[0], { ...segment[1], payload: { version: '999' } }, segment[2]];
    const r1 = await verifyChainSegment(payloadTampered);
    expect(r1.valid).toBe(false);
    expect(r1.problems[0].reason).toContain('Hash mismatch');

    const linkageBroken = [segment[0], segment[2]]; // reordered: segment[2] chains from segment[1]
    const r2 = await verifyChainSegment(linkageBroken);
    expect(r2.valid).toBe(false);
    expect(r2.first_invalid_index).toBe(1);
    expect(r2.problems[0].reason).toContain('Linkage broken');
  });

  it('flags missing fields, non-hex hashes, and non-object entries', async () => {
    const missing = await verifyChainSegment([{ audit_id: 'log_1', action: 'x' }]);
    expect(missing.valid).toBe(false);
    expect(missing.problems[0].reason).toContain('Missing required field');

    const badHash = await verifyChainSegment([{ ...base, prev_chain_hash: GENESIS_HASH, chain_hash: 'deadbeef' }]);
    expect(badHash.valid).toBe(false);
    expect(badHash.problems[0].reason).toContain('not a 64-char hex');

    const notObject = await verifyChainSegment(['nope']);
    expect(notObject.valid).toBe(false);
    expect(notObject.problems[0].reason).toContain('not an object');
  });

  it('rejects non-array, empty, and oversized segments', async () => {
    expect((await verifyChainSegment('nope')).valid).toBe(false);
    expect((await verifyChainSegment([])).valid).toBe(false);
    const oversized = Array.from({ length: MAX_SEGMENT_ENTRIES + 1 }, (_, i) => ({ ...base, audit_id: `log_${i}` }));
    const r = await verifyChainSegment(oversized);
    expect(r.valid).toBe(false);
    expect(r.problems[0].reason).toContain('exceeds');
  });

  it('accepts the API wire shape, which serializes `id` instead of `audit_id`', async () => {
    const chained = await buildChain([{ ...base }]);
    const wire = chained.map(({ audit_id, ...rest }) => ({ ...rest, id: audit_id }));
    const r = await verifyChainSegment(wire);
    expect(r.valid).toBe(true);
    expect(r.checked).toBe(1);
    expect(r.timeline[0].audit_id).toBe(base.audit_id);
  });

  it('reorders a descending (newest-first) export before verifying', async () => {
    const asc = await buildChain([
      { ...base, audit_id: 'log_a', timestamp: '2026-12-11T10:00:00.000Z' },
      { ...base, audit_id: 'log_b', timestamp: '2026-12-11T11:00:00.000Z' },
    ]);
    const desc = [...asc].reverse();
    const r = await verifyChainSegment(desc);
    expect(r.valid).toBe(true);
    expect(r.checked).toBe(2);
    expect(r.timeline.map((t) => t.audit_id)).toEqual(['log_a', 'log_b']);
  });

  it('names a pre-chain legacy row instead of a generic missing field', async () => {
    const legacy = { ...base, chain_hash: null, prev_chain_hash: null };
    const r = await verifyChainSegment([legacy]);
    expect(r.valid).toBe(false);
    expect(r.problems[0].reason).toContain('before chain hashing');
    expect(r.problems[0].audit_id).toBe(base.audit_id);
  });
});

describe('parseSegment', () => {
  it('parses a JSON string and passes arrays through', () => {
    const arr = [1, 2];
    expect(parseSegment(JSON.stringify(arr))).toEqual({ ok: true, entries: arr });
    expect(parseSegment(arr)).toEqual({ ok: true, entries: arr });
  });

  it('rejects invalid JSON, non-arrays, and oversized input', () => {
    expect(parseSegment('{oops')).toEqual({ ok: false, error: expect.stringContaining('not valid JSON') });
    expect(parseSegment('{"a":1}')).toEqual({ ok: false, error: expect.stringContaining('array') });
    expect(parseSegment('x'.repeat(256 * 1024 + 1)).ok).toBe(false);
  });
});
